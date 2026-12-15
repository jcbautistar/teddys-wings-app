-- Teddy's Wings · versión 1.1: el cliente califica el pedido, el repartidor y los productos (una sola vez por pedido).
create table public.order_feedback (
  order_id uuid primary key references public.orders (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  branch_id text not null references public.branches (id),
  order_rating smallint not null check (order_rating between 1 and 5),
  -- Solo pedidos a domicilio califican al repartidor.
  driver_rating smallint check (driver_rating between 1 and 5),
  -- [{ "name": "Teddy Burger", "up": true }, ...]
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30),
  comment text check (comment is null or length(comment) <= 500),
  created_at timestamptz not null default now()
);
create index order_feedback_customer_idx on public.order_feedback (customer_id);
create index order_feedback_branch_idx on public.order_feedback (branch_id, created_at desc);

alter table public.order_feedback enable row level security;
revoke all on table public.order_feedback from anon, authenticated;
grant select on table public.order_feedback to authenticated;
grant all on table public.order_feedback to service_role;

-- Cada cliente ve las suyas; el dueño y el encargado ven las de su sucursal. Solo se escribe con la función de abajo.
create policy "calificaciones: el cliente ve las suyas" on public.order_feedback
  for select to authenticated using ((select auth.uid()) = customer_id);
create policy "calificaciones: el equipo las ve" on public.order_feedback
  for select to authenticated using (private.staff_can(branch_id, array['owner', 'manager']::public.staff_role[]));

create function public.submit_feedback(
  p_order uuid, p_order_rating integer, p_driver_rating integer, p_comment text, p_items jsonb
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_driver smallint;
begin
  select * into v_order from public.orders where id = p_order and customer_id = (select auth.uid());
  if not found then return 'not_found'; end if;
  if v_order.status <> 'delivered' then return 'not_delivered'; end if;
  if exists (select 1 from public.order_feedback where order_id = p_order) then return 'already'; end if;
  if p_order_rating is null or p_order_rating not between 1 and 5 then return 'invalid'; end if;
  v_driver := case
    when v_order.mode = 'delivery' and p_driver_rating between 1 and 5 then p_driver_rating::smallint
    else null
  end;
  insert into public.order_feedback (order_id, customer_id, branch_id, order_rating, driver_rating, items, comment)
  values (
    p_order, v_order.customer_id, v_order.branch_id, p_order_rating::smallint, v_driver,
    case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end,
    nullif(btrim(left(coalesce(p_comment, ''), 500)), '')
  );
  return 'ok';
end;
$$;
revoke all on function public.submit_feedback(uuid, integer, integer, text, jsonb) from public, anon;
grant execute on function public.submit_feedback(uuid, integer, integer, text, jsonb) to authenticated;
