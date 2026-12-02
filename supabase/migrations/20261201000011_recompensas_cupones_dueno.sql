-- Recompensas, puntos por compra y cupones: los edita SOLO el dueño (desde Modo equipo → Dueño).
-- Nadie más puede crearlos, cambiarlos ni borrarlos: lo exigen las reglas (RLS) de cada tabla.

create function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.active and s.role = 'owner'
  );
$$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

-- ───────── Recompensas (las ve cualquiera; solo el dueño las cambia)
create table public.rewards (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (length(btrim(name)) between 2 and 60),
  points integer not null check (points between 1 and 1000000),
  value integer not null default 0 check (value between 0 and 10000), -- valor de referencia en pesos (informativo)
  choice_label text check (choice_label is null or length(choice_label) <= 60),
  choices jsonb check (choices is null or (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) <= 40)),
  image_path text check (image_path is null or length(image_path) <= 200), -- archivo dentro del bucket reward-images
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.rewards enable row level security;
revoke all on table public.rewards from anon, authenticated;
grant select on table public.rewards to anon, authenticated;
grant insert, update, delete on table public.rewards to authenticated;
grant all on table public.rewards to service_role;
create policy "rewards: todos ven las activas" on public.rewards
  for select to anon, authenticated using (active);
create policy "rewards: el dueño ve todas" on public.rewards
  for select to authenticated using ((select private.is_owner()));
create policy "rewards: solo el dueño agrega" on public.rewards
  for insert to authenticated with check ((select private.is_owner()));
create policy "rewards: solo el dueño edita" on public.rewards
  for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "rewards: solo el dueño borra" on public.rewards
  for delete to authenticated using ((select private.is_owner()));

insert into public.rewards (id, name, points, value, choice_label, choices, sort) values
  ('aderezo', 'Aderezo extra', 250, 15, 'Elige tu aderezo', '["Ranch","Queso azul","Teddy''s","BBQ","Cheddar"]'::jsonb, 10),
  ('refresco', 'Refresco 355 ml', 600, 38, 'Elige tu refresco', '["Coca-Cola","Coca-Cola Zero","Manzanita Mundet","Sprite"]'::jsonb, 20),
  ('fresh', 'Bebida fresh 470 ml', 750, 45, 'Elige tu bebida', '["Pepino limón","Frutos rojos","Maracuyá","Piña colada","Mora azul","Mojito (sin alcohol)","Manzana verde","Lichi"]'::jsonb, 30),
  ('papas', 'Papas a la francesa 200 g', 900, 55, null, null, 40),
  ('tiramisu', 'Tiramisú', 1100, 69, null, null, 50),
  ('teddy-burger', 'Teddy Burger', 1300, 79, null, null, 60);

alter publication supabase_realtime add table public.rewards;

-- ───────── Cupones (secretos: ni siquiera se pueden listar; solo el dueño los ve y los cambia)
create table public.coupons (
  code text primary key check (code ~ '^[A-Z0-9_-]{3,24}$'),
  description text not null default '' check (length(description) <= 120),
  type text not null check (type in ('percent', 'fixed')),
  value integer not null check (value > 0 and value <= 10000),
  min_subtotal integer check (min_subtotal is null or min_subtotal > 0),
  expires_at timestamptz,
  max_uses integer check (max_uses is null or max_uses > 0),            -- usos en total
  max_uses_per_user integer check (max_uses_per_user is null or max_uses_per_user > 0), -- usos por cliente
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (type <> 'percent' or value <= 100)
);
alter table public.coupons enable row level security;
revoke all on table public.coupons from anon, authenticated;
grant select, insert, update, delete on table public.coupons to authenticated;
grant all on table public.coupons to service_role;
create policy "coupons: solo el dueño los ve" on public.coupons
  for select to authenticated using ((select private.is_owner()));
create policy "coupons: solo el dueño los crea" on public.coupons
  for insert to authenticated with check ((select private.is_owner()));
create policy "coupons: solo el dueño los edita" on public.coupons
  for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "coupons: solo el dueño los borra" on public.coupons
  for delete to authenticated using ((select private.is_owner()));

-- Un cupón cuenta como usado en pedidos que no se cancelaron ni se quedaron sin pagar.
-- Devuelve el cupón con sus usos (null si el código no existe). Solo el servidor lo llama directo.
create function public.coupon_lookup(p_user uuid, p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', c.code, 'description', c.description, 'type', c.type, 'value', c.value,
    'minSubtotal', c.min_subtotal, 'expiresAt', c.expires_at, 'active', c.active,
    'maxUses', c.max_uses, 'maxUsesPerUser', c.max_uses_per_user,
    'usedTotal', (
      select count(*) from public.orders o
      where o.coupon_code = c.code and o.status <> 'cancelled' and coalesce(o.payment_state, '') not in ('failed', 'expired')
    ),
    'usedByUser', (
      select count(*) from public.orders o
      where o.coupon_code = c.code and o.customer_id = p_user and o.status <> 'cancelled'
        and coalesce(o.payment_state, '') not in ('failed', 'expired')
    )
  )
  from public.coupons c
  where c.code = upper(regexp_replace(left(coalesce(p_code, ''), 60), '\s', '', 'g'));
$$;
revoke all on function public.coupon_lookup(uuid, text) from public, anon, authenticated;
grant execute on function public.coupon_lookup(uuid, text) to service_role;

-- Para que el cliente vea el descuento antes de pagar (el servidor lo vuelve a comprobar al crear el pedido).
create function public.check_coupon(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.coupon_lookup((select auth.uid()), p_code);
$$;
revoke all on function public.check_coupon(text) from public, anon;
grant execute on function public.check_coupon(text) to authenticated;

-- ───────── Puntos que se ganan por cada $10 de comida (lo lee la app; solo el dueño lo cambia)
insert into public.app_settings (key, value) values ('points_per_10', '10'::jsonb);
drop policy "app_settings: solo los ajustes públicos" on public.app_settings;
create policy "app_settings: solo los ajustes públicos" on public.app_settings
  for select to anon, authenticated using (key in ('card_provider', 'points_per_10'));

create function public.owner_set_points_per_10(p_value integer) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  if p_value is null or p_value < 1 or p_value > 1000 then return 'invalid'; end if;
  update public.app_settings set value = to_jsonb(p_value), updated_at = now() where key = 'points_per_10';
  return 'ok';
end;
$$;
revoke all on function public.owner_set_points_per_10(integer) from public, anon;
grant execute on function public.owner_set_points_per_10(integer) to authenticated;

-- ───────── Fotos de las recompensas: bucket público (se ven sin iniciar sesión), solo el dueño sube, cambia o borra.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reward-images', 'reward-images', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "reward-images: solo el dueño sube" on storage.objects
  for insert to authenticated with check (bucket_id = 'reward-images' and (select private.is_owner()));
create policy "reward-images: solo el dueño reemplaza" on storage.objects
  for update to authenticated using (bucket_id = 'reward-images' and (select private.is_owner()))
  with check (bucket_id = 'reward-images' and (select private.is_owner()));
create policy "reward-images: solo el dueño borra" on storage.objects
  for delete to authenticated using (bucket_id = 'reward-images' and (select private.is_owner()));
