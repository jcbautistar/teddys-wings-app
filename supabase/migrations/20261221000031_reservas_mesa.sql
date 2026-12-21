-- Reserva de mesa sencilla: el cliente pide comer en la sucursal (día, hora, personas) y el equipo confirma o dice que no hay lugar.

create table public.table_requests (
  id uuid primary key default gen_random_uuid(),
  branch_id text not null references public.branches (id),
  customer_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 60),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  party_size integer not null check (party_size between 1 and 20),
  wanted_at timestamptz not null,
  note text check (note is null or length(note) <= 200),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined', 'cancelled')),
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index table_requests_branch_idx on public.table_requests (branch_id, status, wanted_at);
create index table_requests_customer_idx on public.table_requests (customer_id, created_at desc);
alter table public.table_requests enable row level security;

create policy "reservas: el cliente ve las suyas" on public.table_requests for select to authenticated
  using ((select auth.uid()) = customer_id);
create policy "reservas: el equipo ve las de su sucursal" on public.table_requests for select to authenticated
  using (private.staff_can(branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]));
grant select on public.table_requests to authenticated;
grant all on public.table_requests to service_role;

create or replace function public.request_table(
  p_branch text, p_name text, p_phone text, p_party integer, p_when timestamptz, p_note text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_local timestamp;
  v_minutes integer;
begin
  if (select auth.uid()) is null then return 'denied'; end if;
  if not exists (select 1 from public.branches where id = p_branch and active) then return 'bad_branch'; end if;
  if p_party is null or p_party not between 1 and 20 then return 'invalid'; end if;
  if p_when is null or p_when < now() + interval '30 minutes' or p_when > now() + interval '14 days' then return 'bad_time'; end if;
  v_local := p_when at time zone 'America/Mexico_City';
  v_minutes := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  -- Horario de pedidos en la app: 3:00 pm a 10:00 pm, cerrado los lunes.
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
revoke all on function public.request_table(text, text, text, integer, timestamptz, text) from public, anon;
grant execute on function public.request_table(text, text, text, integer, timestamptz, text) to authenticated;

create or replace function public.answer_table_request(p_id uuid, p_status text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.table_requests;
begin
  select * into v from public.table_requests where id = p_id for update;
  if not found or not private.staff_can(v.branch_id, array['owner', 'manager', 'kitchen']::public.staff_role[]) then return 'denied'; end if;
  if p_status not in ('confirmed', 'declined') then return 'invalid'; end if;
  update public.table_requests set status = p_status, answered_at = now() where id = p_id;
  return 'ok';
end;
$$;
revoke all on function public.answer_table_request(uuid, text) from public, anon;
grant execute on function public.answer_table_request(uuid, text) to authenticated;

create or replace function public.cancel_table_request(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.table_requests set status = 'cancelled', answered_at = now()
  where id = p_id and customer_id = (select auth.uid()) and status in ('pending', 'confirmed');
  return case when found then 'ok' else 'denied' end;
end;
$$;
revoke all on function public.cancel_table_request(uuid) from public, anon;
grant execute on function public.cancel_table_request(uuid) to authenticated;

alter publication supabase_realtime add table public.table_requests;
