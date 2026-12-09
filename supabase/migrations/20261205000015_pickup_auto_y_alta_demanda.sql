-- Teddy's Wings · pick up en auto y alta demanda.
--   Pick up en auto: el pedido guarda hora de llegada y datos del auto (curbside); el cliente toca "Ya llegué" (arrived_at) y la cocina lo ve.
--   Alta demanda: aviso para los clientes cuando hay muchos pedidos en preparación (automático) o el dueño lo enciende a mano.

alter table public.orders
  add column curbside jsonb,
  add column arrived_at timestamptz,
  add constraint orders_curbside_solo_pickup check (curbside is null or mode = 'pickup'),
  add constraint orders_arrived_requiere_curbside check (arrived_at is null or curbside is not null);

create or replace function public.place_order_internal(
  p_user uuid, p_ref text, p_order jsonb, p_credit_points boolean, p_pending boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.orders;
  v_order public.orders;
  v_balance integer;
  v_held integer;
  v_reward jsonb := nullif(p_order -> 'reward', 'null'::jsonb);
  v_code text;
  v_state text;
begin
  -- Un pedido a la vez por cliente (evita canjear los mismos puntos dos veces).
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  perform public.expire_pending_orders(p_user);

  if p_ref is not null then
    select * into v_old from public.orders where customer_id = p_user and client_ref = p_ref;
    if found then
      select code into v_code from public.order_codes where order_id = v_old.id;
      return jsonb_build_object('status', 'ok', 'duplicate', true, 'order', to_jsonb(v_old), 'code', v_code);
    end if;
  end if;

  if v_reward is not null then
    select coalesce(sum(delta), 0) into v_balance from public.points_ledger where user_id = p_user;
    -- Los puntos de recompensas en pedidos que esperan pago ya están comprometidos (se descuentan al pagar).
    select coalesce(sum((reward ->> 'points')::integer), 0) into v_held
      from public.orders where customer_id = p_user and payment_state = 'pending' and reward is not null;
    if v_balance - v_held < (v_reward ->> 'points')::integer then
      return jsonb_build_object('status', 'insufficient_points');
    end if;
  end if;

  v_state := case
    when p_order ->> 'paymentMethod' = 'cash' then 'on_delivery'
    when p_pending then 'pending'
    else 'paid'
  end;

  insert into public.orders (
    branch_id, customer_id, mode, lines, subtotal, discount, coupon_code, delivery_fee, total, points_earned,
    contact_name, contact_phone, delivery, reward, payment_ref, payment_method, cash_change_for, client_ref,
    payment_state, paid_at, curbside
  ) values (
    p_order ->> 'branchId', p_user, (p_order ->> 'mode')::public.order_mode, p_order -> 'lines',
    (p_order ->> 'subtotal')::integer, (p_order ->> 'discount')::integer, p_order ->> 'couponCode',
    (p_order ->> 'deliveryFee')::integer, (p_order ->> 'total')::integer, (p_order ->> 'pointsEarned')::integer,
    p_order ->> 'contactName', p_order ->> 'contactPhone', nullif(p_order -> 'delivery', 'null'::jsonb), v_reward,
    p_order ->> 'paymentRef', p_order ->> 'paymentMethod', (p_order ->> 'cashChangeFor')::integer, p_ref,
    v_state, case when v_state = 'paid' then now() end,
    case when p_order ->> 'mode' = 'pickup' then nullif(p_order -> 'curbside', 'null'::jsonb) end
  ) returning * into v_order;

  if not p_pending then
    if v_reward is not null then
      insert into public.points_ledger (user_id, delta, reason, order_id, note)
      values (p_user, -(v_reward ->> 'points')::integer, 'redeem', v_order.id, 'Canje: ' || (v_reward ->> 'name'));
    end if;
    if p_credit_points and v_order.points_earned > 0 then
      insert into public.points_ledger (user_id, delta, reason, order_id, note)
      values (p_user, v_order.points_earned, 'purchase', v_order.id, null);
    end if;
  end if;

  select code into v_code from public.order_codes where order_id = v_order.id;
  return jsonb_build_object('status', 'ok', 'order', to_jsonb(v_order), 'code', v_code);
end;
$$;

-- ───────── El cliente avisa que ya llegó (solo en pedidos pick up en auto, en curso y ya pagados o en efectivo)
create function public.mark_arrived(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order and customer_id = (select auth.uid()) for update;
  if not found then return 'not_found'; end if;
  if v_order.curbside is null or v_order.mode <> 'pickup'
     or v_order.status in ('delivered', 'cancelled')
     or v_order.payment_state not in ('paid', 'on_delivery') then
    return 'invalid';
  end if;
  if v_order.arrived_at is not null then return 'already'; end if;
  update public.orders set arrived_at = now() where id = p_order;
  return 'ok';
end;
$$;
revoke all on function public.mark_arrived(uuid) from public, anon;
grant execute on function public.mark_arrived(uuid) to authenticated;

-- ───────── Alta demanda
insert into public.app_settings (key, value) values
  ('demand_mode', '"auto"'::jsonb),
  ('demand_threshold', '8'::jsonb),
  ('demand_extra_minutes', '15'::jsonb);
drop policy "app_settings: solo los ajustes públicos" on public.app_settings;
create policy "app_settings: solo los ajustes públicos" on public.app_settings
  for select to anon, authenticated using (key in ('card_provider', 'points_per_10', 'demand_mode'));

-- Lo ve cualquiera (también sin cuenta): solo dice si hay alta demanda y cuántos minutos más.
create function public.branch_demand(p_branch text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_mode text := coalesce((select value #>> '{}' from public.app_settings where key = 'demand_mode'), 'auto');
  v_threshold integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'demand_threshold'), 8);
  v_extra integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'demand_extra_minutes'), 15);
  v_active integer;
  v_high boolean;
begin
  if v_mode = 'high' then
    v_high := true;
  elsif v_mode = 'normal' then
    v_high := false;
  else
    -- Pedidos que la cocina ya tiene y todavía no terminó (nuevos o en preparación).
    select count(*) into v_active from public.orders
     where branch_id = p_branch and status in ('received', 'preparing') and payment_state in ('paid', 'on_delivery');
    v_high := v_active >= v_threshold;
  end if;
  return jsonb_build_object('level', case when v_high then 'high' else 'normal' end, 'extraMinutes', case when v_high then v_extra else 0 end);
end;
$$;
revoke all on function public.branch_demand(text) from public;
grant execute on function public.branch_demand(text) to anon, authenticated;

create function public.owner_set_demand(p_mode text, p_extra_minutes integer default null) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  if p_mode not in ('auto', 'high', 'normal') then return 'invalid'; end if;
  if p_extra_minutes is not null and (p_extra_minutes < 5 or p_extra_minutes > 120) then return 'invalid'; end if;
  update public.app_settings set value = to_jsonb(p_mode), updated_at = now() where key = 'demand_mode';
  if p_extra_minutes is not null then
    update public.app_settings set value = to_jsonb(p_extra_minutes), updated_at = now() where key = 'demand_extra_minutes';
  end if;
  return 'ok';
end;
$$;
revoke all on function public.owner_set_demand(text, integer) from public, anon;
grant execute on function public.owner_set_demand(text, integer) to authenticated;
