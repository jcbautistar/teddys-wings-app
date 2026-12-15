-- Teddy's Wings · versión 1.1: si se agota un producto de un pedido ya hecho, la cocina avisa y el CLIENTE elige
-- (seguir sin ese producto, que lo contacten para cambiarlo, o cancelar todo). El reembolso de tarjeta lo hace el dueño a mano.
create table public.order_issues (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  branch_id text not null references public.branches (id),
  missing text[] not null check (cardinality(missing) between 1 and 30),
  status text not null default 'open' check (status in ('open', 'continued', 'swap', 'cancelled')),
  reported_by uuid default auth.uid() references auth.users (id) on delete set null,
  -- Tarjeta: cuánto hay que devolverle al cliente (el dueño lo hace a mano en Mercado Pago).
  refund_due numeric(10, 2) not null default 0 check (refund_due >= 0),
  refund_done boolean not null default false,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index order_issues_one_open on public.order_issues (order_id) where status = 'open';
create index order_issues_branch_idx on public.order_issues (branch_id, created_at desc);
create index order_issues_reporter_idx on public.order_issues (reported_by);

alter table public.order_issues enable row level security;
revoke all on table public.order_issues from anon, authenticated;
grant select on table public.order_issues to authenticated;
grant all on table public.order_issues to service_role;
create policy "avisos: el cliente ve los de su pedido" on public.order_issues
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid())));
create policy "avisos: el equipo los ve" on public.order_issues
  for select to authenticated
  using (private.staff_can(branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]));
alter publication supabase_realtime add table public.order_issues;

-- Cocina: avisa que se agotó algo de un pedido que todavía no sale.
create function public.report_missing(p_order uuid, p_items text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found
     or not private.staff_can(v_order.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]) then
    return 'denied';
  end if;
  if v_order.payment_state not in ('paid', 'on_delivery') or v_order.status not in ('received', 'preparing') then
    return 'closed';
  end if;
  if p_items is null or cardinality(p_items) = 0 or cardinality(p_items) > 30 then return 'invalid'; end if;
  if exists (select 1 from public.order_issues where order_id = p_order and status = 'open') then return 'already'; end if;
  -- Solo nombres que de verdad están en el pedido.
  if exists (
    select 1 from unnest(p_items) n
    where not exists (select 1 from jsonb_array_elements(v_order.lines) l where l ->> 'name' = n)
  ) then return 'invalid'; end if;
  insert into public.order_issues (order_id, branch_id, missing) values (p_order, v_order.branch_id, p_items);
  return 'ok';
end;
$$;
revoke all on function public.report_missing(uuid, text[]) from public, anon;
grant execute on function public.report_missing(uuid, text[]) to authenticated;

-- Cliente: elige qué hacer. p_choice = 'continue' (seguir sin eso), 'swap' (que lo contacten) o 'cancel'.
create function public.resolve_issue(p_issue uuid, p_choice text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_issue public.order_issues;
  v_order public.orders;
  v_lines jsonb;
  v_subtotal numeric;
  v_discount numeric;
  v_total numeric;
  v_refund numeric := 0;
begin
  select * into v_issue from public.order_issues where id = p_issue for update;
  if not found then return 'not_found'; end if;
  select * into v_order from public.orders where id = v_issue.order_id and customer_id = (select auth.uid()) for update;
  if not found then return 'not_found'; end if;
  if v_issue.status <> 'open' then return 'closed'; end if;
  if v_order.status not in ('received', 'preparing') then return 'closed'; end if;

  if p_choice = 'swap' then
    update public.order_issues set status = 'swap', resolved_at = now() where id = p_issue;
    return 'ok';
  elsif p_choice = 'continue' then
    select coalesce(jsonb_agg(l order by ord), '[]'::jsonb) into v_lines
      from jsonb_array_elements(v_order.lines) with ordinality as t(l, ord)
     where not ((l ->> 'name') = any (v_issue.missing));
    if jsonb_array_length(v_lines) = 0 or not exists (
      select 1 from jsonb_array_elements(v_lines) l where coalesce((l ->> 'isReward')::boolean, false) = false
    ) then
      p_choice := 'cancel';
    else
      select coalesce(sum((l ->> 'quantity')::numeric * (l ->> 'unitPrice')::numeric), 0) into v_subtotal
        from jsonb_array_elements(v_lines) l where coalesce((l ->> 'isReward')::boolean, false) = false;
      v_discount := least(v_order.discount, v_subtotal);
      v_total := v_subtotal - v_discount + v_order.delivery_fee + coalesce(v_order.tip, 0);
      if v_order.payment_state = 'paid' then v_refund := greatest(v_order.total - v_total, 0); end if;
      update public.orders set lines = v_lines, subtotal = v_subtotal, discount = v_discount, total = v_total where id = v_order.id;
      update public.order_issues set status = 'continued', refund_due = v_refund, resolved_at = now() where id = p_issue;
      return 'ok';
    end if;
  elsif p_choice <> 'cancel' then
    return 'invalid';
  end if;

  -- Cancelar todo (lo decide el cliente).
  if v_order.payment_state = 'paid' then v_refund := v_order.total; end if;
  insert into public.points_ledger (user_id, delta, reason, order_id, note)
  select v_order.customer_id, -sum(delta), 'adjust', v_order.id, 'Pedido cancelado'
    from public.points_ledger
   where order_id = v_order.id and reason in ('redeem', 'purchase')
  having coalesce(sum(delta), 0) <> 0;
  update public.orders
     set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = 'Producto agotado: el cliente canceló'
   where id = v_order.id;
  update public.order_issues set status = 'cancelled', refund_due = v_refund, resolved_at = now() where id = p_issue;
  return 'ok';
end;
$$;
revoke all on function public.resolve_issue(uuid, text) from public, anon;
grant execute on function public.resolve_issue(uuid, text) to authenticated;

-- El dueño marca el reembolso como hecho.
create function public.owner_mark_refunded(p_issue uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  update public.order_issues set refund_done = true where id = p_issue and refund_due > 0;
  return 'ok';
end;
$$;
revoke all on function public.owner_mark_refunded(uuid) from public, anon;
grant execute on function public.owner_mark_refunded(uuid) to authenticated;
