import type { Order } from './orders';
import type { StaffRole } from './auth';

/** Quién escucha el aviso de pedido nuevo: dueño, encargado y cocina (el repartidor no). */
export const staffHearsNewOrders = (role: StaffRole): boolean => role === 'owner' || role === 'manager' || role === 'kitchen';

/**
 * Pedidos que acaban de llegar: los que no estaban en `seen`. Suena solo si alguno entra como "recibido"
 * (uno que ya viene en preparación no es un pedido nuevo). Regresa los ids nuevos para marcarlos como vistos.
 */
export function newOrderAlert(
  seen: ReadonlySet<string>,
  orders: Pick<Order, 'id' | 'status'>[],
): { freshIds: string[]; ring: boolean } {
  const fresh = orders.filter((o) => !seen.has(o.id));
  return { freshIds: fresh.map((o) => o.id), ring: fresh.some((o) => o.status === 'received') };
}
