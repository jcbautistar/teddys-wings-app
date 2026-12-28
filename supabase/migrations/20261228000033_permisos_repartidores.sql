-- Faltaban los permisos de la tabla: la app recibía "permission denied" y el alta de repartidores se quedaba cargando.
-- Quién puede ver o cambiar cada fila lo siguen decidiendo las políticas (equipo de la sucursal ve; solo el dueño cambia).
revoke all on table public.drivers from anon, authenticated;
grant select, insert, update, delete on table public.drivers to authenticated;
grant all on table public.drivers to service_role;
