-- Teddy's Wings · tres reglas nuevas, todas en el servidor (la app solo las muestra):
--   1) Entrega: SIEMPRE se pide primero el código del cliente. Si el pedido es en efectivo, con el código bueno se pasa a
--      "efectivo recibido" y el pedido se entrega en ese mismo paso.
--   2) Cancelar: el equipo NO puede cancelar por su cuenta. Necesita un código que genera el dueño para ese pedido
--      (6 dígitos, una sola vez, vence en 15 minutos). Solo el dueño cancela sin código.
--   3) Tarjeta que no pasó → el cliente puede cambiar ese mismo pedido a efectivo (lo hace la función `switch-to-cash`).
-- Es compatible hacia atrás: una app anterior que todavía marque el efectivo primero (`mark_cash_received`) sigue funcionando.

-- ───────── 1) Entregar: código primero; en efectivo, después el cobro
drop function public.confirm_delivery(uuid, text);
create function public.confirm_delivery(p_order uuid, p_code text, p_cash_received boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_code public.order_codes;
  v_fails integer;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
     or v_order.payment_state not in ('paid', 'on_delivery')
     or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen', 'driver']::public.staff_role[]) then
    return 'denied';
  end if;
  if v_order.status in ('delivered', 'cancelled') then return 'closed'; end if;
  if v_order.status not in ('ready', 'on_the_way') then return 'not_ready'; end if;

  select * into v_code from public.order_codes where order_id = p_order for update;
  if v_code.locked_until is not null and v_code.locked_until > now() then return 'locked'; end if;

  -- Primero el código: 5 intentos fallidos = bloqueo de 10 minutos.
  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') <> v_code.code then
    v_fails := v_code.failed_attempts + 1;
    if v_fails >= 5 then
      update public.order_codes set failed_attempts = 0, locked_until = now() + interval '10 minutes' where order_id = p_order;
      return 'locked';
    end if;
    update public.order_codes set failed_attempts = v_fails where order_id = p_order;
    return 'wrong';
  end if;
  update public.order_codes set failed_attempts = 0, locked_until = null where order_id = p_order;

  if v_order.payment_method = 'cash' and v_order.cash_received_at is null then
    -- Código bueno, efectivo por cobrar: todavía no se entrega. Quien cobra vuelve a mandar el código con p_cash_received.
    if not p_cash_received then return 'cash_pending'; end if;
    if not private.staff_can(v_order.branch_id, array['owner', 'manager', 'driver']::public.staff_role[]) then
      return 'cash_denied'; -- la cocina no cobra
    end if;
    update public.orders
       set cash_received_at = now(), cash_received_by = (select auth.uid()), status = 'delivered'
     where id = p_order;
  else
    update public.orders set status = 'delivered' where id = p_order;
  end if;

  -- Los puntos del efectivo se dan hasta que se entrega y se cobra.
  if v_order.payment_method = 'cash' and v_order.points_earned > 0
     and not exists (select 1 from public.points_ledger where order_id = p_order and reason = 'purchase') then
    insert into public.points_ledger (user_id, delta, reason, order_id, note)
    values (v_order.customer_id, v_order.points_earned, 'purchase', p_order, null);
  end if;
  return 'ok';
end;
$$;
revoke all on function public.confirm_delivery(uuid, text, boolean) from public, anon;
grant execute on function public.confirm_delivery(uuid, text, boolean) to authenticated;

comment on function public.mark_cash_received(uuid) is 'Ya no la usa la app (ahora el efectivo se marca con confirm_delivery, después del código). Se conserva por compatibilidad con versiones anteriores.';

-- ───────── 2) Cancelar con código del dueño
alter table public.orders
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references auth.users (id) on delete set null,
  add column cancel_reason text check (cancel_reason is null or char_length(cancel_reason) between 3 and 120);

-- Códigos de cancelación: nadie los lee directo (ni siquiera el dueño); solo pasan por las funciones de abajo.
create table public.cancel_codes (
  order_id uuid primary key references public.orders (id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz
);
alter table public.cancel_codes enable row level security;
revoke all on table public.cancel_codes from anon, authenticated;

-- El dueño genera el código de UN pedido (reemplaza al anterior de ese pedido). Responde jsonb:
--   {status:'ok', code, expires_at, card_paid} | {status:'denied'|'not_found'|'closed'}
create function public.owner_create_cancel_code(p_order uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_code text;
  v_expires timestamptz := now() + interval '15 minutes';
begin
  if not private.is_owner() then return jsonb_build_object('status', 'denied'); end if;
  select * into v_order from public.orders where id = p_order;
  if not found or v_order.payment_state not in ('paid', 'on_delivery') then return jsonb_build_object('status', 'not_found'); end if;
  if v_order.status in ('delivered', 'cancelled') then return jsonb_build_object('status', 'closed'); end if;

  -- 6 dígitos a partir de un uuid aleatorio (gen_random_uuid es criptográficamente seguro).
  v_code := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int % 1000000)::text, 6, '0');
  insert into public.cancel_codes (order_id, code, created_by, expires_at)
  values (p_order, v_code, (select auth.uid()), v_expires)
  on conflict (order_id) do update
    set code = excluded.code, created_by = excluded.created_by, expires_at = excluded.expires_at,
        failed_attempts = 0, locked_until = null;
  return jsonb_build_object('status', 'ok', 'code', v_code, 'expires_at', v_expires, 'card_paid', v_order.payment_method = 'card');
end;
$$;
revoke all on function public.owner_create_cancel_code(uuid) from public, anon;
grant execute on function public.owner_create_cancel_code(uuid) to authenticated;

-- Cancelar un pedido. El dueño, sin código; el resto del equipo (de esa sucursal), con el código que generó el dueño.
-- Devuelve los puntos canjeados y quita los ganados (igual que antes). Responde:
--   ok | wrong | expired | locked | no_code | bad_reason | closed | denied
create function public.cancel_order(p_order uuid, p_code text, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_c public.cancel_codes;
  v_fails integer;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
     or v_order.payment_state not in ('paid', 'on_delivery')
     or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen', 'driver']::public.staff_role[]) then
    return 'denied';
  end if;
  if v_order.status in ('delivered', 'cancelled') then return 'closed'; end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 120 then return 'bad_reason'; end if;

  if not private.is_owner() then
    select * into v_c from public.cancel_codes where order_id = p_order for update;
    if not found then return 'no_code'; end if;
    if v_c.locked_until is not null and v_c.locked_until > now() then return 'locked'; end if;
    if v_c.expires_at <= now() then return 'expired'; end if;
    if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') <> v_c.code then
      v_fails := v_c.failed_attempts + 1;
      if v_fails >= 5 then
        update public.cancel_codes set failed_attempts = 0, locked_until = now() + interval '10 minutes' where order_id = p_order;
        return 'locked';
      end if;
      update public.cancel_codes set failed_attempts = v_fails where order_id = p_order;
      return 'wrong';
    end if;
  end if;

  insert into public.points_ledger (user_id, delta, reason, order_id, note)
  select v_order.customer_id, -sum(delta), 'adjust', p_order, 'Pedido cancelado'
    from public.points_ledger
   where order_id = p_order and reason in ('redeem', 'purchase')
  having coalesce(sum(delta), 0) <> 0;

  update public.orders
     set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = v_reason
   where id = p_order;
  delete from public.cancel_codes where order_id = p_order;
  return 'ok';
end;
$$;
revoke all on function public.cancel_order(uuid, text, text) from public, anon;
grant execute on function public.cancel_order(uuid, text, text) to authenticated;

-- Avanzar ya NO cancela (antes el encargado podía llamarla con 'cancelled'): cancelar solo se hace con cancel_order.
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
  if not (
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

-- ───────── 3) Tarjeta que no pasó → efectivo (solo service_role; la llama la función `switch-to-cash` después de cancelar el
-- cobro pendiente en Mercado Pago). Responde: ok | already | not_found | invalid | too_old | bad_amount | insufficient_points
create function public.switch_order_to_cash(p_order uuid, p_user uuid, p_change_for integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_balance integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select * into v_order from public.orders where id = p_order and customer_id = p_user for update;
  if not found then return 'not_found'; end if;
  if v_order.payment_method = 'cash' then return 'already'; end if;
  if v_order.payment_state not in ('pending', 'failed', 'expired') then return 'invalid'; end if;
  if v_order.created_at < now() - interval '3 hours' then return 'too_old'; end if;
  if p_change_for is not null and p_change_for < v_order.total then return 'bad_amount'; end if;

  -- Con tarjeta el canje se aparta hasta que el pago se confirma; en efectivo se aparta desde ya.
  if v_order.reward is not null
     and not exists (select 1 from public.points_ledger where order_id = p_order and reason = 'redeem') then
    select coalesce(sum(delta), 0) into v_balance from public.points_ledger where user_id = p_user;
    if v_balance < (v_order.reward ->> 'points')::integer then return 'insufficient_points'; end if;
    insert into public.points_ledger (user_id, delta, reason, order_id, note)
    values (p_user, -(v_order.reward ->> 'points')::integer, 'redeem', p_order, 'Canje: ' || (v_order.reward ->> 'name'));
  end if;

  update public.orders
     set payment_method = 'cash', payment_state = 'on_delivery', cash_change_for = p_change_for,
         checkout_url = null, paid_at = null,
         status = case when status = 'cancelled' then 'received'::public.order_status else status end,
         cancelled_at = null, cancelled_by = null, cancel_reason = null
   where id = p_order;
  return 'ok';
end;
$$;
revoke all on function public.switch_order_to_cash(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.switch_order_to_cash(uuid, uuid, integer) to service_role;
