-- Teddy's Wings · versión 1.1: notificaciones push en cada cambio de estatus del pedido (Expo Push API).
create extension if not exists pg_net with schema extensions;

create table public.push_tokens (
  token text primary key check (length(token) between 10 and 200),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on table public.push_tokens from anon, authenticated;
grant all on table public.push_tokens to service_role;
-- Sin políticas: solo se escribe con las funciones de abajo.

create function public.register_push_token(p_token text, p_platform text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return 'denied'; end if;
  if p_platform not in ('ios', 'android') or p_token is null or p_token !~ '^(Expo|Exponent)PushToken\[.+\]$' then
    return 'invalid';
  end if;
  insert into public.push_tokens (token, user_id, platform) values (p_token, (select auth.uid()), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  -- Máximo 5 teléfonos por cuenta: se quedan los más recientes.
  delete from public.push_tokens
   where user_id = (select auth.uid())
     and token not in (select token from public.push_tokens where user_id = (select auth.uid()) order by updated_at desc limit 5);
  return 'ok';
end;
$$;
revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

create function public.unregister_push_token(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;
revoke all on function public.unregister_push_token(text) from public, anon;
grant execute on function public.unregister_push_token(text) to authenticated;

-- Manda un aviso a todos los teléfonos de un cliente. Si falla, nunca debe romper el pedido.
create function private.push_to_user(p_user uuid, p_title text, p_body text, p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(jsonb_build_object(
    'to', t.token, 'title', p_title, 'body', p_body, 'sound', 'default', 'channelId', 'pedidos', 'priority', 'high',
    'data', jsonb_build_object('orderId', p_order)
  )) into v_messages from public.push_tokens t where t.user_id = p_user;
  if v_messages is null then return; end if;
  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb,
    body := v_messages
  );
exception when others then
  null;
end;
$$;
revoke all on function private.push_to_user(uuid, text, text, uuid) from public, anon, authenticated;

create function private.notify_order_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_title text;
  v_body text;
begin
  if tg_op = 'INSERT' then
    if new.payment_state in ('paid', 'on_delivery') then
      v_title := '¡Recibimos tu pedido ' || new.number || '! 🧡';
      v_body := 'Ya lo tiene la cocina. Te avisamos en cada paso.';
    end if;
  elsif new.payment_state is distinct from old.payment_state and new.payment_state = 'paid' and new.status = 'received' then
    v_title := '¡Recibimos tu pedido ' || new.number || '! 🧡';
    v_body := 'Tu pago se confirmó y ya lo tiene la cocina.';
  elsif new.status is distinct from old.status then
    case new.status
      when 'preparing' then v_title := 'Estamos preparando tu pedido 🍗'; v_body := 'Pedido ' || new.number || ' en cocina.';
      when 'ready' then v_title := 'Tu pedido está listo 🛍️'; v_body := 'Pasa por él a la sucursal con tu código.';
      when 'on_the_way' then v_title := 'Tu pedido va en camino 🏍️'; v_body := 'Ten a la mano tu código de entrega.';
      when 'delivered' then v_title := '¡Buen provecho! 🧡'; v_body := '¿Nos cuentas cómo estuvo? Califica tu pedido en la app.';
      when 'cancelled' then v_title := 'Tu pedido fue cancelado'; v_body := 'Pedido ' || new.number || '. Abre la app para ver los detalles.';
      else null;
    end case;
  end if;
  if v_title is not null then
    perform private.push_to_user(new.customer_id, v_title, v_body, new.id);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_order_status() from public, anon, authenticated;
create trigger orders_notify_status
  after insert or update of status, payment_state on public.orders
  for each row execute function private.notify_order_status();

-- Aviso de producto agotado.
create function private.notify_order_issue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_customer uuid;
begin
  select customer_id into v_customer from public.orders where id = new.order_id;
  if v_customer is not null then
    perform private.push_to_user(v_customer, 'Se nos agotó algo de tu pedido ⚠️', 'Abre la app y elige qué prefieres hacer.', new.order_id);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_order_issue() from public, anon, authenticated;
create trigger order_issues_notify
  after insert on public.order_issues
  for each row execute function private.notify_order_issue();
