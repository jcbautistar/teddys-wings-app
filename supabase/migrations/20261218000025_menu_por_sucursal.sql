-- Menú por sucursal. El menú de menu_products es el base (Calimaya). Cada sucursal puede tener sus propias diferencias:
-- precio, opciones/tamaños con otros precios, nombre o descripción distintos, y productos que ahí sí o no se venden.
-- Si no hay fila para (sucursal, producto) se usa el base. Las apps anteriores siguen viendo el base sin cambios.

insert into public.branches (id, name, address, phone, hours, active)
values ('sfr', 'San Francisco del Rincón', 'Dirección por confirmar', null, null, false)
on conflict (id) do nothing;

create table public.menu_branch_overrides (
  branch_id text not null references public.branches (id) on delete cascade,
  product_id text not null references public.menu_products (id) on delete cascade,
  active boolean,                                   -- null = como el base
  base_price integer check (base_price is null or base_price between 0 and 10000),
  option_groups jsonb,                              -- null = las del base; si viene, reemplaza TODAS las opciones
  name text check (name is null or char_length(name) between 2 and 60),
  description text check (description is null or char_length(description) <= 300),
  updated_at timestamptz not null default now(),
  primary key (branch_id, product_id)
);
alter table public.menu_branch_overrides enable row level security;
revoke all on table public.menu_branch_overrides from anon, authenticated;
grant select on table public.menu_branch_overrides to anon, authenticated;
grant insert, update, delete on table public.menu_branch_overrides to authenticated;
grant all on table public.menu_branch_overrides to service_role;

create policy "todos leen el menú por sucursal" on public.menu_branch_overrides for select to anon, authenticated using (true);
create policy "dueño agrega" on public.menu_branch_overrides for insert to authenticated with check ((select private.is_owner()));
create policy "dueño cambia" on public.menu_branch_overrides for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "dueño borra" on public.menu_branch_overrides for delete to authenticated using ((select private.is_owner()));

create trigger menu_branch_overrides_touch before update on public.menu_branch_overrides
  for each row execute function private.menu_touch();
alter publication supabase_realtime add table public.menu_branch_overrides;

-- Producto nuevo solo de San Francisco del Rincón: malteada Snickers (en el base queda oculto, así Calimaya no lo ve).
insert into public.menu_products (id, category_id, name, description, base_price, option_groups, image_path, active, sort)
values ('malteada-snickers', 'malteadas', 'Snickers', 'Malteada con Snickers, crema batida y chocolate.', 119, '[]'::jsonb, null, false, 245);

-- ───────── Menú de San Francisco del Rincón (según el PDF de menú que dio el dueño el 18 de dic de 2026)
create function pg_temp.set_price(groups jsonb, gid text, cid text, newprice int) returns jsonb language sql as $$
  select coalesce(jsonb_agg(
    case when g->>'id' = gid then jsonb_set(g, '{choices}', (
      select jsonb_agg(case when cid is null or o->>'id' = cid then jsonb_set(o, '{price}', to_jsonb(newprice)) else o end order by ord)
      from jsonb_array_elements(g->'choices') with ordinality as t(o, ord)
    )) else g end order by gord), '[]'::jsonb)
  from jsonb_array_elements(groups) with ordinality as s(g, gord)
$$;
create function pg_temp.drop_groups(groups jsonb, gids text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(g order by gord), '[]'::jsonb)
  from jsonb_array_elements(groups) with ordinality as s(g, gord) where not (g->>'id' = any (gids))
$$;
create function pg_temp.sfr(pid text, p_active boolean, p_price int, p_groups jsonb, p_name text, p_desc text) returns void language sql as $$
  insert into public.menu_branch_overrides (branch_id, product_id, active, base_price, option_groups, name, description)
  values ('sfr', pid, p_active, p_price, p_groups, p_name, p_desc)
  on conflict (branch_id, product_id) do update set active = excluded.active, base_price = excluded.base_price,
    option_groups = excluded.option_groups, name = excluded.name, description = excluded.description
$$;
create function pg_temp.groups_of(pid text) returns jsonb language sql as $$
  select option_groups from public.menu_products where id = pid
$$;
create function pg_temp.ader(groups jsonb) returns jsonb language sql as $$
  select pg_temp.set_price(groups, 'aderezo', null, 10)
$$;

-- Hamburguesas: suben $10 las de $99 y $119.
select pg_temp.sfr('porky-burger', null, 109, null, null, null);
select pg_temp.sfr('chicken-teddy', null, 109, null, null, null);
select pg_temp.sfr('grill-burger', null, 129, null, null, null);
select pg_temp.sfr('cowboy-burger', null, 129, null, null, null);
-- Premium: allá no hay cortes; la Marina se llama Pacific; la Golden cuesta más e incluye papas (sin opción de combo).
select pg_temp.sfr('sirloin', false, null, null, null, null);
select pg_temp.sfr('picana', false, null, null, null, null);
select pg_temp.sfr('rib-eye', false, null, null, null, null);
select pg_temp.sfr('wagyu-cross', false, null, null, null, null);
select pg_temp.sfr('marina-burger', null, 199, null, 'Pacific Burger',
  '100 g de carne Angus, piña asada, camarones gratinados con mix de quesos gourmet y aderezo Teddy''s.');
select pg_temp.sfr('golden-burger', null, 229, pg_temp.drop_groups(pg_temp.groups_of('golden-burger'), array['combo','bebida']), null,
  '200 g de carne Angus, mix de quesos gourmet y cubierta de cheddar. Incluye 200 g de papas a la francesa.');
-- Alitas y boneless: 6 pzas $109, 12 pzas $179, 24 pzas $329, 32 pzas $429; aderezo extra $10.
select pg_temp.sfr('alitas-boneless', null, null,
  pg_temp.ader(pg_temp.set_price(pg_temp.set_price(pg_temp.set_price(pg_temp.groups_of('alitas-boneless'), 'tamano', 'p6', 109), 'tamano', 'p24', 329), 'tamano', 'p32', 429)), null, null);
-- Snacks (aderezo extra $10).
select pg_temp.sfr('snack-box', null, 189, pg_temp.ader(pg_temp.groups_of('snack-box')), null, null);
select pg_temp.sfr('papas-francesa', null, null,
  pg_temp.ader(pg_temp.set_price(pg_temp.set_price(pg_temp.groups_of('papas-francesa'), 'tamano', '200-g', 59), 'tamano', '300-g', 69)), null, null);
select pg_temp.sfr('teddys-special-fries', null, 129, pg_temp.ader(pg_temp.groups_of('teddys-special-fries')), null, null);
select pg_temp.sfr('papas-gajo', null, null,
  pg_temp.ader(pg_temp.set_price(pg_temp.set_price(pg_temp.groups_of('papas-gajo'), 'tamano', '200-g', 69), 'tamano', '300-g', 79)), null, null);
select pg_temp.sfr('aros-cebolla', null, null, pg_temp.ader(pg_temp.groups_of('aros-cebolla')), null, null);
select pg_temp.sfr('nuggets', null, null, pg_temp.ader(pg_temp.groups_of('nuggets')), null, null);
select pg_temp.sfr('dedos-mozzarella', null, null,
  pg_temp.ader(pg_temp.set_price(pg_temp.set_price(pg_temp.groups_of('dedos-mozzarella'), 'tamano', '6-piezas', 89), 'tamano', '9-piezas', 119)), null, null);
-- Malteadas: Oreo $139 y Snickers $119 (nueva).
select pg_temp.sfr('malteada-oreo', null, 139, null, null, null);
select pg_temp.sfr('malteada-snickers', true, 119, null, null, null);
-- Bebidas fresh a $49 (la "Piña colada" allá se llama "Piña").
select pg_temp.sfr(id, null, 49, null, case when id = 'fresh-pina-colada' then 'Piña' else null end, null)
from public.menu_products where id like 'fresh-%';
