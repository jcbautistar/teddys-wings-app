-- Las reservas de mesa se quitaron de la app (1.4.0). En la 1.3.0 el botón sigue ahí: el servidor ya no recibe solicitudes.
create or replace function public.request_table(p_branch text, p_name text, p_phone text, p_party integer, p_when timestamp with time zone, p_note text)
returns text language sql security definer set search_path to '' as $$ select 'bad_branch'::text $$;
revoke all on function public.request_table(text, text, text, integer, timestamptz, text) from public, anon;
grant execute on function public.request_table(text, text, text, integer, timestamptz, text) to authenticated;
