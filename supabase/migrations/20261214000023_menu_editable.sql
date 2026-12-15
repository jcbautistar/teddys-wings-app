-- Menú editable: categorías y productos viven en la base de datos. Solo el dueño los agrega, cambia o borra
-- (Modo equipo → Dueño → Menú). Los clientes los ven al instante (realtime) y el servidor cobra con estos precios.
-- Las opciones de cada producto (tamaños, salsas, combo…) se guardan como JSON en option_groups.

create table public.menu_categories (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (length(btrim(name)) between 2 and 40),
  subtitle text check (subtitle is null or length(subtitle) <= 80),
  sort integer not null default 0,
  active boolean not null default true
);
create table public.menu_products (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  category_id text not null references public.menu_categories (id) on delete restrict,
  name text not null check (length(btrim(name)) between 2 and 60),
  description text check (description is null or length(description) <= 300),
  base_price integer not null check (base_price between 0 and 10000), -- 0 = el precio sale de las opciones (tamaños)
  option_groups jsonb not null default '[]'::jsonb check (jsonb_typeof(option_groups) = 'array' and jsonb_array_length(option_groups) <= 12),
  image_path text check (image_path is null or length(image_path) <= 200), -- archivo dentro del bucket menu-images
  active boolean not null default true,
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);
create index menu_products_category_idx on public.menu_products (category_id, sort);

create function private.menu_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger menu_products_touch before update on public.menu_products
  for each row execute function private.menu_touch();

alter table public.menu_categories enable row level security;
alter table public.menu_products enable row level security;
revoke all on table public.menu_categories, public.menu_products from anon, authenticated;
grant select on table public.menu_categories, public.menu_products to anon, authenticated;
grant insert, update, delete on table public.menu_categories, public.menu_products to authenticated;
grant all on table public.menu_categories, public.menu_products to service_role;

create policy "menu_categories: todos ven las activas" on public.menu_categories
  for select to anon, authenticated using (active);
create policy "menu_categories: el dueño ve todas" on public.menu_categories
  for select to authenticated using ((select private.is_owner()));
create policy "menu_categories: solo el dueño agrega" on public.menu_categories
  for insert to authenticated with check ((select private.is_owner()));
create policy "menu_categories: solo el dueño edita" on public.menu_categories
  for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "menu_categories: solo el dueño borra" on public.menu_categories
  for delete to authenticated using ((select private.is_owner()));

create policy "menu_products: todos ven los activos" on public.menu_products
  for select to anon, authenticated using (active);
create policy "menu_products: el dueño ve todos" on public.menu_products
  for select to authenticated using ((select private.is_owner()));
create policy "menu_products: solo el dueño agrega" on public.menu_products
  for insert to authenticated with check ((select private.is_owner()));
create policy "menu_products: solo el dueño edita" on public.menu_products
  for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create policy "menu_products: solo el dueño borra" on public.menu_products
  for delete to authenticated using ((select private.is_owner()));

alter publication supabase_realtime add table public.menu_categories, public.menu_products;

-- Fotos del menú: bucket público (se ven sin iniciar sesión), solo el dueño sube, cambia o borra.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-images', 'menu-images', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "menu-images: solo el dueño sube" on storage.objects
  for insert to authenticated with check (bucket_id = 'menu-images' and (select private.is_owner()));
create policy "menu-images: solo el dueño reemplaza" on storage.objects
  for update to authenticated using (bucket_id = 'menu-images' and (select private.is_owner()))
  with check (bucket_id = 'menu-images' and (select private.is_owner()));
create policy "menu-images: solo el dueño borra" on storage.objects
  for delete to authenticated using (bucket_id = 'menu-images' and (select private.is_owner()));

-- ───────── Menú actual (el mismo que traía la app)
insert into public.menu_categories (id, name, subtitle, sort) values
  ('burgers', 'Hamburguesas', '100 g de carne Angus 100% res', 10),
  ('gourmet', 'Gourmet Burgers', null, 20),
  ('alitas', 'Alitas & Boneless', null, 30),
  ('snacks', 'Snacks', null, 40),
  ('malteadas', 'Malteadas', null, 50),
  ('bebidas', 'Bebidas', null, 60),
  ('postres', 'Postres', null, 70);

with t(key, groups) as (values
  ('t1', $j$[{"id":"carne","name":"Carne","max":1,"choices":[{"id":"doble","name":"Doble carne (+100 g)","price":39}]},{"id":"combo","name":"¿Lo hacemos combo?","max":1,"choices":[{"id":"combo","name":"Hazla combo: papas 200 g + bebida","price":79}]},{"id":"bebida","name":"Bebida del combo","required":true,"max":1,"visibleWhen":{"groupId":"combo","choiceId":"combo"},"choices":[{"id":"soda-coca-cola","name":"Coca-Cola 355 ml","price":0},{"id":"soda-coca-cola-zero","name":"Coca-Cola Zero 355 ml","price":0},{"id":"soda-manzanita-mundet","name":"Manzanita Mundet 355 ml","price":0},{"id":"soda-sprite","name":"Sprite 355 ml","price":0},{"id":"fresh-pepino-limon","name":"Pepino limón 470 ml","price":0},{"id":"fresh-frutos-rojos","name":"Frutos rojos 470 ml","price":0},{"id":"fresh-maracuya","name":"Maracuyá 470 ml","price":0},{"id":"fresh-pina-colada","name":"Piña colada 470 ml","price":0},{"id":"fresh-mora-azul","name":"Mora azul 470 ml","price":0},{"id":"fresh-mojito-sin-alcohol","name":"Mojito (sin alcohol) 470 ml","price":0},{"id":"fresh-manzana-verde","name":"Manzana verde 470 ml","price":0},{"id":"fresh-lichi","name":"Lichi 470 ml","price":0}]}]$j$::jsonb),
  ('t2', $j$[{"id":"carne","name":"Carne","max":1,"choices":[{"id":"doble","name":"Doble carne (+100 g)","price":49}]},{"id":"combo","name":"¿Lo hacemos combo?","max":1,"choices":[{"id":"combo","name":"Hazla combo: papas 200 g + bebida","price":79}]},{"id":"bebida","name":"Bebida del combo","required":true,"max":1,"visibleWhen":{"groupId":"combo","choiceId":"combo"},"choices":[{"id":"soda-coca-cola","name":"Coca-Cola 355 ml","price":0},{"id":"soda-coca-cola-zero","name":"Coca-Cola Zero 355 ml","price":0},{"id":"soda-manzanita-mundet","name":"Manzanita Mundet 355 ml","price":0},{"id":"soda-sprite","name":"Sprite 355 ml","price":0},{"id":"fresh-pepino-limon","name":"Pepino limón 470 ml","price":0},{"id":"fresh-frutos-rojos","name":"Frutos rojos 470 ml","price":0},{"id":"fresh-maracuya","name":"Maracuyá 470 ml","price":0},{"id":"fresh-pina-colada","name":"Piña colada 470 ml","price":0},{"id":"fresh-mora-azul","name":"Mora azul 470 ml","price":0},{"id":"fresh-mojito-sin-alcohol","name":"Mojito (sin alcohol) 470 ml","price":0},{"id":"fresh-manzana-verde","name":"Manzana verde 470 ml","price":0},{"id":"fresh-lichi","name":"Lichi 470 ml","price":0}]}]$j$::jsonb),
  ('t3', $j$[{"id":"refresco-extra","name":"¿Agregas un refresco?","max":1,"choices":[{"id":"soda-coca-cola","name":"Coca-Cola 355 ml","price":38},{"id":"soda-coca-cola-zero","name":"Coca-Cola Zero 355 ml","price":38},{"id":"soda-manzanita-mundet","name":"Manzanita Mundet 355 ml","price":38},{"id":"soda-sprite","name":"Sprite 355 ml","price":38}]}]$j$::jsonb),
  ('t4', $j$[{"id":"combo","name":"¿Lo hacemos combo?","max":1,"choices":[{"id":"combo","name":"Hazla combo: papas 200 g + bebida","price":79}]},{"id":"bebida","name":"Bebida del combo","required":true,"max":1,"visibleWhen":{"groupId":"combo","choiceId":"combo"},"choices":[{"id":"soda-coca-cola","name":"Coca-Cola 355 ml","price":0},{"id":"soda-coca-cola-zero","name":"Coca-Cola Zero 355 ml","price":0},{"id":"soda-manzanita-mundet","name":"Manzanita Mundet 355 ml","price":0},{"id":"soda-sprite","name":"Sprite 355 ml","price":0},{"id":"fresh-pepino-limon","name":"Pepino limón 470 ml","price":0},{"id":"fresh-frutos-rojos","name":"Frutos rojos 470 ml","price":0},{"id":"fresh-maracuya","name":"Maracuyá 470 ml","price":0},{"id":"fresh-pina-colada","name":"Piña colada 470 ml","price":0},{"id":"fresh-mora-azul","name":"Mora azul 470 ml","price":0},{"id":"fresh-mojito-sin-alcohol","name":"Mojito (sin alcohol) 470 ml","price":0},{"id":"fresh-manzana-verde","name":"Manzana verde 470 ml","price":0},{"id":"fresh-lichi","name":"Lichi 470 ml","price":0}]}]$j$::jsonb),
  ('t5', $j$[{"id":"tipo","name":"Tipo","required":true,"max":1,"choices":[{"id":"alitas","name":"Alitas","price":0},{"id":"boneless","name":"Boneless","price":0}]},{"id":"tamano","name":"Tamaño","required":true,"max":1,"choices":[{"id":"p6","name":"6 piezas · 1 salsa","summary":"6 piezas","pieces":6,"price":99},{"id":"p12","summary":"12 piezas","pieces":12,"name":"12 piezas · hasta 2 salsas","price":179},{"id":"p24","summary":"24 piezas","pieces":24,"name":"24 piezas · hasta 3 salsas","price":299},{"id":"p32","summary":"32 piezas","pieces":32,"name":"32 piezas · hasta 4 salsas","price":389}]},{"id":"salsas","name":"Salsas","required":true,"splitsPieces":true,"noneChoiceId":"sin-salsa","limitBy":{"groupId":"tamano","byChoice":{"p6":1,"p12":2,"p24":3,"p32":4}},"choices":[{"id":"sin-salsa","name":"Sin salsa","price":0},{"id":"mango-habanero","name":"Mango Habanero","price":0},{"id":"bbq-chipotle","name":"BBQ Chipotle","price":0},{"id":"diablo","name":"Diablo","price":0},{"id":"maracuya-habanero","name":"Maracuyá Habanero","price":0},{"id":"naranja-chipotle","name":"Naranja Chipotle","price":0},{"id":"chip-s-jalapeno","name":"Chip's Jalapeño","price":0},{"id":"cheetos-flamin-hot","name":"Cheetos Flamin' Hot","price":0},{"id":"doritos-nacho","name":"Doritos Nacho","price":0},{"id":"takis-fuego","name":"Takis Fuego","price":0},{"id":"cheetos-torciditos","name":"Cheetos Torciditos","price":0},{"id":"pica-fresa","name":"Pica Fresa","price":0},{"id":"skwinkles","name":"Skwinkles","price":0},{"id":"tamarindo","name":"Tamarindo","price":0},{"id":"bufalo","name":"Búfalo","price":0},{"id":"original-hot","name":"Original Hot","price":0},{"id":"cajun","name":"Cajún","price":0},{"id":"pina-picante","name":"Piña Picante","price":0},{"id":"bbq","name":"BBQ","price":0},{"id":"honey-mustard","name":"Honey Mustard","price":0},{"id":"mezcal","name":"Mezcal","price":0},{"id":"queso-parmesano","name":"Queso Parmesano","price":0},{"id":"lemon-pepper","name":"Lemon Pepper","price":0}]},{"id":"combo","name":"¿Lo hacemos combo?","max":1,"choices":[{"id":"combo","name":"Hazla combo: papas 200 g + bebida","price":79}]},{"id":"bebida","name":"Bebida del combo","required":true,"max":1,"visibleWhen":{"groupId":"combo","choiceId":"combo"},"choices":[{"id":"soda-coca-cola","name":"Coca-Cola 355 ml","price":0},{"id":"soda-coca-cola-zero","name":"Coca-Cola Zero 355 ml","price":0},{"id":"soda-manzanita-mundet","name":"Manzanita Mundet 355 ml","price":0},{"id":"soda-sprite","name":"Sprite 355 ml","price":0},{"id":"fresh-pepino-limon","name":"Pepino limón 470 ml","price":0},{"id":"fresh-frutos-rojos","name":"Frutos rojos 470 ml","price":0},{"id":"fresh-maracuya","name":"Maracuyá 470 ml","price":0},{"id":"fresh-pina-colada","name":"Piña colada 470 ml","price":0},{"id":"fresh-mora-azul","name":"Mora azul 470 ml","price":0},{"id":"fresh-mojito-sin-alcohol","name":"Mojito (sin alcohol) 470 ml","price":0},{"id":"fresh-manzana-verde","name":"Manzana verde 470 ml","price":0},{"id":"fresh-lichi","name":"Lichi 470 ml","price":0}]},{"id":"aderezo","name":"Aderezo extra","max":5,"choices":[{"id":"ranch","name":"Ranch","price":15},{"id":"queso-azul","name":"Queso azul","price":15},{"id":"teddy-s","name":"Teddy's","price":15},{"id":"bbq","name":"BBQ","price":15},{"id":"cheddar","name":"Cheddar","price":15}]}]$j$::jsonb),
  ('t6', $j$[{"id":"aderezo","name":"Aderezo extra","max":5,"choices":[{"id":"ranch","name":"Ranch","price":15},{"id":"queso-azul","name":"Queso azul","price":15},{"id":"teddy-s","name":"Teddy's","price":15},{"id":"bbq","name":"BBQ","price":15},{"id":"cheddar","name":"Cheddar","price":15}]}]$j$::jsonb),
  ('t7', $j$[{"id":"tamano","name":"Tamaño","required":true,"max":1,"choices":[{"id":"200-g","name":"200 g","price":55},{"id":"300-g","name":"300 g","price":65}]},{"id":"aderezo","name":"Aderezo extra","max":5,"choices":[{"id":"ranch","name":"Ranch","price":15},{"id":"queso-azul","name":"Queso azul","price":15},{"id":"teddy-s","name":"Teddy's","price":15},{"id":"bbq","name":"BBQ","price":15},{"id":"cheddar","name":"Cheddar","price":15}]}]$j$::jsonb),
  ('t8', $j$[{"id":"tamano","name":"Tamaño","required":true,"max":1,"choices":[{"id":"200-g","name":"200 g","price":59},{"id":"300-g","name":"300 g","price":69}]},{"id":"aderezo","name":"Aderezo extra","max":5,"choices":[{"id":"ranch","name":"Ranch","price":15},{"id":"queso-azul","name":"Queso azul","price":15},{"id":"teddy-s","name":"Teddy's","price":15},{"id":"bbq","name":"BBQ","price":15},{"id":"cheddar","name":"Cheddar","price":15}]}]$j$::jsonb),
  ('t9', $j$[{"id":"tamano","name":"Tamaño","required":true,"max":1,"choices":[{"id":"8-piezas","name":"8 piezas","price":79},{"id":"12-piezas","name":"12 piezas","price":99}]},{"id":"aderezo","name":"Aderezo extra","max":5,"choices":[{"id":"ranch","name":"Ranch","price":15},{"id":"queso-azul","name":"Queso azul","price":15},{"id":"teddy-s","name":"Teddy's","price":15},{"id":"bbq","name":"BBQ","price":15},{"id":"cheddar","name":"Cheddar","price":15}]}]$j$::jsonb),
  ('t10', $j$[{"id":"tamano","name":"Tamaño","required":true,"max":1,"choices":[{"id":"6-piezas","name":"6 piezas","price":79},{"id":"9-piezas","name":"9 piezas","price":99}]},{"id":"aderezo","name":"Aderezo extra","max":5,"choices":[{"id":"ranch","name":"Ranch","price":15},{"id":"queso-azul","name":"Queso azul","price":15},{"id":"teddy-s","name":"Teddy's","price":15},{"id":"bbq","name":"BBQ","price":15},{"id":"cheddar","name":"Cheddar","price":15}]}]$j$::jsonb),
  ('t11', $j$[]$j$::jsonb)
)
insert into public.menu_products (id, category_id, name, description, base_price, option_groups, sort)
select v.id, v.category_id, v.name, v.description, v.base_price, t.groups, v.sort
from (values
  ('teddy-burger', 'burgers', 'Teddy Burger', 'Mix de quesos gourmet y aderezo Teddy. Con lechuga y tomate.', 79, 't1', 10),
  ('smash-teddy', 'burgers', 'Smash Teddy', 'Quesos gourmet, mermelada de tocino y aderezo Teddy.', 79, 't1', 20),
  ('aloha-burger', 'burgers', 'Aloha Burger', 'Piña asada, mix de quesos gourmet y aderezo Teddy. Con lechuga y tomate.', 99, 't1', 30),
  ('porky-burger', 'burgers', 'Porky Burger', 'Tocino crujiente, mix de quesos gourmet y BBQ. Con lechuga y tomate.', 99, 't1', 40),
  ('chicken-teddy', 'burgers', 'Chicken Teddy', 'Pollo crispy, mix de quesos gourmet y aderezo Teddy. Con lechuga y tomate.', 99, 't2', 50),
  ('grill-burger', 'burgers', 'Grill Burger', '+100 g de arrachera, mix de quesos gourmet y aderezo Teddy. Con lechuga y tomate.', 119, 't1', 60),
  ('cowboy-burger', 'burgers', 'Cowboy Burger', 'Mix de quesos gourmet, aros de cebolla, tocino crujiente y BBQ. Con lechuga y tomate.', 119, 't1', 70),
  ('sirloin', 'gourmet', 'Sirloin 170 g', 'Corte de carne, mix de quesos gourmet, mermelada de tocino y aderezo Teddy. Incluye 200 g de papas a la francesa.', 209, 't3', 80),
  ('picana', 'gourmet', 'Picaña 170 g', 'Corte de carne, mix de quesos gourmet, mermelada de tocino y aderezo Teddy. Incluye 200 g de papas a la francesa.', 219, 't3', 90),
  ('rib-eye', 'gourmet', 'Rib Eye 170 g', 'Corte de carne, mix de quesos gourmet, mermelada de tocino y aderezo Teddy. Incluye 200 g de papas a la francesa.', 249, 't3', 100),
  ('wagyu-cross', 'gourmet', 'Wagyu Cross 227 g', 'Corte de carne, mix de quesos gourmet, mermelada de tocino y aderezo Teddy. Incluye 200 g de papas a la francesa.', 299, 't3', 110),
  ('golden-burger', 'gourmet', 'Golden Burger', '200 g de carne Angus, mix de quesos gourmet, cubierta de cheddar y trozos de tocino crujiente.', 199, 't4', 120),
  ('marina-burger', 'gourmet', 'Marina Burger', '100 g de carne Angus, piña asada, camarones gratinados con mix de quesos gourmet y aderezo Teddy. Con lechuga y tomate.', 179, 't4', 130),
  ('alitas-boneless', 'alitas', 'Alitas o Boneless', 'Elige tamaño y tus salsas (o sin salsa). Hazla combo con papas y bebida.', 0, 't5', 140),
  ('snack-box', 'snacks', 'Snack Box', '½ orden de papas, gajo, nuggets, dedos de mozzarella y aros de cebolla.', 189, 't6', 150),
  ('papas-francesa', 'snacks', 'Papas a la francesa', 'Papas fritas clásicas.', 0, 't7', 160),
  ('teddys-special-fries', 'snacks', 'Teddy''s Special Fries', '200 g de papas, queso cheddar, 50 g de carne y mermelada de tocino.', 119, 't6', 170),
  ('papas-gajo', 'snacks', 'Papas gajo', 'Papas en gajo sazonadas.', 0, 't8', 180),
  ('aros-cebolla', 'snacks', 'Aros de cebolla', 'Aros de cebolla empanizados.', 0, 't9', 190),
  ('nuggets', 'snacks', 'Nuggets', 'Nuggets de pollo.', 0, 't9', 200),
  ('dedos-mozzarella', 'snacks', 'Dedos de mozzarella', 'Dedos de queso mozzarella empanizados.', 0, 't10', 210),
  ('malteada-kinder', 'malteadas', 'Kinder', 'Malteada premium Kinder.', 139, 't11', 220),
  ('malteada-magnum', 'malteadas', 'Magnum', 'Malteada premium Magnum.', 129, 't11', 230),
  ('malteada-oreo', 'malteadas', 'Oreo', 'Malteada premium Oreo.', 129, 't11', 240),
  ('malteada-vainilla', 'malteadas', 'Vainilla', 'Malteada clásica.', 69, 't11', 250),
  ('malteada-cookies-cream', 'malteadas', 'Cookies & Cream', 'Malteada clásica.', 69, 't11', 260),
  ('malteada-fresa', 'malteadas', 'Fresa', 'Malteada clásica.', 69, 't11', 270),
  ('malteada-chocolate', 'malteadas', 'Chocolate', 'Malteada clásica.', 69, 't11', 280),
  ('fresh-pepino-limon', 'bebidas', 'Pepino limón', 'Bebida fresh, 470 ml', 45, 't11', 290),
  ('fresh-frutos-rojos', 'bebidas', 'Frutos rojos', 'Bebida fresh, 470 ml', 45, 't11', 300),
  ('fresh-maracuya', 'bebidas', 'Maracuyá', 'Bebida fresh, 470 ml', 45, 't11', 310),
  ('fresh-pina-colada', 'bebidas', 'Piña colada', 'Bebida fresh, 470 ml', 45, 't11', 320),
  ('fresh-mora-azul', 'bebidas', 'Mora azul', 'Bebida fresh, 470 ml', 45, 't11', 330),
  ('fresh-mojito-sin-alcohol', 'bebidas', 'Mojito (sin alcohol)', 'Bebida fresh, 470 ml', 45, 't11', 340),
  ('fresh-manzana-verde', 'bebidas', 'Manzana verde', 'Bebida fresh, 470 ml', 45, 't11', 350),
  ('fresh-lichi', 'bebidas', 'Lichi', 'Bebida fresh, 470 ml', 45, 't11', 360),
  ('soda-coca-cola', 'bebidas', 'Coca-Cola', 'Refresco, 355 ml', 38, 't11', 370),
  ('soda-coca-cola-zero', 'bebidas', 'Coca-Cola Zero', 'Refresco, 355 ml', 38, 't11', 380),
  ('soda-manzanita-mundet', 'bebidas', 'Manzanita Mundet', 'Refresco, 355 ml', 38, 't11', 390),
  ('soda-sprite', 'bebidas', 'Sprite', 'Refresco, 355 ml', 38, 't11', 400),
  ('tiramisu', 'postres', 'Tiramisú', null, 69, 't11', 410)
) as v(id, category_id, name, description, base_price, tkey, sort)
join t on t.key = v.tkey;
