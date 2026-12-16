-- Permite agregar más dueños desde la app. Solo el dueño principal (la cuenta de dueño más antigua) puede agregar o quitar dueños;
-- el dueño principal no se puede quitar desde la app.
create or replace function private.is_main_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.role = 'owner' and s.active
      and s.user_id = (select s2.user_id from public.staff s2 where s2.role = 'owner' and s2.active order by s2.created_at, s2.user_id limit 1)
  );
$$;
revoke all on function private.is_main_owner() from public, anon, authenticated;

create or replace function public.owner_add_staff(p_email text, p_role text, p_branch text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user uuid;
  v_target_owner boolean;
begin
  if not private.is_owner() then return 'denied'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 120 then return 'bad_email'; end if;
  if p_role not in ('owner', 'manager', 'kitchen', 'driver') then return 'bad_role'; end if;
  if p_role = 'owner' and not private.is_main_owner() then return 'main_owner_only'; end if;
  if not exists (select 1 from public.branches where id = p_branch) then return 'bad_branch'; end if;

  select u.id into v_user from auth.users u where lower(u.email) = v_email and u.email_confirmed_at is not null limit 1;
  if v_user is not null then
    select exists (select 1 from public.staff where user_id = v_user and role = 'owner') into v_target_owner;
    if v_target_owner then return 'is_owner'; end if;
    insert into public.staff (user_id, role, branch_id, active)
    values (v_user, p_role::public.staff_role, case when p_role = 'owner' then null else p_branch end, true)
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

create or replace function public.owner_remove_staff(p_user uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then return 'denied'; end if;
  if exists (select 1 from public.staff where user_id = p_user and role = 'owner') then
    if p_user = (select s2.user_id from public.staff s2 where s2.role = 'owner' and s2.active order by s2.created_at, s2.user_id limit 1) then
      return 'is_main_owner';
    end if;
    if not private.is_main_owner() then return 'main_owner_only'; end if;
  end if;
  delete from public.staff where user_id = p_user;
  return 'ok';
end;
$$;

create or replace function public.owner_cancel_invite(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_role public.staff_role;
begin
  if not private.is_owner() then return 'denied'; end if;
  select role into v_role from public.staff_invites where email = lower(btrim(coalesce(p_email, '')));
  if v_role = 'owner' and not private.is_main_owner() then return 'main_owner_only'; end if;
  delete from public.staff_invites where email = lower(btrim(coalesce(p_email, '')));
  return 'ok';
end;
$$;

create or replace function private.apply_staff_invite()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.staff_invites;
begin
  if new.email is null or new.email_confirmed_at is null then return new; end if;
  select * into v from public.staff_invites where email = lower(new.email);
  if found then
    insert into public.staff (user_id, role, branch_id, active)
    values (new.id, v.role, case when v.role = 'owner' then null else v.branch_id end, true)
    on conflict (user_id) do nothing;
    delete from public.staff_invites where email = v.email;
  end if;
  return new;
end;
$$;

-- Las invitaciones también pueden ser de dueño.
alter table public.staff_invites drop constraint staff_invites_role_check;
alter table public.staff_invites add constraint staff_invites_role_check check (role in ('owner'::public.staff_role, 'manager'::public.staff_role, 'kitchen'::public.staff_role, 'driver'::public.staff_role));
