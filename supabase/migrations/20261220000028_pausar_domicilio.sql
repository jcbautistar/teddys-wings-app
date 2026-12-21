-- Alta demanda: el dueño puede pausar el domicilio de una sucursal (solo recoger en sucursal). Cada sucursal es independiente.
alter table public.branches add column if not exists delivery_paused boolean not null default false;

create or replace function public.owner_set_delivery_paused(p_branch text, p_paused boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  if not exists (select 1 from public.branches where id = p_branch) then return 'invalid'; end if;
  update public.branches set delivery_paused = coalesce(p_paused, false) where id = p_branch;
  return 'ok';
end;
$$;
revoke all on function public.owner_set_delivery_paused(text, boolean) from public, anon;
grant execute on function public.owner_set_delivery_paused(text, boolean) to authenticated;

create or replace function public.branch_demand(p_branch text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_mode text := coalesce((select value #>> '{}' from public.app_settings where key = 'demand_mode'), 'auto');
  v_threshold integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'demand_threshold'), 8);
  v_extra integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'demand_extra_minutes'), 15);
  v_active integer;
  v_high boolean;
  v_paused boolean := coalesce((select delivery_paused from public.branches where id = p_branch), false);
begin
  if v_mode = 'high' then
    v_high := true;
  elsif v_mode = 'normal' then
    v_high := false;
  else
    select count(*) into v_active from public.orders
     where branch_id = p_branch and status in ('received', 'preparing') and payment_state in ('paid', 'on_delivery');
    v_high := v_active >= v_threshold;
  end if;
  return jsonb_build_object('level', case when v_high then 'high' else 'normal' end, 'extraMinutes', case when v_high then v_extra else 0 end, 'deliveryPaused', v_paused);
end;
$$;
