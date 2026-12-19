-- Snickers entra al menú base (Calimaya) a $109, como en el menú impreso. En San Francisco del Rincón sigue en $119 (override de la migración 25).
update public.menu_products set base_price = 109, active = true where id = 'malteada-snickers';

-- Golden Burger en San Francisco del Rincón: ya incluye papas, así que en lugar de "hazla combo" se ofrece agregar una bebida o una malteada (opcional).
update public.menu_branch_overrides set option_groups = jsonb_build_array(
  jsonb_build_object('id','bebida-extra','name','¿Agregas una bebida?','max',1,'choices', jsonb_build_array(
    jsonb_build_object('id','soda-coca-cola','name','Coca-Cola 355 ml','price',38),
    jsonb_build_object('id','soda-coca-cola-zero','name','Coca-Cola Zero 355 ml','price',38),
    jsonb_build_object('id','soda-manzanita-mundet','name','Manzanita Mundet 355 ml','price',38),
    jsonb_build_object('id','soda-sprite','name','Sprite 355 ml','price',38),
    jsonb_build_object('id','fresh-pepino-limon','name','Pepino limón 470 ml','price',49),
    jsonb_build_object('id','fresh-frutos-rojos','name','Frutos rojos 470 ml','price',49),
    jsonb_build_object('id','fresh-maracuya','name','Maracuyá 470 ml','price',49),
    jsonb_build_object('id','fresh-pina-colada','name','Piña 470 ml','price',49),
    jsonb_build_object('id','fresh-mora-azul','name','Mora azul 470 ml','price',49),
    jsonb_build_object('id','fresh-mojito-sin-alcohol','name','Mojito (sin alcohol) 470 ml','price',49),
    jsonb_build_object('id','fresh-manzana-verde','name','Manzana verde 470 ml','price',49),
    jsonb_build_object('id','fresh-lichi','name','Lichi 470 ml','price',49))),
  jsonb_build_object('id','malteada-extra','name','¿Agregas una malteada?','max',1,'choices', jsonb_build_array(
    jsonb_build_object('id','malteada-kinder','name','Kinder','price',139),
    jsonb_build_object('id','malteada-magnum','name','Magnum','price',129),
    jsonb_build_object('id','malteada-oreo','name','Oreo','price',139),
    jsonb_build_object('id','malteada-snickers','name','Snickers','price',119),
    jsonb_build_object('id','malteada-vainilla','name','Vainilla','price',69),
    jsonb_build_object('id','malteada-cookies-cream','name','Cookies & Cream','price',69),
    jsonb_build_object('id','malteada-fresa','name','Fresa','price',69),
    jsonb_build_object('id','malteada-chocolate','name','Chocolate','price',69)))
) where branch_id = 'sfr' and product_id = 'golden-burger';
