-- Venta en mesa: el equipo (dueño o encargado) busca al cliente por su código/QR, aplica su cupón o una recompensa
-- y suma los puntos de lo que pagó. Todo lo calcula y valida el servidor; el equipo solo captura el total y el ticket.

create table public.branch_sales (
  id uuid primary key default gen_random_uuid(),
  branch_id text not null references public.branches (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket text not null check (char_length(ticket) between 1 and 30),
  subtotal integer not null check (subtotal between 1 and 20000),
  coupon_code text,
  discount integer not null default 0 check (discount >= 0),
  to_pay integer not null check (to_pay >= 0),
  reward_id text,
  reward_name text,
  reward_choice text,
  points_spent integer not null default 0 check (points_spent >= 0),
  points_earned integer not null default 0 check (points_earned >= 0),
  staff_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index branch_sales_ticket_key on public.branch_sales (branch_id, lower(ticket));
create index branch_sales_user_idx on public.branch_sales (user_id);
create index branch_sales_coupon_idx on public.branch_sales (coupon_code) where coupon_code is not null;
alter table public.branch_sales enable row level security;
revoke all on table public.branch_sales from anon, authenticated;
grant all on table public.branch_sales to service_role;
-- Sin políticas: solo las funciones de abajo escriben; nadie la lee directo desde la app.

-- Los cupones usados en mesa también cuentan para sus límites de uso (total y por cliente).
create or replace function public.coupon_lookup(p_user uuid, p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', c.code, 'description', c.description, 'type', c.type, 'value', c.value,
    'minSubtotal', c.min_subtotal, 'expiresAt', c.expires_at, 'active', c.active,
    'maxUses', c.max_uses, 'maxUsesPerUser', c.max_uses_per_user,
    'usedTotal', (
      select count(*) from public.orders o
      where o.coupon_code = c.code and o.status <> 'cancelled' and coalesce(o.payment_state, '') not in ('failed', 'expired')
    ) + (select count(*) from public.branch_sales s where s.coupon_code = c.code),
    'usedByUser', (
      select count(*) from public.orders o
      where o.coupon_code = c.code and o.customer_id = p_user and o.status <> 'cancelled'
        and coalesce(o.payment_state, '') not in ('failed', 'expired')
    ) + (select count(*) from public.branch_sales s where s.coupon_code = c.code and s.user_id = p_user)
  )
  from public.coupons c
  where c.code = upper(regexp_replace(left(coalesce(p_code, ''), 60), '\s', '', 'g'));
$$;

-- Recompensas que el cliente puede canjear en mesa (activas), con su saldo. Solo dueño y encargado.
create function public.staff_sale_options(p_branch text, p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
  v_balance integer;
begin
  if not private.staff_can(p_branch, array['owner', 'manager']::public.staff_role[]) then
    return jsonb_build_object('status', 'denied');
  end if;
  select id, name into v_user, v_name from public.profiles where member_code = upper(trim(p_code));
  if v_user is null then return jsonb_build_object('status', 'not_found'); end if;
  select coalesce(sum(delta), 0) into v_balance from public.points_ledger where user_id = v_user;
  return jsonb_build_object(
    'status', 'ok',
    'name', coalesce(split_part(trim(v_name), ' ', 1), ''),
    'balance', v_balance,
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'points', r.points, 'choiceLabel', r.choice_label, 'choices', r.choices)
                       order by r.sort, r.points)
      from public.rewards r where r.active
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.staff_sale_options(text, text) from public, anon;
grant execute on function public.staff_sale_options(text, text) to authenticated;

-- Calcula (p_commit = false) o registra (p_commit = true) una venta en mesa.
-- Estados: ok, denied, not_found, invalid, duplicate, own_card, coupon_not_found, coupon_expired, coupon_used_up,
--          coupon_user_limit, coupon_min, coupon_no_effect, reward_not_found, reward_choice, not_enough_points.
create function public.staff_sale(
  p_branch text, p_code text, p_subtotal integer, p_ticket text,
  p_coupon text, p_reward text, p_reward_choice text, p_commit boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
  v_ticket text := nullif(btrim(coalesce(p_ticket, '')), '');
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
  if p_commit and (v_ticket is null or char_length(v_ticket) > 30) then return jsonb_build_object('status', 'invalid'); end if;

  -- Bloquea al cliente mientras se registra, para que dos cobros a la vez no gasten dos veces sus puntos.
  select id, name into v_user, v_name from public.profiles where member_code = upper(trim(p_code)) for update;
  if v_user is null then return jsonb_build_object('status', 'not_found'); end if;
  if v_user = v_staff then return jsonb_build_object('status', 'own_card'); end if;

  -- Cupón
  v_coupon_code := nullif(upper(regexp_replace(left(coalesce(p_coupon, ''), 60), '\s', '', 'g')), '');
  if v_coupon_code is not null then
    select * into v_coupon from public.coupons where code = v_coupon_code;
    if not found or not v_coupon.active then return jsonb_build_object('status', 'coupon_not_found'); end if;
    if v_coupon.expires_at is not null and now() > v_coupon.expires_at then return jsonb_build_object('status', 'coupon_expired'); end if;
    if v_coupon.max_uses is not null then
      v_used := (select count(*) from public.orders o where o.coupon_code = v_coupon.code and o.status <> 'cancelled'
                   and coalesce(o.payment_state, '') not in ('failed', 'expired'))
              + (select count(*) from public.branch_sales s where s.coupon_code = v_coupon.code);
      if v_used >= v_coupon.max_uses then return jsonb_build_object('status', 'coupon_used_up'); end if;
    end if;
    if v_coupon.max_uses_per_user is not null then
      v_used := (select count(*) from public.orders o where o.coupon_code = v_coupon.code and o.customer_id = v_user
                   and o.status <> 'cancelled' and coalesce(o.payment_state, '') not in ('failed', 'expired'))
              + (select count(*) from public.branch_sales s where s.coupon_code = v_coupon.code and s.user_id = v_user);
      if v_used >= v_coupon.max_uses_per_user then return jsonb_build_object('status', 'coupon_user_limit'); end if;
    end if;
    if v_coupon.min_subtotal is not null and p_subtotal < v_coupon.min_subtotal then
      return jsonb_build_object('status', 'coupon_min', 'min', v_coupon.min_subtotal);
    end if;
    v_discount := least(greatest(case when v_coupon.type = 'percent' then floor(p_subtotal * v_coupon.value / 100.0)::integer else v_coupon.value end, 0), p_subtotal);
    if v_discount <= 0 then return jsonb_build_object('status', 'coupon_no_effect'); end if;
  end if;
  v_to_pay := p_subtotal - v_discount;

  -- Recompensa (se paga con puntos; el producto lo entrega el equipo)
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

  -- Puntos que gana por lo que pagó en dinero
  select case when jsonb_typeof(value) = 'number' and (value #>> '{}')::numeric >= 1 then (value #>> '{}')::integer else 10 end
    into v_per10 from public.app_settings where key = 'points_per_10';
  v_per10 := coalesce(v_per10, 10);
  v_earned := floor(v_to_pay * v_per10 / 10.0)::integer;

  if p_commit then
    begin
      insert into public.branch_sales (branch_id, user_id, ticket, subtotal, coupon_code, discount, to_pay,
                                       reward_id, reward_name, reward_choice, points_spent, points_earned, staff_id)
      values (p_branch, v_user, v_ticket, p_subtotal, v_coupon_code, v_discount, v_to_pay,
              v_reward.id, v_reward.name, v_choice, v_spent, v_earned, v_staff);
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
$$;
revoke all on function public.staff_sale(text, text, integer, text, text, text, text, boolean) from public, anon;
grant execute on function public.staff_sale(text, text, integer, text, text, text, text, boolean) to authenticated;
