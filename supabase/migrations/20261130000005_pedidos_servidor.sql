-- Teddy's Wings · pedidos y puntos desde el servidor.
-- La app ya no guarda pedidos en el teléfono: la función `create-order` (Edge Function) recalcula el pedido con las reglas
-- del menú y llama a `place_order_internal`, que SOLO puede ejecutar el service_role (nunca un cliente).

-- ───────── Ajustes del servidor. Nadie desde la app los lee ni los cambia: solo el dueño, con SQL en el panel.
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
revoke all on table public.app_settings from anon, authenticated;
grant all on table public.app_settings to service_role;
comment on table public.app_settings is 'Solo servidor. test_mode=true permite pedir fuera de horario y pagar con tarjeta simulada. Apagar antes de abrir al público: update public.app_settings set value = ''false'' where key = ''test_mode'';';
insert into public.app_settings (key, value) values ('test_mode', 'true'::jsonb);

-- ───────── Un intento de pedido = un pedido (si la app reintenta por mala señal, no se duplica)
alter table public.orders add column client_ref text;
create unique index orders_client_ref_idx on public.orders (customer_id, client_ref) where client_ref is not null;

-- ───────── Crear el pedido (solo service_role). Todo en una transacción: pedido + canje + puntos.
create function public.place_order_internal(p_user uuid, p_ref text, p_order jsonb, p_credit_points boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.orders;
  v_order public.orders;
  v_balance integer;
  v_reward jsonb := nullif(p_order -> 'reward', 'null'::jsonb);
  v_code text;
begin
  -- Un pedido a la vez por cliente (evita canjear los mismos puntos dos veces).
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));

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

  insert into public.orders (
    branch_id, customer_id, mode, lines, subtotal, discount, coupon_code, delivery_fee, total, points_earned,
    contact_name, contact_phone, delivery, reward, payment_ref, payment_method, cash_change_for, client_ref
  ) values (
    p_order ->> 'branchId', p_user, (p_order ->> 'mode')::public.order_mode, p_order -> 'lines',
    (p_order ->> 'subtotal')::integer, (p_order ->> 'discount')::integer, p_order ->> 'couponCode',
    (p_order ->> 'deliveryFee')::integer, (p_order ->> 'total')::integer, (p_order ->> 'pointsEarned')::integer,
    p_order ->> 'contactName', p_order ->> 'contactPhone', nullif(p_order -> 'delivery', 'null'::jsonb), v_reward,
    p_order ->> 'paymentRef', p_order ->> 'paymentMethod', (p_order ->> 'cashChangeFor')::integer, p_ref
  ) returning * into v_order;

  if v_reward is not null then
    insert into public.points_ledger (user_id, delta, reason, order_id, note)
    values (p_user, -(v_reward ->> 'points')::integer, 'redeem', v_order.id, 'Canje: ' || (v_reward ->> 'name'));
  end if;
  if p_credit_points and v_order.points_earned > 0 then
    insert into public.points_ledger (user_id, delta, reason, order_id, note)
    values (p_user, v_order.points_earned, 'purchase', v_order.id, null);
  end if;

  select code into v_code from public.order_codes where order_id = v_order.id;
  return jsonb_build_object('status', 'ok', 'order', to_jsonb(v_order), 'code', v_code);
end;
$$;
revoke all on function public.place_order_internal(uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.place_order_internal(uuid, text, jsonb, boolean) to service_role;

-- ───────── Entregar: igual que antes, y en efectivo los puntos se abonan hasta que se entrega y se cobró.
create or replace function public.confirm_delivery(p_order uuid, p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_code public.order_codes;
  v_fails integer;
begin
  select * into v_order from public.orders where id = p_order;
  if not found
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

-- ───────── Avanzar / cancelar. Al cancelar, el cliente recupera los puntos que gastó y pierde los que había ganado por ese pedido.
create or replace function public.advance_order(p_order uuid, p_status public.order_status) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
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

-- ───────── El cliente agrega o cambia cómo entra el repartidor a su fraccionamiento (solo en su pedido activo).
create function public.set_order_access(p_order uuid, p_access jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found or v_order.customer_id is distinct from (select auth.uid()) then return 'denied'; end if;
  if v_order.mode <> 'delivery' or v_order.delivery is null or v_order.status in ('delivered', 'cancelled') then
    return 'closed';
  end if;
  if p_access is null or p_access = 'null'::jsonb then
    update public.orders set delivery = delivery - 'access' where id = p_order;
    return 'ok';
  end if;
  if jsonb_typeof(p_access) <> 'object' or length(p_access::text) > 1000
     or coalesce(length(p_access ->> 'community'), 0) not between 2 and 80
     or (p_access ->> 'method') not in ('meet_at_gate', 'qr_pass', 'guard_calls') then
    return 'invalid';
  end if;
  update public.orders
     set delivery = jsonb_set(delivery, '{access}', jsonb_strip_nulls(jsonb_build_object(
           'community', p_access ->> 'community', 'method', p_access ->> 'method', 'notes', p_access ->> 'notes')))
   where id = p_order;
  return 'ok';
end;
$$;
revoke all on function public.set_order_access(uuid, jsonb) from public, anon;
grant execute on function public.set_order_access(uuid, jsonb) to authenticated;

-- ───────── Solo el dueño puede ajustar puntos (pruebas, compensaciones).
create function public.owner_adjust_points(p_user uuid, p_delta integer, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.staff_can('calimaya', array['owner']::public.staff_role[]) then return 'denied'; end if;
  if p_delta = 0 or abs(p_delta) > 100000 then return 'invalid'; end if;
  if not exists (select 1 from auth.users where id = p_user) then return 'invalid'; end if;
  insert into public.points_ledger (user_id, delta, reason, note)
  values (p_user, p_delta, 'adjust', left(coalesce(nullif(trim(p_note), ''), 'Ajuste del dueño'), 120));
  return 'ok';
end;
$$;
revoke all on function public.owner_adjust_points(uuid, integer, text) from public, anon;
grant execute on function public.owner_adjust_points(uuid, integer, text) to authenticated;

-- Los puntos del cliente se actualizan solos en su pantalla.
alter publication supabase_realtime add table public.points_ledger;
