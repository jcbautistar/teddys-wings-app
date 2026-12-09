-- Teddy's Wings · versión 1.1: propina opcional para el repartidor (el total ya la incluye) y pedidos programados.
alter table public.orders
  add column tip integer not null default 0 check (tip >= 0 and tip <= 500),
  add column scheduled_for timestamptz,
  add constraint orders_tip_solo_domicilio check (tip = 0 or mode = 'delivery');

create or replace function public.place_order_internal(
  p_user uuid, p_ref text, p_order jsonb, p_credit_points boolean, p_pending boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.orders;
  v_order public.orders;
  v_balance integer;
  v_held integer;
  v_reward jsonb := nullif(p_order -> 'reward', 'null'::jsonb);
  v_code text;
  v_state text;
begin
  -- Un pedido a la vez por cliente (evita canjear los mismos puntos dos veces).
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  perform public.expire_pending_orders(p_user);

  if p_ref is not null then
    select * into v_old from public.orders where customer_id = p_user and client_ref = p_ref;
    if found then
      select code into v_code from public.order_codes where order_id = v_old.id;
      return jsonb_build_object('status', 'ok', 'duplicate', true, 'order', to_jsonb(v_old), 'code', v_code);
    end if;
  end if;

  if v_reward is not null then
    select coalesce(sum(delta), 0) into v_balance from public.points_ledger where user_id = p_user;
    -- Los puntos de recompensas en pedidos que esperan pago ya están comprometidos (se descuentan al pagar).
    select coalesce(sum((reward ->> 'points')::integer), 0) into v_held
      from public.orders where customer_id = p_user and payment_state = 'pending' and reward is not null;
    if v_balance - v_held < (v_reward ->> 'points')::integer then
      return jsonb_build_object('status', 'insufficient_points');
    end if;
  end if;

  v_state := case
    when p_order ->> 'paymentMethod' = 'cash' then 'on_delivery'
    when p_pending then 'pending'
    else 'paid'
  end;

  insert into public.orders (
    branch_id, customer_id, mode, lines, subtotal, discount, coupon_code, delivery_fee, total, points_earned,
    contact_name, contact_phone, delivery, reward, payment_ref, payment_method, cash_change_for, client_ref,
    payment_state, paid_at, curbside, tip, scheduled_for
  ) values (
    p_order ->> 'branchId', p_user, (p_order ->> 'mode')::public.order_mode, p_order -> 'lines',
    (p_order ->> 'subtotal')::integer, (p_order ->> 'discount')::integer, p_order ->> 'couponCode',
    (p_order ->> 'deliveryFee')::integer, (p_order ->> 'total')::integer, (p_order ->> 'pointsEarned')::integer,
    p_order ->> 'contactName', p_order ->> 'contactPhone', nullif(p_order -> 'delivery', 'null'::jsonb), v_reward,
    p_order ->> 'paymentRef', p_order ->> 'paymentMethod', (p_order ->> 'cashChangeFor')::integer, p_ref,
    v_state, case when v_state = 'paid' then now() end,
    case when p_order ->> 'mode' = 'pickup' then nullif(p_order -> 'curbside', 'null'::jsonb) end,
    case when p_order ->> 'mode' = 'delivery' then coalesce((p_order ->> 'tip')::integer, 0) else 0 end,
    nullif(p_order ->> 'scheduledFor', '')::timestamptz
  ) returning * into v_order;

  if not p_pending then
    if v_reward is not null then
      insert into public.points_ledger (user_id, delta, reason, order_id, note)
      values (p_user, -(v_reward ->> 'points')::integer, 'redeem', v_order.id, 'Canje: ' || (v_reward ->> 'name'));
    end if;
    if p_credit_points and v_order.points_earned > 0 then
      insert into public.points_ledger (user_id, delta, reason, order_id, note)
      values (p_user, v_order.points_earned, 'purchase', v_order.id, null);
    end if;
  end if;

  select code into v_code from public.order_codes where order_id = v_order.id;
  return jsonb_build_object('status', 'ok', 'order', to_jsonb(v_order), 'code', v_code);
end;
$$;
