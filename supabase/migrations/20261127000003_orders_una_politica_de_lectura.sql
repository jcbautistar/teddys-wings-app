-- Una sola política de lectura en pedidos (cliente: los suyos; equipo: los de su sucursal).
drop policy "orders: el cliente ve los suyos" on public.orders;
drop policy "orders: el equipo ve los de su sucursal" on public.orders;
create policy "orders: el cliente ve los suyos y el equipo los de su sucursal" on public.orders
  for select to authenticated
  using (
    (select auth.uid()) = customer_id
    or private.staff_can(branch_id, array['owner', 'manager', 'kitchen', 'driver']::public.staff_role[])
  );
