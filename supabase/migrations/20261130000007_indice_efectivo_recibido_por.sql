-- Índice para la llave foránea orders.cash_received_by (lo sugirió el asesor de rendimiento de Supabase).
create index if not exists orders_cash_received_by_idx on public.orders (cash_received_by) where cash_received_by is not null;
