-- Teddy's Wings · pago con tarjeta por Mercado Pago (Checkout Pro, API de Orders).
-- El pedido con tarjeta nace "esperando pago": la cocina NO lo ve, no se descuentan ni se dan puntos.
-- Cuando Mercado Pago confirma el pago (aviso/webhook o consulta de la app), `apply_card_result` lo marca pagado, lo deja
-- visible para el equipo y mueve los puntos. Todo eso lo hace SOLO el servidor (service_role); la app únicamente lee.

-- ───────── Estado del pago de cada pedido
--   on_delivery = efectivo (se cobra al entregar)   paid = tarjeta pagada (o simulada en modo de prueba)
--   pending = tarjeta esperando pago                 failed / expired = tarjeta que no se completó
alter table public.orders
  add column payment_state text not null default 'paid'
    check (payment_state in ('pending', 'paid', 'failed', 'expired', 'on_delivery')),
  add column mp_order_id text,
  add column checkout_url text,
  add column paid_at timestamptz;
update public.orders set payment_state = 'on_delivery' where payment_method = 'cash';
update public.orders set paid_at = created_at where payment_method = 'card' and paid_at is null;
alter table public.orders
  add constraint orders_payment_state_matches_method check (
    (payment_method = 'cash' and payment_state = 'on_delivery')
    or (payment_method = 'card' and payment_state in ('pending', 'paid', 'failed', 'expired'))
  );
create unique index orders_mp_order_idx on public.orders (mp_order_id) where mp_order_id is not null;

-- ───────── Proveedor de tarjeta: 'simulated' (pruebas) o 'mercadopago'. Es lo único de app_settings que la app puede leer.
insert into public.app_settings (key, value) values ('card_provider', '"simulated"'::jsonb);
grant select on table public.app_settings to anon, authenticated;
create policy "app_settings: solo los ajustes públicos" on public.app_settings
  for select to anon, authenticated using (key = 'card_provider');
comment on table public.app_settings is 'Ajustes del servidor. test_mode=true: pedir fuera de horario y tarjeta simulada. card_provider: "simulated" o "mercadopago" (la app lee solo este). Se cambian con SQL en el panel, ej.: update public.app_settings set value = ''"mercadopago"''::jsonb where key = ''card_provider'';';

-- ───────── El equipo solo ve pedidos ya pagados (o en efectivo); el cliente ve todos los suyos.
drop policy "orders: el cliente ve los suyos y el equipo los de su sucursal" on public.orders;
create policy "orders: el cliente ve los suyos y el equipo los pagados de su sucursal" on public.orders
  for select to authenticated
  using (
    (select auth.uid()) = customer_id
    or (
      payment_state in ('paid', 'on_delivery')
      and private.staff_can(branch_id, array['owner', 'manager', 'kitchen', 'driver']::public.staff_role[])
    )
  );

-- ───────── Pedidos esperando pago que pasan de 45 minutos se dan por vencidos (si el cliente paga después, `apply_card_result` los revive).
create function public.expire_pending_orders(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  update public.orders
     set payment_state = 'expired', status = 'cancelled'
   where customer_id = p_user and payment_state = 'pending' and created_at < now() - interval '45 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.expire_pending_orders(uuid) from public, anon, authenticated;
grant execute on function public.expire_pending_orders(uuid) to service_role;

-- ───────── Crear el pedido (solo service_role). Con p_pending = true es tarjeta esperando pago:
-- se guarda sin canje ni puntos; eso se mueve hasta que Mercado Pago confirme.
drop function public.place_order_internal(uuid, text, jsonb, boolean);
create function public.place_order_internal(
  p_user uuid, p_ref text, p_order jsonb, p_credit_points boolean, p_pending boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.orders;
  v_order public.orders;
  v_balance integer;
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
    if v_balance < (v_reward ->> 'points')::integer then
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
    payment_state, paid_at
  ) values (
    p_order ->> 'branchId', p_user, (p_order ->> 'mode')::public.order_mode, p_order -> 'lines',
    (p_order ->> 'subtotal')::integer, (p_order ->> 'discount')::integer, p_order ->> 'couponCode',
    (p_order ->> 'deliveryFee')::integer, (p_order ->> 'total')::integer, (p_order ->> 'pointsEarned')::integer,
    p_order ->> 'contactName', p_order ->> 'contactPhone', nullif(p_order -> 'delivery', 'null'::jsonb), v_reward,
    p_order ->> 'paymentRef', p_order ->> 'paymentMethod', (p_order ->> 'cashChangeFor')::integer, p_ref,
    v_state, case when v_state = 'paid' then now() end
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
revoke all on function public.place_order_internal(uuid, text, jsonb, boolean, boolean) from public, anon, authenticated;
grant execute on function public.place_order_internal(uuid, text, jsonb, boolean, boolean) to service_role;

-- ───────── Guardar el enlace de pago que devolvió Mercado Pago (solo service_role).
create function public.set_checkout(p_order uuid, p_mp_order text, p_url text) returns void
language sql security definer set search_path = '' as $$
  update public.orders set mp_order_id = p_mp_order, checkout_url = p_url
   where id = p_order and payment_method = 'card' and payment_state = 'pending';
$$;
revoke all on function public.set_checkout(uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_checkout(uuid, text, text) to service_role;

-- ───────── Resultado del pago de Mercado Pago (solo service_role). Se puede llamar muchas veces con lo mismo.
--   'paid'    → p_paid debe cubrir el total. Marca pagado, revive el pedido si había vencido, canjea y da puntos.
--   'failed' / 'expired' → solo si seguía esperando pago.
-- Responde: ok | already | ignored | amount_mismatch | not_found | invalid
create function public.apply_card_result(p_order uuid, p_result text, p_mp_order text, p_paid numeric) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found or v_order.payment_method <> 'card' then return 'not_found'; end if;
  if v_order.payment_state = 'paid' then return 'already'; end if;

  if p_result = 'paid' then
    if p_paid is null or p_paid < v_order.total then return 'amount_mismatch'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_order.customer_id::text, 0));
    update public.orders
       set payment_state = 'paid', paid_at = now(), mp_order_id = coalesce(p_mp_order, mp_order_id),
           status = case when status = 'cancelled' then 'received'::public.order_status else status end
     where id = p_order;
    if v_order.reward is not null
       and not exists (select 1 from public.points_ledger where order_id = p_order and reason = 'redeem') then
      insert into public.points_ledger (user_id, delta, reason, order_id, note)
      values (v_order.customer_id, -(v_order.reward ->> 'points')::integer, 'redeem', p_order, 'Canje: ' || (v_order.reward ->> 'name'));
    end if;
    if v_order.points_earned > 0
       and not exists (select 1 from public.points_ledger where order_id = p_order and reason = 'purchase') then
      insert into public.points_ledger (user_id, delta, reason, order_id, note)
      values (v_order.customer_id, v_order.points_earned, 'purchase', p_order, null);
    end if;
    return 'ok';
  elsif p_result in ('failed', 'expired') then
    if v_order.payment_state <> 'pending' then return 'ignored'; end if;
    update public.orders set payment_state = p_result, status = 'cancelled' where id = p_order;
    return 'ok';
  end if;
  return 'invalid';
end;
$$;
revoke all on function public.apply_card_result(uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function public.apply_card_result(uuid, text, text, numeric) to service_role;

-- ───────── Las acciones del equipo no tocan pedidos que todavía no están pagados.
create or replace function public.confirm_delivery(p_order uuid, p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_code public.order_codes;
  v_fails integer;
begin
  select * into v_order from public.orders where id = p_order;
  if not found
     or v_order.payment_state not in ('paid', 'on_delivery')
     or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen', 'driver']::public.staff_role[]) then
    return 'denied';
  end if;
  if v_order.status in ('delivered', 'cancelled') then return 'closed'; end if;
  if v_order.status not in ('ready', 'on_the_way') then return 'not_ready'; end if;
  if v_order.payment_method = 'cash' and v_order.cash_received_at is null then return 'cash_pending'; end if;

  select * into v_code from public.order_codes where order_id = p_order for update;
  if v_code.locked_until is not null and v_code.locked_until > now() then return 'locked'; end if;

  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') = v_code.code then
    update public.orders set status = 'delivered' where id = p_order;
    update public.order_codes set failed_attempts = 0, locked_until = null where order_id = p_order;
    if v_order.payment_method = 'cash' and v_order.points_earned > 0
       and not exists (select 1 from public.points_ledger where order_id = p_order and reason = 'purchase') then
      insert into public.points_ledger (user_id, delta, reason, order_id, note)
      values (v_order.customer_id, v_order.points_earned, 'purchase', p_order, null);
    end if;
    return 'ok';
  end if;

  v_fails := v_code.failed_attempts + 1;
  if v_fails >= 5 then
    update public.order_codes set failed_attempts = 0, locked_until = now() + interval '10 minutes' where order_id = p_order;
    return 'locked';
  end if;
  update public.order_codes set failed_attempts = v_fails where order_id = p_order;
  return 'wrong';
end;
$$;

create or replace function public.advance_order(p_order uuid, p_status public.order_status) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
     or v_order.payment_state not in ('paid', 'on_delivery')
     or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]) then
    return 'denied';
  end if;
  if p_status = 'cancelled' then
    if v_order.status in ('delivered', 'cancelled')
       or not private.staff_can(v_order.branch_id, array['owner', 'manager']::public.staff_role[]) then
      return 'denied';
    end if;
    insert into public.points_ledger (user_id, delta, reason, order_id, note)
    select v_order.customer_id, -sum(delta), 'adjust', p_order, 'Pedido cancelado'
      from public.points_ledger
     where order_id = p_order and reason in ('redeem', 'purchase')
    having coalesce(sum(delta), 0) <> 0;
  elsif not (
    (v_order.status = 'received' and p_status = 'preparing')
    or (v_order.status = 'preparing' and (
          (v_order.mode = 'pickup' and p_status = 'ready')
       or (v_order.mode = 'delivery' and p_status = 'on_the_way')))
  ) then
    return 'invalid';
  end if;
  update public.orders set status = p_status where id = p_order;
  return 'ok';
end;
$$;

create or replace function public.mark_cash_received(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
     or v_order.payment_state not in ('paid', 'on_delivery')
     or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'driver']::public.staff_role[]) then
    return 'denied';
  end if;
  if v_order.status in ('delivered', 'cancelled') then return 'closed'; end if;
  if v_order.payment_method <> 'cash' then return 'not_cash'; end if;
  if v_order.cash_received_at is not null then return 'already'; end if;
  if v_order.status not in ('ready', 'on_the_way') then return 'not_ready'; end if;
  update public.orders
     set cash_received_at = now(), cash_received_by = (select auth.uid())
   where id = p_order;
  return 'ok';
end;
$$;
