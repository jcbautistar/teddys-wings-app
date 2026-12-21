-- Repartidores propios: catálogo, asignación por pedido, horas de cada paso y calificación promedio.

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  branch_id text not null references public.branches (id),
  name text not null check (length(btrim(name)) between 2 and 60),
  gender text not null default 'male' check (gender in ('male', 'female')),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  vehicle text not null default 'moto' check (vehicle in ('moto', 'bici', 'auto')),
  plate text check (plate is null or length(plate) <= 20),
  photo_path text check (photo_path is null or length(photo_path) <= 200),
  -- Correo con el que el repartidor entra al modo equipo (rol "repartidor"): así ve solo sus entregas.
  email text check (email is null or (email = lower(email) and length(email) <= 120)),
  active boolean not null default true,
  rating_avg numeric(3, 2),
  rating_count integer not null default 0,
  deliveries integer not null default 0,
  created_at timestamptz not null default now()
);
create index drivers_branch_idx on public.drivers (branch_id, active);
alter table public.drivers enable row level security;

create policy "drivers: el equipo de la sucursal los ve" on public.drivers for select to authenticated
  using (private.staff_can(branch_id, array['owner', 'manager', 'kitchen', 'driver']::public.staff_role[]));
create policy "drivers: solo el dueño los crea" on public.drivers for insert to authenticated
  with check ((select private.is_owner()));
create policy "drivers: solo el dueño los edita" on public.drivers for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "drivers: solo el dueño los borra" on public.drivers for delete to authenticated
  using ((select private.is_owner()));

-- Fotos de los repartidores (las sube el dueño desde la app).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-photos', 'driver-photos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "driver-photos: solo el dueño sube" on storage.objects for insert to authenticated
  with check (bucket_id = 'driver-photos' and (select private.is_owner()));
create policy "driver-photos: solo el dueño reemplaza" on storage.objects for update to authenticated
  using (bucket_id = 'driver-photos' and (select private.is_owner()));
create policy "driver-photos: solo el dueño borra" on storage.objects for delete to authenticated
  using (bucket_id = 'driver-photos' and (select private.is_owner()));

-- Pedidos: quién lo lleva (con una copia de sus datos, que es lo que ve el cliente) y la hora de cada paso.
alter table public.orders
  add column driver_id uuid references public.drivers (id) on delete set null,
  add column driver jsonb,
  add column preparing_at timestamptz,
  add column on_the_way_at timestamptz,
  add column delivered_at timestamptz;

create or replace function private.stamp_order_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'preparing' then new.preparing_at := coalesce(new.preparing_at, now()); end if;
    if new.status = 'on_the_way' then new.on_the_way_at := coalesce(new.on_the_way_at, now()); end if;
    if new.status = 'delivered' then
      new.delivered_at := coalesce(new.delivered_at, now());
      if new.driver_id is not null then
        update public.drivers set deliveries = deliveries + 1 where id = new.driver_id;
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger orders_stamp_status before update of status on public.orders
  for each row execute function private.stamp_order_status();

-- Datos del repartidor que se le muestran al cliente.
create or replace function private.driver_card(p_driver public.drivers) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', p_driver.id, 'name', p_driver.name, 'gender', p_driver.gender, 'phone', p_driver.phone,
    'vehicle', p_driver.vehicle, 'plate', p_driver.plate, 'photoPath', p_driver.photo_path,
    'rating', p_driver.rating_avg, 'ratingCount', p_driver.rating_count, 'deliveries', p_driver.deliveries);
$$;

-- Asignar (o cambiar) el repartidor de un pedido a domicilio.
create or replace function public.assign_driver(p_order uuid, p_driver uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_driver public.drivers;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]) then return 'denied'; end if;
  if v_order.mode <> 'delivery' then return 'not_delivery'; end if;
  if v_order.status in ('delivered', 'cancelled') then return 'invalid'; end if;
  if p_driver is null then
    update public.orders set driver_id = null, driver = null where id = p_order;
    return 'ok';
  end if;
  select * into v_driver from public.drivers where id = p_driver;
  if not found or not v_driver.active or v_driver.branch_id <> v_order.branch_id then return 'bad_driver'; end if;
  update public.orders set driver_id = v_driver.id, driver = private.driver_card(v_driver) where id = p_order;
  return 'ok';
end;
$$;
revoke all on function public.assign_driver(uuid, uuid) from public, anon;
grant execute on function public.assign_driver(uuid, uuid) to authenticated;

-- Mi registro de repartidor (por el correo con el que entré).
create or replace function private.my_driver_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select d.id from public.drivers d
  where d.active and d.email is not null
    and d.email = (select lower(u.email) from auth.users u where u.id = (select auth.uid()))
  limit 1;
$$;

-- Avanzar un pedido: ahora, a "en camino" hace falta un repartidor asignado (si la sucursal tiene repartidores dados de alta),
-- y el propio repartidor asignado puede marcarlo.
create or replace function public.advance_order(p_order uuid, p_status public.order_status) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_staff boolean;
  v_own_driver boolean;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found or v_order.payment_state not in ('paid', 'on_delivery') then return 'denied'; end if;
  v_staff := private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]);
  v_own_driver := v_order.driver_id is not null and v_order.driver_id = private.my_driver_id()
                  and private.staff_can(v_order.branch_id, array['driver']::public.staff_role[]);
  if not (v_staff or (v_own_driver and p_status = 'on_the_way')) then return 'denied'; end if;
  if not (
    (v_order.status = 'received' and p_status = 'preparing')
    or (v_order.status = 'preparing' and (
          (v_order.mode = 'pickup' and p_status = 'ready')
       or (v_order.mode = 'delivery' and p_status = 'on_the_way')))
  ) then
    return 'invalid';
  end if;
  if p_status = 'on_the_way' and v_order.driver_id is null
     and exists (select 1 from public.drivers d where d.branch_id = v_order.branch_id and d.active) then
    return 'no_driver';
  end if;
  update public.orders set status = p_status where id = p_order;
  return 'ok';
end;
$$;
