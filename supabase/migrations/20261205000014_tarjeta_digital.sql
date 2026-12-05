-- Teddy's Wings · tarjeta digital del cliente (QR) y puntos por compras en la sucursal.
--   - Cada perfil tiene un código corto (ej. TW7K4M2Q) que se muestra como QR.
--   - El equipo (dueño o encargado) busca al cliente por su código, captura el monto del ticket y se suman los puntos.
--   - El número de ticket es obligatorio y no se puede repetir en la misma sucursal (evita sumar dos veces el mismo ticket).

-- ───────── 1) Código de socio
create function private.new_member_code() returns text
language plpgsql set search_path = '' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; -- sin 0/O/1/I/L para que no se confundan
  v_code text;
begin
  loop
    v_code := 'TW' || (
      select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
        from generate_series(1, 6));
    exit when not exists (select 1 from public.profiles where member_code = v_code);
  end loop;
  return v_code;
end;
$$;

alter table public.profiles add column member_code text;
update public.profiles set member_code = private.new_member_code() where member_code is null;
alter table public.profiles alter column member_code set not null;
create unique index profiles_member_code_key on public.profiles (member_code);

create function private.profiles_set_member_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_code is null then new.member_code := private.new_member_code(); end if;
  return new;
end;
$$;
create trigger profiles_member_code before insert on public.profiles
  for each row execute function private.profiles_set_member_code();
-- Nadie puede cambiar su código (el cliente solo puede actualizar name y phone).

-- ───────── 2) Movimientos de puntos "en sucursal"
alter table public.points_ledger drop constraint points_ledger_reason_check;
alter table public.points_ledger add constraint points_ledger_reason_check
  check (reason in ('purchase', 'redeem', 'welcome', 'adjust', 'visit'));
alter table public.points_ledger
  add column branch_id text references public.branches (id),
  add column ticket text check (ticket is null or char_length(ticket) between 1 and 30),
  add column amount integer,
  add column staff_id uuid references auth.users (id) on delete set null;
create index points_ledger_staff_idx on public.points_ledger (staff_id);
create index points_ledger_branch_idx on public.points_ledger (branch_id);
create unique index points_ledger_visit_ticket_key on public.points_ledger (branch_id, lower(ticket)) where reason = 'visit';

-- ───────── 3) Buscar al cliente por su código (solo dueño y encargado)
create function public.staff_find_member(p_branch text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
begin
  if not private.staff_can(p_branch, array['owner', 'manager']::public.staff_role[]) then
    return jsonb_build_object('status', 'denied');
  end if;
  select id, name into v_user, v_name from public.profiles where member_code = upper(trim(p_code));
  if v_user is null then return jsonb_build_object('status', 'not_found'); end if;
  return jsonb_build_object(
    'status', 'ok',
    'name', coalesce(split_part(trim(v_name), ' ', 1), ''),
    'balance', (select coalesce(sum(delta), 0) from public.points_ledger where user_id = v_user));
end;
$$;
revoke all on function public.staff_find_member(text, text) from public, anon;
grant execute on function public.staff_find_member(text, text) to authenticated;

-- ───────── 4) Sumar puntos por una compra en la sucursal
create function public.staff_add_visit_points(p_branch text, p_code text, p_amount integer, p_ticket text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
  v_ticket text := nullif(trim(p_ticket), '');
  v_per10 integer;
  v_points integer;
begin
  if not private.staff_can(p_branch, array['owner', 'manager']::public.staff_role[]) then
    return jsonb_build_object('status', 'denied');
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 20000 or v_ticket is null or char_length(v_ticket) > 30 then
    return jsonb_build_object('status', 'invalid');
  end if;
  select id, name into v_user, v_name from public.profiles where member_code = upper(trim(p_code));
  if v_user is null then return jsonb_build_object('status', 'not_found'); end if;
  if exists (select 1 from public.staff where user_id = v_user) and v_user = (select auth.uid()) then
    return jsonb_build_object('status', 'own_card'); -- el equipo no se suma puntos a sí mismo
  end if;

  select case when jsonb_typeof(value) = 'number' and (value #>> '{}')::numeric >= 1 then (value #>> '{}')::integer else 10 end
    into v_per10 from public.app_settings where key = 'points_per_10';
  v_per10 := coalesce(v_per10, 10);
  v_points := floor(p_amount * v_per10 / 10.0)::integer;
  if v_points < 1 then return jsonb_build_object('status', 'invalid'); end if;

  begin
    insert into public.points_ledger (user_id, delta, reason, note, branch_id, ticket, amount, staff_id)
    values (v_user, v_points, 'visit', 'Compra en sucursal · ticket ' || v_ticket, p_branch, v_ticket, p_amount, (select auth.uid()));
  exception when unique_violation then
    return jsonb_build_object('status', 'duplicate');
  end;

  return jsonb_build_object(
    'status', 'ok',
    'name', coalesce(split_part(trim(v_name), ' ', 1), ''),
    'points', v_points,
    'balance', (select coalesce(sum(delta), 0) from public.points_ledger where user_id = v_user));
end;
$$;
revoke all on function public.staff_add_visit_points(text, text, integer, text) from public, anon;
grant execute on function public.staff_add_visit_points(text, text, integer, text) to authenticated;
