-- Equipo por correo: el dueño agrega/quita personas desde Modo equipo → Dueño → Equipo.
-- Nunca se puede crear otro dueño desde aquí (el dueño solo se cambia desde la base de datos).
-- Si la persona aún no tiene cuenta, queda una invitación que se activa sola cuando confirme su correo.

create table public.staff_invites (
  email text primary key check (email = lower(email) and length(email) between 5 and 120),
  role public.staff_role not null check (role in ('manager', 'kitchen', 'driver')),
  branch_id text not null references public.branches (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.staff_invites enable row level security;
revoke all on table public.staff_invites from anon, authenticated;
grant all on table public.staff_invites to service_role;
-- Sin políticas: solo las funciones de abajo (que revisan que sea el dueño) la leen o la cambian.

-- Lista del equipo + invitaciones pendientes (solo el dueño).
create function public.owner_list_staff() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_owner() then return jsonb_build_object('status', 'denied'); end if;
  return jsonb_build_object(
    'status', 'ok',
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', s.user_id, 'email', u.email, 'name', p.name, 'role', s.role, 'branchId', s.branch_id, 'active', s.active
      ) order by s.role, u.email)
      from public.staff s
      join auth.users u on u.id = s.user_id
      left join public.profiles p on p.id = s.user_id
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('email', i.email, 'role', i.role, 'branchId', i.branch_id) order by i.created_at)
      from public.staff_invites i
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.owner_list_staff() from public, anon;
grant execute on function public.owner_list_staff() to authenticated;

-- Agrega a alguien al equipo. Estados: ok (ya es equipo), invited (se activará al confirmar su correo),
-- denied, bad_email, bad_role, bad_branch, is_owner (no se toca al dueño).
create function public.owner_add_staff(p_email text, p_role text, p_branch text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user uuid;
begin
  if not private.is_owner() then return 'denied'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 120 then return 'bad_email'; end if;
  if p_role not in ('manager', 'kitchen', 'driver') then return 'bad_role'; end if;
  if not exists (select 1 from public.branches where id = p_branch) then return 'bad_branch'; end if;

  select u.id into v_user from auth.users u where lower(u.email) = v_email and u.email_confirmed_at is not null limit 1;
  if v_user is not null then
    if exists (select 1 from public.staff where user_id = v_user and role = 'owner') then return 'is_owner'; end if;
    insert into public.staff (user_id, role, branch_id, active)
    values (v_user, p_role::public.staff_role, p_branch, true)
    on conflict (user_id) do update set role = excluded.role, branch_id = excluded.branch_id, active = true;
    delete from public.staff_invites where email = v_email;
    return 'ok';
  end if;

  insert into public.staff_invites (email, role, branch_id)
  values (v_email, p_role::public.staff_role, p_branch)
  on conflict (email) do update set role = excluded.role, branch_id = excluded.branch_id;
  return 'invited';
end;
$$;
revoke all on function public.owner_add_staff(text, text, text) from public, anon;
grant execute on function public.owner_add_staff(text, text, text) to authenticated;

-- Quita a alguien del equipo (su cuenta de cliente sigue igual). Nunca al dueño.
create function public.owner_remove_staff(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  if exists (select 1 from public.staff where user_id = p_user and role = 'owner') then return 'is_owner'; end if;
  delete from public.staff where user_id = p_user;
  return 'ok';
end;
$$;
revoke all on function public.owner_remove_staff(uuid) from public, anon;
grant execute on function public.owner_remove_staff(uuid) to authenticated;

create function public.owner_cancel_invite(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  delete from public.staff_invites where email = lower(btrim(coalesce(p_email, '')));
  return 'ok';
end;
$$;
revoke all on function public.owner_cancel_invite(text) from public, anon;
grant execute on function public.owner_cancel_invite(text) to authenticated;

-- Cuando alguien CONFIRMA su correo (no antes: así nadie se hace pasar por otro), se activa su invitación.
create function private.apply_staff_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v public.staff_invites;
begin
  if new.email is null or new.email_confirmed_at is null then return new; end if;
  select * into v from public.staff_invites where email = lower(new.email);
  if found then
    insert into public.staff (user_id, role, branch_id, active)
    values (new.id, v.role, v.branch_id, true)
    on conflict (user_id) do nothing;
    delete from public.staff_invites where email = v.email;
  end if;
  return new;
end;
$$;
revoke all on function private.apply_staff_invite() from public, anon, authenticated;
create trigger on_auth_user_confirmed_staff_invite
  after insert or update of email_confirmed_at on auth.users
  for each row execute function private.apply_staff_invite();
