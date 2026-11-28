-- Teddy's Wings · pedidos, código de entrega (con límite de intentos) y puntos.
-- Los pedidos y los puntos los escribe SOLO el servidor (función de pago); el cliente únicamente lee lo suyo.

create sequence private.order_number_seq start 101;

create type public.order_mode as enum ('pickup', 'delivery');
create type public.order_status as enum ('received', 'preparing', 'ready', 'on_the_way', 'delivered', 'cancelled');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('TW-' || nextval('private.order_number_seq')::text),
  branch_id text not null references public.branches (id),
  customer_id uuid not null references auth.users (id),
  mode public.order_mode not null,
  status public.order_status not null default 'received',
  lines jsonb not null,
  subtotal integer not null check (subtotal >= 0),
  discount integer not null default 0 check (discount >= 0),
  coupon_code text,
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  total integer not null check (total >= 0),
  points_earned integer not null default 0 check (points_earned >= 0),
  contact_name text not null,
  contact_phone text not null,
  delivery jsonb,
  reward jsonb,
  payment_ref text,
  reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  constraint orders_delivery_needs_address check (mode <> 'delivery' or delivery is not null)
);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_branch_idx on public.orders (branch_id, status, created_at desc);
alter table public.orders enable row level security;
revoke all on table public.orders from anon, authenticated;
grant select on table public.orders to authenticated;
grant update (reviewed) on table public.orders to authenticated;
grant all on table public.orders to service_role;
create policy "orders: el cliente ve los suyos" on public.orders
  for select to authenticated using ((select auth.uid()) = customer_id);
create policy "orders: el equipo ve los de su sucursal" on public.orders
  for select to authenticated
  using (private.staff_can(branch_id, array['owner', 'manager', 'kitchen', 'driver']::public.staff_role[]));
create policy "orders: el cliente marca que ya calificó" on public.orders
  for update to authenticated
  using ((select auth.uid()) = customer_id) with check ((select auth.uid()) = customer_id);
alter publication supabase_realtime add table public.orders;

-- Código de 4 dígitos: solo lo lee el cliente dueño del pedido. El equipo NUNCA lo ve; lo teclea y el servidor lo compara.
create table public.order_codes (
  order_id uuid primary key references public.orders (id) on delete cascade,
  code text not null check (code ~ '^[0-9]{4}$'),
  failed_attempts integer not null default 0,
  locked_until timestamptz
);
alter table public.order_codes enable row level security;
revoke all on table public.order_codes from anon, authenticated;
grant select on table public.order_codes to authenticated;
grant all on table public.order_codes to service_role;
create policy "order_codes: solo el cliente del pedido" on public.order_codes
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));

create function private.create_order_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_codes (order_id, code)
  values (new.id, lpad((floor(random() * 10000))::int::text, 4, '0'));
  return new;
end;
$$;
create trigger orders_create_code
  after insert on public.orders
  for each row execute function private.create_order_code();

-- Entregar: el repartidor/encargado teclea el código del cliente. 5 intentos fallidos = bloqueo de 10 minutos.
create function public.confirm_delivery(p_order uuid, p_code text) returns text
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
revoke all on function public.confirm_delivery(uuid, text) from public, anon;
grant execute on function public.confirm_delivery(uuid, text) to authenticated;

-- Avanzar el pedido (recibido → preparando → listo/en camino). "Entregado" solo sale de confirm_delivery.
create function public.advance_order(p_order uuid, p_status public.order_status) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order;
  if not found
     or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]) then
    return 'denied';
  end if;
  if p_status = 'cancelled' then
    if v_order.status in ('delivered', 'cancelled')
       or not private.staff_can(v_order.branch_id, array['owner', 'manager']::public.staff_role[]) then
      return 'denied';
    end if;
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
revoke all on function public.advance_order(uuid, public.order_status) from public, anon;
grant execute on function public.advance_order(uuid, public.order_status) to authenticated;

-- ───────── Puntos (solo lectura para el cliente; los movimientos los hace el servidor)
create table public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  delta integer not null,
  reason text not null check (reason in ('purchase', 'redeem', 'welcome', 'adjust')),
  order_id uuid references public.orders (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index points_ledger_user_idx on public.points_ledger (user_id, created_at desc);
create index points_ledger_order_idx on public.points_ledger (order_id);
alter table public.points_ledger enable row level security;
revoke all on table public.points_ledger from anon, authenticated;
grant select on table public.points_ledger to authenticated;
grant all on table public.points_ledger to service_role;
create policy "points_ledger: cada quien ve los suyos" on public.points_ledger
  for select to authenticated using ((select auth.uid()) = user_id);
