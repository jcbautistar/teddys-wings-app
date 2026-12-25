-- 1) Cerrar la tienda desde Modo dueño (por hoy, por varios días o hasta reabrir). 2) Inventario de alitas y boneless por piezas.

-- ───────── Tienda cerrada
alter table public.branches add column if not exists closed boolean not null default false;
alter table public.branches add column if not exists closed_until timestamptz;

create or replace function private.branch_closed_at(p_branch text, p_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.branches where id = p_branch and closed and (closed_until is null or p_at < closed_until));
$$;
revoke all on function private.branch_closed_at(text, timestamptz) from public, anon, authenticated;

-- p_days: 1 = solo hoy, 2 = hoy y mañana…; null = hasta que el dueño la abra. Vuelve a abrir sola a la medianoche local.
create or replace function public.owner_set_closed(p_branch text, p_closed boolean, p_days integer) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  if p_days is not null and p_days not between 1 and 30 then return 'invalid'; end if;
  update public.branches
     set closed = coalesce(p_closed, false),
         closed_until = case when p_closed and p_days is not null
           then (date_trunc('day', now() at time zone 'America/Mexico_City') + make_interval(days => p_days)) at time zone 'America/Mexico_City' end
   where id = p_branch;
  if not found then return 'invalid'; end if;
  return 'ok';
end;
$$;
revoke all on function public.owner_set_closed(text, boolean, integer) from public, anon;
grant execute on function public.owner_set_closed(text, boolean, integer) to authenticated;

alter publication supabase_realtime add table public.branches;

-- ───────── Inventario por piezas. Sin fila = no se está contando (se vende sin límite).
create table public.piece_stock (
  branch_id text not null references public.branches (id) on delete cascade,
  kind text not null check (kind in ('alitas', 'boneless')),
  pieces integer not null check (pieces between 0 and 99999),
  updated_at timestamptz not null default now(),
  primary key (branch_id, kind)
);
alter table public.piece_stock enable row level security;
revoke all on table public.piece_stock from anon, authenticated;
grant select on table public.piece_stock to anon, authenticated;
grant all on table public.piece_stock to service_role;
create policy "piece_stock: todos lo ven" on public.piece_stock for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.piece_stock;

-- Poner la cantidad contada (p_pieces) o dejar de contar (null). Dueño, encargado y cocina; el repartidor no.
create or replace function public.staff_set_stock(p_branch text, p_kind text, p_pieces integer) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.staff_can(p_branch, array['owner', 'manager', 'kitchen']::public.staff_role[]) then return 'denied'; end if;
  if p_pieces is null then
    delete from public.piece_stock where branch_id = p_branch and kind = p_kind;
    return 'ok';
  end if;
  insert into public.piece_stock (branch_id, kind, pieces) values (p_branch, p_kind, p_pieces)
  on conflict (branch_id, kind) do update set pieces = excluded.pieces, updated_at = now();
  return 'ok';
exception when check_violation or foreign_key_violation then
  return 'invalid';
end;
$$;

-- Sumar o restar (ventas en mostrador, producto nuevo) sin pisar lo que se vendió por la app en ese momento.
create or replace function public.staff_adjust_stock(p_branch text, p_kind text, p_delta integer) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.staff_can(p_branch, array['owner', 'manager', 'kitchen']::public.staff_role[]) then return 'denied'; end if;
  if p_delta is null or abs(p_delta) > 10000 then return 'invalid'; end if;
  update public.piece_stock set pieces = greatest(0, pieces + p_delta), updated_at = now() where branch_id = p_branch and kind = p_kind;
  if not found then return 'invalid'; end if;
  return 'ok';
exception when check_violation then
  return 'invalid';
end;
$$;
revoke all on function public.staff_set_stock(text, text, integer) from public, anon;
revoke all on function public.staff_adjust_stock(text, text, integer) from public, anon;
grant execute on function public.staff_set_stock(text, text, integer) to authenticated;
grant execute on function public.staff_adjust_stock(text, text, integer) to authenticated;

-- Piezas de cada tipo que lleva un pedido: {"alitas": 12, "boneless": 6}. Se leen de "Tipo: Alitas" y "Tamaño: 12 piezas".
create or replace function private.order_pieces(p_lines jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (
    select t.kind, sum(s.pieces * coalesce((l ->> 'quantity')::integer, 1))::integer as n
      from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l
      cross join lateral (
        select lower((regexp_match(d, '(?:^|: )(alitas|boneless)$', 'i'))[1]) as kind
          from jsonb_array_elements_text(coalesce(l -> 'details', '[]'::jsonb)) d where d ~* '(^|: )(alitas|boneless)$' limit 1
      ) t
      cross join lateral (
        select ((regexp_match(d, '(\d+) piezas$', 'i'))[1])::integer as pieces
          from jsonb_array_elements_text(coalesce(l -> 'details', '[]'::jsonb)) d where d ~* '\d+ piezas$' limit 1
      ) s
     group by t.kind
  ) x;
$$;
revoke all on function private.order_pieces(jsonb) from public, anon, authenticated;

alter table public.orders add column if not exists stock_taken jsonb;

-- Última revisión al guardar un pedido: tienda abierta y piezas suficientes (con candado: dos pedidos no se llevan las mismas).
create or replace function private.guard_new_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_taken jsonb := '{}'::jsonb;
begin
  -- La cuenta de revisión de Apple/Google puede pedir siempre y no mueve inventario.
  if new.customer_id::text = (select value #>> '{}' from public.app_settings where key = 'review_user_id') then return new; end if;
  if private.branch_closed_at(new.branch_id, now()) then
    raise exception 'TW_CLOSED: la sucursal está cerrada';
  end if;
  for r in select key as kind, value::integer as n from jsonb_each_text(private.order_pieces(new.lines)) order by key loop
    update public.piece_stock set pieces = pieces - r.n, updated_at = now()
     where branch_id = new.branch_id and kind = r.kind and pieces >= r.n;
    if found then
      v_taken := v_taken || jsonb_build_object(r.kind, r.n);
    elsif exists (select 1 from public.piece_stock where branch_id = new.branch_id and kind = r.kind) then
      raise exception 'TW_STOCK: no alcanzan las piezas de %', r.kind;
    end if;
  end loop;
  if v_taken <> '{}'::jsonb then new.stock_taken := v_taken; end if;
  return new;
end;
$$;
revoke all on function private.guard_new_order() from public, anon, authenticated;
create trigger orders_guard_new before insert on public.orders for each row execute function private.guard_new_order();

-- Cancelado antes de cocinarse: las piezas regresan. (Si ya se estaba preparando, ya se usaron.)
-- Si un pago tardío revive el pedido, se vuelven a descontar.
create or replace function private.restock_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status = 'received' then
    update public.piece_stock s set pieces = least(99999, s.pieces + e.value::integer), updated_at = now()
      from jsonb_each_text(new.stock_taken) e where s.branch_id = new.branch_id and s.kind = e.key;
  elsif old.status = 'cancelled' and new.status = 'received' then
    update public.piece_stock s set pieces = greatest(0, s.pieces - e.value::integer), updated_at = now()
      from jsonb_each_text(new.stock_taken) e where s.branch_id = new.branch_id and s.kind = e.key;
  end if;
  return null;
end;
$$;
revoke all on function private.restock_order() from public, anon, authenticated;
create trigger orders_restock after update of status on public.orders
  for each row when (new.stock_taken is not null and old.status is distinct from new.status) execute function private.restock_order();

-- ───────── Reservas: no se piden para un día cerrado.
create or replace function public.request_table(p_branch text, p_name text, p_phone text, p_party integer, p_when timestamp with time zone, p_note text)
returns text language plpgsql security definer set search_path to '' as $$
declare
  v_local timestamp;
  v_minutes integer;
begin
  if (select auth.uid()) is null then return 'denied'; end if;
  if not exists (select 1 from public.branches where id = p_branch and active) then return 'bad_branch'; end if;
  if p_party is null or p_party not between 1 and 20 then return 'invalid'; end if;
  if p_when is null or p_when < now() + interval '30 minutes' or p_when > now() + interval '14 days' then return 'bad_time'; end if;
  if private.branch_closed_at(p_branch, p_when) then return 'bad_time'; end if;
  v_local := p_when at time zone 'America/Mexico_City';
  v_minutes := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  if v_minutes < 15 * 60 or v_minutes > 21 * 60 + 30 or extract(dow from v_local) = 1 then return 'bad_time'; end if;
  if (select count(*) from public.table_requests where customer_id = (select auth.uid()) and status = 'pending') >= 3 then return 'too_many'; end if;
  insert into public.table_requests (branch_id, customer_id, name, phone, party_size, wanted_at, note)
  values (p_branch, (select auth.uid()), btrim(p_name), regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), p_party, p_when,
          nullif(btrim(left(coalesce(p_note, ''), 200)), ''));
  return 'ok';
exception when check_violation then
  return 'invalid';
end;
$$;
