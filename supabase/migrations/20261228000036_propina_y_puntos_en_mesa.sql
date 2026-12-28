-- 1) El repartidor ya no cancela pedidos (ni con código): eso es de sucursal y del dueño.
do $do$
declare v text := pg_get_functiondef('public.cancel_order(uuid,text,text)'::regprocedure);
begin
  if position($q$'kitchen', 'driver'$q$ in v) > 0 then
    execute replace(v, $q$'kitchen', 'driver'$q$, $q$'kitchen'$q$);
  end if;
end $do$;

-- 2) Propina después de pedir, hasta que se entrega.
alter table public.orders drop constraint if exists orders_tip_check;
do $do$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%tip <= 500%' loop
    execute format('alter table public.orders drop constraint %I', c);
  end loop;
end $do$;
alter table public.orders add constraint orders_tip_range check (tip >= 0 and tip <= 5000);

create table if not exists public.order_tips (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  amount integer not null check (amount between 1 and 500),
  method text not null check (method in ('cash', 'card')),
  state text not null default 'pending' check (state in ('pending', 'paid', 'failed', 'expired')),
  mp_order_id text,
  checkout_url text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists order_tips_order_idx on public.order_tips (order_id);
alter table public.order_tips enable row level security; -- sin políticas: solo la usan las funciones del servidor
revoke all on public.order_tips from anon, authenticated;
grant select, insert, update on public.order_tips to service_role;

-- Suma la propina al pedido y le avisa al repartidor (con efectivo cambia lo que cobra).
create or replace function private.credit_tip(p_order uuid, p_amount integer)
returns void language plpgsql security definer set search_path to '' as $$
declare v public.orders;
begin
  update public.orders
     set tip = tip + p_amount, total = total + p_amount,
         cash_change_for = case when cash_change_for < total + p_amount then null else cash_change_for end
   where id = p_order returning * into v;
  if v.driver_id is not null and v.status not in ('delivered', 'cancelled') then
    perform private.push_to_staff(v.branch_id, array['driver']::public.staff_role[], '¡Te dejaron propina! 🙌',
      'Pedido ' || v.number || ': $' || p_amount || '.' || case when v.payment_method = 'cash' then ' Ahora cobras $' || v.total || ' en efectivo.' else '' end,
      v.id, 'driver', v.driver_id);
  end if;
end $$;
revoke all on function private.credit_tip(uuid, integer) from public, anon, authenticated;

create or replace function public.add_cash_tip(p_order uuid, p_amount integer)
returns text language plpgsql security definer set search_path to '' as $$
declare v public.orders;
begin
  select * into v from public.orders where id = p_order and customer_id = (select auth.uid()) for update;
  if not found then return 'not_found'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 500 or v.tip + p_amount > 2000 then return 'invalid'; end if;
  if v.mode <> 'delivery' or v.payment_method <> 'cash' then return 'invalid'; end if;
  if v.status in ('delivered', 'cancelled') or v.cash_received_at is not null then return 'closed'; end if;
  insert into public.order_tips (order_id, amount, method, state, paid_at) values (p_order, p_amount, 'cash', 'paid', now());
  perform private.credit_tip(p_order, p_amount);
  return 'ok';
end $$;
revoke all on function public.add_cash_tip(uuid, integer) from public, anon;
grant execute on function public.add_cash_tip(uuid, integer) to authenticated;

-- Resultado de Mercado Pago para una propina con tarjeta. Se puede repetir sin sumar dos veces.
create or replace function public.apply_tip_result(p_tip uuid, p_result text, p_mp_order text, p_paid numeric)
returns text language plpgsql security definer set search_path to '' as $$
declare v public.order_tips;
begin
  select * into v from public.order_tips where id = p_tip and method = 'card' for update;
  if not found then return 'not_found'; end if;
  if v.state = 'paid' then return 'already'; end if;
  if p_result = 'paid' then
    if p_paid is null or p_paid < v.amount then return 'amount_mismatch'; end if;
    update public.order_tips set state = 'paid', paid_at = now(), mp_order_id = coalesce(p_mp_order, mp_order_id) where id = p_tip;
    perform private.credit_tip(v.order_id, v.amount);
    return 'ok';
  elsif p_result in ('failed', 'expired') then
    update public.order_tips set state = p_result where id = p_tip and state = 'pending';
    return 'ok';
  end if;
  return 'invalid';
end $$;
revoke all on function public.apply_tip_result(uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function public.apply_tip_result(uuid, text, text, numeric) to service_role;

-- 3) Puntos en mesa: reglas para que nadie del equipo se los quede.
alter table public.branch_sales add column if not exists scanned boolean;
alter table public.branch_sales add column if not exists voided_at timestamptz;
alter table public.branch_sales add column if not exists voided_by uuid references auth.users (id) on delete set null;
create index if not exists branch_sales_recent_idx on public.branch_sales (branch_id, created_at desc);
create index if not exists branch_sales_voided_by_idx on public.branch_sales (voided_by);
drop index if exists public.branch_sales_ticket_key;
create unique index branch_sales_ticket_key on public.branch_sales (branch_id, lower(ticket)) where voided_at is null;

-- El número de Loyverse es caja-consecutivo (1-1024). Sin ceros de más ni signos, para que el mismo ticket no entre dos veces.
create or replace function private.clean_ticket(p text)
returns text language sql immutable set search_path to '' as $$
  select case when t ~ '^[0-9]{1,3}-[0-9]{1,9}$' then ltrim(split_part(t, '-', 1), '0') || '-' || ltrim(split_part(t, '-', 2), '0') end
  from (select regexp_replace(translate(coalesce(p, ''), '–—', '--'), '[\s#]', '', 'g') as t) x
$$;

create or replace function private.is_team_card(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.staff s where s.active and s.user_id = p_user)
      or exists (select 1 from public.staff s join public.profiles sp on sp.id = s.user_id
                 join public.profiles p on p.id = p_user where s.active and coalesce(sp.phone, '') <> '' and sp.phone = p.phone)
$$;
revoke all on function private.is_team_card(uuid) from public, anon, authenticated;

-- La forma vieja de sumar puntos (la app ya no la usa) se saltaría estas reglas.
revoke all on function public.staff_add_visit_points(text, text, integer, text) from public, anon, authenticated;

drop function if exists public.staff_sale(text, text, integer, text, text, text, text, boolean);
create or replace function public.staff_sale(p_branch text, p_code text, p_subtotal integer, p_ticket text, p_coupon text, p_reward text,
                                  p_reward_choice text, p_commit boolean, p_scanned boolean default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_user uuid;
  v_name text;
  v_ticket text := private.clean_ticket(p_ticket);
  v_staff uuid := (select auth.uid());
  v_coupon public.coupons;
  v_coupon_code text;
  v_discount integer := 0;
  v_reward public.rewards;
  v_choice text := nullif(btrim(coalesce(p_reward_choice, '')), '');
  v_balance integer;
  v_to_pay integer;
  v_per10 integer;
  v_earned integer := 0;
  v_spent integer := 0;
  v_used integer;
begin
  if not private.staff_can(p_branch, array['owner', 'manager']::public.staff_role[]) then
    return jsonb_build_object('status', 'denied');
  end if;
  if p_subtotal is null or p_subtotal < 1 or p_subtotal > 20000 then return jsonb_build_object('status', 'invalid'); end if;
  if v_ticket is null and (p_commit or nullif(btrim(coalesce(p_ticket, '')), '') is not null) then return jsonb_build_object('status', 'bad_ticket'); end if;

  select id, name into v_user, v_name from public.profiles where member_code = upper(trim(p_code)) for update;
  if v_user is null then return jsonb_build_object('status', 'not_found'); end if;
  if v_user = v_staff then return jsonb_build_object('status', 'own_card'); end if;
  if private.is_team_card(v_user) then return jsonb_build_object('status', 'team_card'); end if;
  if v_ticket is not null and exists (select 1 from public.branch_sales where branch_id = p_branch and lower(ticket) = v_ticket and voided_at is null) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  -- Un encargado: 2 compras por tarjeta al día y hasta $3,000 por ticket. Más que eso lo registra el dueño.
  if not private.is_owner() then
    if p_subtotal > 3000 then return jsonb_build_object('status', 'owner_amount'); end if;
    if (select count(*) from public.branch_sales where user_id = v_user and voided_at is null
          and created_at >= date_trunc('day', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City') >= 2 then
      return jsonb_build_object('status', 'daily_limit');
    end if;
  end if;

  v_coupon_code := nullif(upper(regexp_replace(left(coalesce(p_coupon, ''), 60), '\s', '', 'g')), '');
  if v_coupon_code is not null then
    select * into v_coupon from public.coupons where code = v_coupon_code;
    if not found or not v_coupon.active then return jsonb_build_object('status', 'coupon_not_found'); end if;
    if v_coupon.expires_at is not null and now() > v_coupon.expires_at then return jsonb_build_object('status', 'coupon_expired'); end if;
    if v_coupon.max_uses is not null then
      v_used := (select count(*) from public.orders o where o.coupon_code = v_coupon.code and o.status <> 'cancelled'
                   and coalesce(o.payment_state, '') not in ('failed', 'expired'))
              + (select count(*) from public.branch_sales s where s.coupon_code = v_coupon.code and s.voided_at is null);
      if v_used >= v_coupon.max_uses then return jsonb_build_object('status', 'coupon_used_up'); end if;
    end if;
    if v_coupon.max_uses_per_user is not null then
      v_used := (select count(*) from public.orders o where o.coupon_code = v_coupon.code and o.customer_id = v_user
                   and o.status <> 'cancelled' and coalesce(o.payment_state, '') not in ('failed', 'expired'))
              + (select count(*) from public.branch_sales s where s.coupon_code = v_coupon.code and s.user_id = v_user and s.voided_at is null);
      if v_used >= v_coupon.max_uses_per_user then return jsonb_build_object('status', 'coupon_user_limit'); end if;
    end if;
    if v_coupon.min_subtotal is not null and p_subtotal < v_coupon.min_subtotal then
      return jsonb_build_object('status', 'coupon_min', 'min', v_coupon.min_subtotal);
    end if;
    v_discount := least(greatest(case when v_coupon.type = 'percent' then floor(p_subtotal * v_coupon.value / 100.0)::integer else v_coupon.value end, 0), p_subtotal);
    if v_discount <= 0 then return jsonb_build_object('status', 'coupon_no_effect'); end if;
  end if;
  v_to_pay := p_subtotal - v_discount;

  select coalesce(sum(delta), 0) into v_balance from public.points_ledger where user_id = v_user;
  if nullif(p_reward, '') is not null then
    select * into v_reward from public.rewards where id = p_reward and active;
    if not found then return jsonb_build_object('status', 'reward_not_found'); end if;
    if v_reward.choices is not null and jsonb_array_length(v_reward.choices) > 0
       and (v_choice is null or not (v_reward.choices ? v_choice)) then
      return jsonb_build_object('status', 'reward_choice');
    end if;
    if v_balance < v_reward.points then return jsonb_build_object('status', 'not_enough_points', 'balance', v_balance, 'needed', v_reward.points); end if;
    v_spent := v_reward.points;
  end if;

  select case when jsonb_typeof(value) = 'number' and (value #>> '{}')::numeric >= 1 then (value #>> '{}')::integer else 10 end
    into v_per10 from public.app_settings where key = 'points_per_10';
  v_per10 := coalesce(v_per10, 10);
  v_earned := floor(v_to_pay * v_per10 / 10.0)::integer;

  if p_commit then
    begin
      insert into public.branch_sales (branch_id, user_id, ticket, subtotal, coupon_code, discount, to_pay,
                                       reward_id, reward_name, reward_choice, points_spent, points_earned, staff_id, scanned)
      values (p_branch, v_user, v_ticket, p_subtotal, v_coupon_code, v_discount, v_to_pay,
              v_reward.id, v_reward.name, v_choice, v_spent, v_earned, v_staff, p_scanned);
      if v_spent > 0 then
        insert into public.points_ledger (user_id, delta, reason, note, branch_id, ticket, staff_id)
        values (v_user, -v_spent, 'redeem', 'Canje en sucursal: ' || v_reward.name || ' · ticket ' || v_ticket, p_branch, null, v_staff);
      end if;
      if v_earned > 0 then
        insert into public.points_ledger (user_id, delta, reason, note, branch_id, ticket, amount, staff_id)
        values (v_user, v_earned, 'visit', 'Compra en sucursal · ticket ' || v_ticket, p_branch, v_ticket, v_to_pay, v_staff);
      end if;
    exception when unique_violation then
      return jsonb_build_object('status', 'duplicate');
    end;
    select coalesce(sum(delta), 0) into v_balance from public.points_ledger where user_id = v_user;
    if v_earned > 0 then
      perform private.push_to_user(v_user, '¡Ganaste ' || v_earned || ' puntos! ⭐', 'Por tu compra de $' || v_to_pay || ' en la sucursal. Ya tienes ' || v_balance || '.', null);
    end if;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'committed', p_commit,
    'name', coalesce(split_part(trim(v_name), ' ', 1), ''),
    'subtotal', p_subtotal,
    'discount', v_discount,
    'couponDescription', v_coupon.description,
    'toPay', v_to_pay,
    'rewardName', v_reward.name,
    'pointsSpent', v_spent,
    'pointsEarned', v_earned,
    'balance', v_balance - case when p_commit then 0 else v_spent end + case when p_commit then 0 else v_earned end
  );
end;
$function$;
revoke all on function public.staff_sale(text, text, integer, text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.staff_sale(text, text, integer, text, text, text, text, boolean, boolean) to authenticated;

do $do$
declare v text := pg_get_functiondef('public.coupon_lookup(uuid,text)'::regprocedure);
begin
  if position('voided_at' in v) = 0 then
    v := replace(v, 'where s.coupon_code = c.code', 'where s.voided_at is null and s.coupon_code = c.code');
    execute v;
  end if;
end $do$;

-- Dueño: lo registrado en mesa los últimos 30 días, quién lo hizo y qué se ve raro.
create or replace function public.owner_table_sales(p_branch text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.is_owner() then return null; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.at desc) from (
      select s.id, s.created_at as at, s.ticket, s.subtotal, s.to_pay as "toPay", s.points_earned as "pointsEarned", s.points_spent as "pointsSpent",
             s.reward_name as "rewardName", s.scanned, s.voided_at is not null as voided, s.user_id as "customerId",
             coalesce(p.name, 'Cliente') as customer, coalesce(sp.name, 'Equipo') as staff, s.staff_id as "staffId"
        from public.branch_sales s
        left join public.profiles p on p.id = s.user_id
        left join public.profiles sp on sp.id = s.staff_id
       where s.branch_id = p_branch and s.created_at > now() - interval '30 days'
       order by s.created_at desc limit 300
    ) x), '[]'::jsonb);
end $$;
revoke all on function public.owner_table_sales(text) from public, anon;
grant execute on function public.owner_table_sales(text) to authenticated;

-- Dueño: anular un registro. Quita los puntos ganados, regresa los canjeados y deja libre el ticket para registrarlo bien.
create or replace function public.owner_void_table_sale(p_sale uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare v public.branch_sales;
begin
  if not private.is_owner() then return 'denied'; end if;
  select * into v from public.branch_sales where id = p_sale for update;
  if not found then return 'not_found'; end if;
  if v.voided_at is not null then return 'already'; end if;
  update public.branch_sales set voided_at = now(), voided_by = (select auth.uid()) where id = p_sale;
  update public.points_ledger set ticket = null where branch_id = v.branch_id and reason = 'visit' and lower(ticket) = lower(v.ticket);
  if v.points_spent <> v.points_earned then
    insert into public.points_ledger (user_id, delta, reason, note, branch_id, staff_id)
    values (v.user_id, v.points_spent - v.points_earned, 'adjust', 'Se anuló la compra en sucursal · ticket ' || v.ticket, v.branch_id, (select auth.uid()));
  end if;
  return 'ok';
end $$;
revoke all on function public.owner_void_table_sale(uuid) from public, anon;
grant execute on function public.owner_void_table_sale(uuid) to authenticated;
