-- Teddy's Wings · dos cosas que pide la App Store:
--   1) El cliente puede ELIMINAR su cuenta desde la app (la función `delete-account` llama a delete_account_prepare y luego
--      borra la cuenta de Supabase Auth). Los pedidos se conservan para contabilidad, pero ya sin datos personales.
--   2) Una cuenta de revisión: el revisor de Apple puede hacer un pedido de prueba aunque el local esté cerrado.
--      La cuenta se marca con app_settings.review_user_id (solo el servidor la escribe).

-- ───────── 1) Pedidos sin dueño después de eliminar la cuenta
alter table public.orders alter column customer_id drop not null;
alter table public.orders drop constraint orders_customer_id_fkey;
alter table public.orders
  add constraint orders_customer_id_fkey foreign key (customer_id) references auth.users (id) on delete set null;

-- Solo service_role (la llama la función `delete-account` con el usuario ya identificado). Responde: ok | staff | active_orders
--   staff          → las cuentas del equipo (y la del dueño) no se eliminan desde la app
--   active_orders  → hay un pedido en camino o un pago por confirmar; que espere a que termine
-- Con ok, los pedidos del cliente quedan SIN su nombre, celular ni domicilio (se conserva lo contable: productos y montos).
create function public.delete_account_prepare(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if exists (select 1 from public.staff where user_id = p_user) then return 'staff'; end if;
  if exists (
    select 1 from public.orders
     where customer_id = p_user
       and status not in ('delivered', 'cancelled')
       and (payment_state in ('paid', 'on_delivery')
            or (payment_state = 'pending' and created_at > now() - interval '45 minutes'))
  ) then
    return 'active_orders';
  end if;

  update public.orders
     set contact_name = 'Cuenta eliminada',
         contact_phone = '0000000000',
         checkout_url = null,
         delivery = case
           when delivery is null then null
           else jsonb_build_object(
             'street', 'Cuenta eliminada',
             'colonia', 'Cuenta eliminada',
             'point', jsonb_build_object('lat', 0, 'lng', 0),
             'distanceKm', coalesce(delivery -> 'distanceKm', '0'::jsonb))
         end
   where customer_id = p_user;
  return 'ok';
end;
$$;
revoke all on function public.delete_account_prepare(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_prepare(uuid) to service_role;

-- ───────── 2) Cuenta de revisión
-- La app pregunta "¿esta sesión es la cuenta de revisión?" para dejarla pedir fuera de horario (el servidor lo vuelve a revisar).
create function public.is_review_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select value #>> '{}' from public.app_settings where key = 'review_user_id') = (select auth.uid())::text,
    false);
$$;
revoke all on function public.is_review_account() from public, anon;
grant execute on function public.is_review_account() to authenticated;

comment on table public.app_settings is 'Solo servidor. test_mode=true permite pedir fuera de horario y pagar con tarjeta simulada. review_user_id = id de la cuenta que usa el revisor de Apple (puede pedir fuera de horario). Apagar antes de abrir al público: update public.app_settings set value = ''false'' where key = ''test_mode'';';
