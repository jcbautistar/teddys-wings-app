/**
 * Progreso del pedido para la barrita que ve el cliente en toda la app (estilo minimalista): un texto corto y una
 * línea de pasos. Lógica pura; la pantalla solo la dibuja.
 */
import { awaitingPayment, isActive, ORDER_FLOW, paymentFailed, statusLabel, type Order } from './orders';

export type OrderProgress = {
  /** Cuántos pasos tiene el pedido (recibido → preparando → listo/en camino → entregado). */
  steps: number;
  /** Cuántos pasos van completos o en curso (0 = todavía esperando el pago). */
  filled: number;
  /** Lo que se lee: "Preparando tu pedido", "En camino"… */
  label: string;
  waitingPayment: boolean;
};

export function orderProgress(o: Pick<Order, 'status' | 'mode' | 'paymentState'>): OrderProgress {
  const flow = ORDER_FLOW[o.mode];
  if (awaitingPayment(o)) return { steps: flow.length, filled: 0, label: 'Esperando tu pago', waitingPayment: true };
  const i = flow.indexOf(o.status);
  return { steps: flow.length, filled: i < 0 ? 0 : i + 1, label: statusLabel(o.status, o.mode), waitingPayment: false };
}

/**
 * Pedidos que siguen en curso para el cliente (no entregados, no cancelados, sin pago fallido), el más reciente primero.
 * La barra muestra el primero y cuántos hay.
 */
export function trackedOrders(orders: Order[]): Order[] {
  return orders
    .filter((o) => isActive(o) && !paymentFailed(o))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
