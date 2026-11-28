-- Teddy's Wings · base: sucursales, perfiles, equipo con roles y productos agotados.
-- Regla de oro: NADIE se da un rol desde la app. Los roles solo los asigna el dueño
-- (SQL en el panel de Supabase / service role), nunca un cliente ni el propio equipo.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create type public.staff_role as enum ('owner', 'manager', 'kitchen', 'driver');

-- ───────── Sucursales (lectura pública: el menú las necesita)
create table public.branches (
  id text primary key,
  name text not null,
  address text not null,
  phone text,
  hours text,
  google_place_id text,
  active boolean not null default true
);
alter table public.branches enable row level security;
revoke all on table public.branches from anon, authenticated;
grant select on table public.branches to anon, authenticated;
grant all on table public.branches to service_role;
create policy "branches: todos las leen" on public.branches
  for select to anon, authenticated using (true);

insert into public.branches (id, name, address, phone, hours, google_place_id) values
  ('calimaya', 'Calimaya', 'Av. Calimaya 20-2, Las Torres, 52220 San Andrés Ocotlán, Méx.',
   '5659281030', 'Martes a domingo, de 3:00 pm a 10:30 pm', 'ChIJuSTMSACNzYURvx-N2kXH5kI');

-- ───────── Perfiles de cliente (se crean solos al registrarse)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  phone text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (name, phone) on table public.profiles to authenticated;
grant all on table public.profiles to service_role;
create policy "profiles: cada quien ve el suyo" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: cada quien edita el suyo" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, phone)
  values (new.id, new.raw_user_meta_data ->> 'name', coalesce(new.phone, new.raw_user_meta_data ->> 'phone'));
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ───────── Equipo: encargado, cocina, repartidor (y dueño). Solo lectura de la propia fila.
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.staff_role not null,
  branch_id text references public.branches (id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint staff_branch_required check (role = 'owner' or branch_id is not null)
);
create index staff_branch_idx on public.staff (branch_id);
alter table public.staff enable row level security;
revoke all on table public.staff from anon, authenticated;
grant select on table public.staff to authenticated;
grant all on table public.staff to service_role;
create policy "staff: cada quien ve su propia fila" on public.staff
  for select to authenticated using ((select auth.uid()) = user_id);
-- Sin políticas de insertar/editar/borrar: solo el dueño (service role) altera el equipo.

-- ¿La persona que llama es equipo activo de esa sucursal con alguno de esos roles?
create function private.staff_can(p_branch text, p_roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid())
      and s.active
      and s.role = any (p_roles)
      and (s.role = 'owner' or s.branch_id = p_branch)
  );
$$;
revoke all on function private.staff_can(text, public.staff_role[]) from public, anon;
grant execute on function private.staff_can(text, public.staff_role[]) to authenticated;

-- ───────── Productos agotados (compartido: lo marca el equipo, lo ven todos los clientes al instante)
create table public.sold_out (
  branch_id text not null references public.branches (id) on delete cascade,
  item_key text not null check (length(item_key) between 1 and 80),
  marked_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (branch_id, item_key)
);
create index sold_out_marked_by_idx on public.sold_out (marked_by);
alter table public.sold_out enable row level security;
revoke all on table public.sold_out from anon, authenticated;
grant select on table public.sold_out to anon, authenticated;
grant insert, delete on table public.sold_out to authenticated;
grant all on table public.sold_out to service_role;
create policy "sold_out: todos lo ven" on public.sold_out
  for select to anon, authenticated using (true);
create policy "sold_out: el equipo marca agotado" on public.sold_out
  for insert to authenticated
  with check (private.staff_can(branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]));
create policy "sold_out: el equipo reactiva" on public.sold_out
  for delete to authenticated
  using (private.staff_can(branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]));
alter publication supabase_realtime add table public.sold_out;
