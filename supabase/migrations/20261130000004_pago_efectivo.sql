-- Teddy's Wings · pago en efectivo.
-- El cliente paga al recibir. El repartidor (o el encargado en sucursal) marca que recibió el dinero ANTES de entregar;
-- sin eso, el pedido en efectivo no se puede dar por entregado (ni por la función ni a mano).

alter table public.orders
  add column payment_method text not null default 'card' check (payment_method in ('card', 'cash')),
  add column cash_change_for integer,
  add column cash_received_at timestamptz,
  add column cash_received_by uuid references auth.users (id) on delete set null,
  add constraint orders_cash_fields check (
    (payment_method = 'cash' and (cash_change_for is null or cash_change_for >= total))
    or (payment_method = 'card' and cash_change_for is null and cash_received_at is null and cash_received_by is null)
  );

-- Reglas que no se pueden saltar: no se entrega en efectivo sin cobrar, y el cobro registrado no se borra ni se cambia.
create function private.orders_cash_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'delivered' and new.payment_method = 'cash' and new.cash_received_at is null then
    raise exception 'cash_not_received' using errcode = 'check_violation',
      hint = 'Marca primero que se recibió el efectivo (mark_cash_received).';
  end if;
  if old.cash_received_at is not null
     and (new.cash_received_at is distinct from old.cash_received_at
          or new.cash_received_by is distinct from old.cash_received_by) then
    raise exception 'cash_receipt_is_final' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger orders_cash_rules
  before update on public.orders
  for each row execute function private.orders_cash_rules();

-- Marcar que ya se recibió el efectivo: dueño, encargado o repartidor de esa sucursal (la cocina no cobra).
create function public.mark_cash_received(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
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
revoke all on function public.mark_cash_received(uuid) from public, anon;
grant execute on function public.mark_cash_received(uuid) to authenticated;

-- Entregar: igual que antes, pero un pedido en efectivo sin cobrar responde 'cash_pending' (sin gastar intentos del código).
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
