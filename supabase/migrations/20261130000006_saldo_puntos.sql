-- Teddy's Wings · saldo de puntos calculado por el servidor (la app no suma listas largas).
create function public.my_points_balance() returns integer
language sql stable set search_path = '' as $$
  select coalesce(sum(delta), 0)::integer from public.points_ledger where user_id = (select auth.uid());
$$;
revoke all on function public.my_points_balance() from public, anon;
grant execute on function public.my_points_balance() to authenticated;
