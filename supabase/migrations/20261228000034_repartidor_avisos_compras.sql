-- 1) Recompensas ordenadas por puntos. 2) El repartidor toma y avanza sus entregas. 3) Avisos push al equipo. 4) Lista de compras.

-- ───────── 1) Recompensas: siempre de la más barata a la más cara, sin que nadie las acomode.
create or replace function private.rewards_sort_by_points() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.sort := new.points;
  return new;
end;
$$;
revoke all on function private.rewards_sort_by_points() from public, anon, authenticated;
create trigger rewards_sort_by_points before insert or update on public.rewards for each row execute function private.rewards_sort_by_points();
update public.rewards set sort = points where sort is distinct from points;

-- ───────── 2) Repartidor
alter table public.orders add column if not exists kitchen_ready_at timestamptz;
alter table public.orders add column if not exists driver_arrived_at timestamptz;
create index if not exists orders_branch_day_idx on public.orders (branch_id, created_at desc);

-- El repartidor solo ve entregas a domicilio de su sucursal: las que nadie ha tomado y las suyas.
drop policy if exists "orders: el cliente ve los suyos y el equipo los pagados de su s" on public.orders;
create policy "orders: el cliente ve los suyos y el equipo los de su sucursal" on public.orders for select to authenticated using (
  (select auth.uid()) = customer_id
  or (payment_state in ('paid', 'on_delivery') and private.staff_can(branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]))
  or (payment_state in ('paid', 'on_delivery') and mode = 'delivery'
      and (driver_id = (select private.my_driver_id()) or (driver_id is null and status in ('received', 'preparing', 'on_the_way')))
      and private.staff_can(branch_id, array['driver']::public.staff_role[]))
);

-- Ficha de repartidor de quien está usando la app. Si el dueño solo lo dio de alta en Equipo, se crea con los datos de su cuenta.
create or replace function private.ensure_driver(p_branch text) returns public.drivers
language plpgsql security definer set search_path = '' as $$
declare
  v public.drivers;
  v_email text;
  v_name text;
  v_phone text;
begin
  if not private.staff_can(p_branch, array['driver']::public.staff_role[]) then return null; end if;
  select lower(u.email) into v_email from auth.users u where u.id = (select auth.uid());
  if v_email is null then return null; end if;
  select * into v from public.drivers where email = v_email and branch_id = p_branch order by active desc, created_at limit 1;
  if found then
    if v.active then return v; end if;
    return null; -- el dueño lo desactivó
  end if;
  select btrim(name), right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) into v_name, v_phone from public.profiles where id = (select auth.uid());
  if v_name is null or length(v_name) not between 2 and 60 or v_phone !~ '^[0-9]{10}$' then return null; end if;
  insert into public.drivers (branch_id, name, gender, phone, vehicle, email) values (p_branch, v_name, 'male', v_phone, 'moto', v_email) returning * into v;
  return v;
end;
$$;
revoke all on function private.ensure_driver(text) from public, anon, authenticated;

-- El repartidor mueve su entrega solo: take (yo lo llevo) → go (voy en camino) → arrived (ya llegué). Entregar sigue siendo con el código.
create or replace function public.driver_step(p_order uuid, p_step text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  d public.drivers;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.mode <> 'delivery' or o.payment_state not in ('paid', 'on_delivery')
     or not private.staff_can(o.branch_id, array['driver']::public.staff_role[]) then return 'denied'; end if;
  if o.status in ('delivered', 'cancelled') then return 'closed'; end if;
  d := private.ensure_driver(o.branch_id);
  if d.id is null then return 'no_profile'; end if;
  if o.driver_id is not null and o.driver_id <> d.id then return 'taken'; end if;

  if p_step = 'take' then
    update public.orders set driver_id = d.id, driver = private.driver_card(d) where id = p_order;
  elsif p_step = 'go' then
    if o.status = 'on_the_way' then return 'ok'; end if;
    if o.status <> 'preparing' then return 'not_ready'; end if;
    update public.orders
       set driver_id = d.id, driver = private.driver_card(d), kitchen_ready_at = coalesce(kitchen_ready_at, now()), status = 'on_the_way'
     where id = p_order;
  elsif p_step = 'arrived' then
    if o.status <> 'on_the_way' then return 'not_ready'; end if;
    if o.driver_arrived_at is null then
      update public.orders set driver_id = d.id, driver = private.driver_card(d), driver_arrived_at = now() where id = p_order;
      perform private.push_to_user(o.customer_id, 'Tu repartidor ya llegó 🏍️', 'Sal a recibirlo y dile tu código de 4 dígitos.', o.id);
    end if;
  else
    return 'invalid';
  end if;
  return 'ok';
end;
$$;
revoke all on function public.driver_step(uuid, text) from public, anon;
grant execute on function public.driver_step(uuid, text) to authenticated;

-- Con el código solo entrega el repartidor que lleva el pedido (o uno que nadie tomó).
create or replace function private.driver_may_deliver(p_order public.orders) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.staff_can(p_order.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[])
      or (p_order.mode = 'delivery'
          and (p_order.driver_id is null or p_order.driver_id = private.my_driver_id())
          and private.staff_can(p_order.branch_id, array['driver']::public.staff_role[]));
$$;
revoke all on function private.driver_may_deliver(public.orders) from public, anon, authenticated;

create or replace function public.confirm_delivery(p_order uuid, p_code text, p_cash_received boolean default false) returns text
language plpgsql security definer set search_path to '' as $$
declare
  v_order public.orders;
  v_code public.order_codes;
  v_fails integer;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
     or v_order.payment_state not in ('paid', 'on_delivery')
     or not private.driver_may_deliver(v_order) then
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

-- ───────── 3) Avisos push al equipo (llegan con la pantalla bloqueada o en otra app)
-- true = ese teléfono ya tiene el canal "cocina" con su sonido. En Android, un aviso a un canal que no existe NO se muestra.
alter table public.push_tokens add column if not exists staff_channel boolean not null default false;

create or replace function public.register_staff_push_token(p_token text, p_platform text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v text;
begin
  v := public.register_push_token(p_token, p_platform);
  if v = 'ok' then update public.push_tokens set staff_channel = true where token = p_token; end if;
  return v;
end;
$$;
revoke all on function public.register_staff_push_token(text, text) from public, anon;
grant execute on function public.register_staff_push_token(text, text) to authenticated;

-- p_driver: solo a ese repartidor (null = a todos los del rol en la sucursal). Nunca detiene un pedido si el aviso falla.
create or replace function private.push_to_staff(p_branch text, p_roles public.staff_role[], p_title text, p_body text, p_order uuid, p_kind text, p_driver uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(m) into v_messages from (
    select jsonb_build_object(
      'to', t.token, 'title', p_title, 'body', p_body, 'priority', 'high', 'ttl', 3600,
      'sound', case when t.staff_channel then 'new_order.wav' else 'default' end,
      'channelId', case when t.staff_channel then 'cocina' else 'pedidos' end,
      'data', jsonb_build_object('orderId', p_order, 'kind', p_kind)
    ) as m
    from public.staff s
    join public.push_tokens t on t.user_id = s.user_id
    where s.active and s.role = any (p_roles) and (s.role = 'owner' or s.branch_id = p_branch)
      and (p_driver is null or exists (
        select 1 from public.drivers d join auth.users u on lower(u.email) = d.email where d.id = p_driver and u.id = s.user_id))
    limit 100
  ) x;
  if v_messages is null then return; end if;
  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb,
    body := v_messages
  );
exception when others then
  null;
end;
$$;
revoke all on function private.push_to_staff(text, public.staff_role[], text, text, uuid, text, uuid) from public, anon, authenticated;

create or replace function private.notify_staff_new_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_items text;
  v_how text := case when new.mode = 'delivery' then 'A domicilio' else 'Para recoger' end;
begin
  if new.status <> 'received' or new.payment_state not in ('paid', 'on_delivery') then return null; end if;
  if tg_op = 'UPDATE' and old.payment_state in ('paid', 'on_delivery') then return null; end if;
  select left(string_agg((l ->> 'quantity') || '× ' || (l ->> 'name'), ', '), 140) into v_items from jsonb_array_elements(coalesce(new.lines, '[]'::jsonb)) l;
  perform private.push_to_staff(new.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[],
    '🔔 Pedido nuevo ' || new.number, v_how || ' · $' || new.total || coalesce(' · ' || v_items, ''), new.id, 'kitchen');
  if new.mode = 'delivery' then
    perform private.push_to_staff(new.branch_id, array['driver']::public.staff_role[],
      '🏍️ Entrega nueva ' || new.number, coalesce(new.delivery ->> 'colonia', 'A domicilio') || '. La cocina ya lo tiene.', new.id, 'driver');
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function private.notify_staff_new_order() from public, anon, authenticated;
create trigger orders_notify_staff after insert or update of payment_state on public.orders for each row execute function private.notify_staff_new_order();

-- Cocina: "listo para el repartidor". No cambia el estado que ve el cliente; le avisa al repartidor que pase por él.
create or replace function public.kitchen_ready(p_order uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.payment_state not in ('paid', 'on_delivery')
     or not private.staff_can(o.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]) then return 'denied'; end if;
  if o.mode <> 'delivery' or o.status <> 'preparing' then return 'invalid'; end if;
  if o.kitchen_ready_at is null then
    update public.orders set kitchen_ready_at = now() where id = p_order;
    perform private.push_to_staff(o.branch_id, array['driver']::public.staff_role[],
      '✅ Listo para llevar ' || o.number, coalesce(o.delivery ->> 'colonia', 'A domicilio') || '. Pasa por él a la cocina.', o.id, 'driver', o.driver_id);
  end if;
  return 'ok';
end;
$$;
revoke all on function public.kitchen_ready(uuid) from public, anon;
grant execute on function public.kitchen_ready(uuid) to authenticated;

-- ───────── 4) Lista de compras por sucursal: cocina manda; solo dueño y encargado la ven.
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  branch_id text not null references public.branches (id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 80),
  qty text check (qty is null or length(qty) <= 40),
  urgency text not null check (urgency in ('urgent', 'days3')),
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null
);
create index shopping_items_branch_idx on public.shopping_items (branch_id, done_at, created_at desc);
create index shopping_items_created_by_idx on public.shopping_items (created_by);
create index shopping_items_done_by_idx on public.shopping_items (done_by);
alter table public.shopping_items enable row level security;
revoke all on table public.shopping_items from anon, authenticated;
grant select on table public.shopping_items to authenticated;
grant all on table public.shopping_items to service_role;
create policy "compras: solo dueño y encargado de la sucursal" on public.shopping_items for select to authenticated
  using (private.staff_can(branch_id, array['owner', 'manager']::public.staff_role[]));
alter publication supabase_realtime add table public.shopping_items;

create or replace function public.send_shopping(p_branch text, p_items jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_n integer;
  v_urgent integer;
  v_branch text;
begin
  if not private.staff_can(p_branch, array['owner', 'manager', 'kitchen']::public.staff_role[]) then return 'denied'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 40 then return 'invalid'; end if;
  select name into v_name from public.profiles where id = (select auth.uid());
  insert into public.shopping_items (branch_id, name, qty, urgency, created_by, created_by_name)
  select p_branch, btrim(i ->> 'name'), nullif(btrim(coalesce(i ->> 'qty', '')), ''), i ->> 'urgency', (select auth.uid()), v_name
    from jsonb_array_elements(p_items) i;
  get diagnostics v_n = row_count;
  select count(*) into v_urgent from jsonb_array_elements(p_items) i where i ->> 'urgency' = 'urgent';
  select name into v_branch from public.branches where id = p_branch;
  perform private.push_to_staff(p_branch, array['owner', 'manager']::public.staff_role[],
    case when v_urgent > 0 then '🛒 Falta algo URGENTE en ' else '🛒 Lista de compras de ' end || v_branch,
    (select left(string_agg(btrim(i ->> 'name'), ', '), 140) from jsonb_array_elements(p_items) i), null, 'shopping');
  return 'ok';
exception when check_violation or not_null_violation then
  return 'invalid';
end;
$$;
revoke all on function public.send_shopping(text, jsonb) from public, anon;
grant execute on function public.send_shopping(text, jsonb) to authenticated;

create or replace function public.shopping_set_done(p_id uuid, p_done boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_branch text;
begin
  select branch_id into v_branch from public.shopping_items where id = p_id for update;
  if not found or not private.staff_can(v_branch, array['owner', 'manager']::public.staff_role[]) then return 'denied'; end if;
  update public.shopping_items set done_at = case when p_done then now() end, done_by = case when p_done then (select auth.uid()) end where id = p_id;
  return 'ok';
end;
$$;
revoke all on function public.shopping_set_done(uuid, boolean) from public, anon;
grant execute on function public.shopping_set_done(uuid, boolean) to authenticated;
