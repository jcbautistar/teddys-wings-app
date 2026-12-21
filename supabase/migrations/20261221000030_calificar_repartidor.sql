-- Calificación del repartidor: se guarda a quién se calificó, las etiquetas y se recalcula su promedio.

alter table public.order_feedback
  add column driver_id uuid references public.drivers (id) on delete set null,
  add column driver_tags text[] not null default '{}';

drop function public.submit_feedback(uuid, integer, integer, text, jsonb);

create function public.submit_feedback(
  p_order uuid, p_order_rating integer, p_driver_rating integer, p_comment text, p_items jsonb,
  p_driver_tags text[] default '{}'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_driver smallint;
  v_tags text[];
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
  -- Solo etiquetas conocidas.
  select coalesce(array_agg(t), '{}') into v_tags
  from (select distinct t from unnest(coalesce(p_driver_tags, '{}')) as t
        where t in ('fast', 'kind', 'intact', 'communication') limit 4) x;
  insert into public.order_feedback (order_id, customer_id, branch_id, order_rating, driver_rating, items, comment, driver_id, driver_tags)
  values (
    p_order, v_order.customer_id, v_order.branch_id, p_order_rating::smallint, v_driver,
    case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end,
    nullif(btrim(left(coalesce(p_comment, ''), 500)), ''),
    case when v_driver is not null then v_order.driver_id end,
    case when v_driver is not null then v_tags else '{}' end
  );
  if v_driver is not null and v_order.driver_id is not null then
    update public.drivers d set
      rating_count = s.n,
      rating_avg = s.avg
    from (
      select count(*)::int n, round(avg(driver_rating)::numeric, 2) avg
      from public.order_feedback where driver_id = v_order.driver_id and driver_rating is not null
    ) s
    where d.id = v_order.driver_id;
  end if;
  return 'ok';
end;
$$;
revoke all on function public.submit_feedback(uuid, integer, integer, text, jsonb, text[]) from public, anon;
grant execute on function public.submit_feedback(uuid, integer, integer, text, jsonb, text[]) to authenticated;
