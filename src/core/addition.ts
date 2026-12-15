/**
 * Agregar algo al pedido en los primeros minutos. La adición es un pedido aparte (se cobra aparte, igual que cualquier pedido)
 * ligado al original: mismo modo, mismos datos de entrega, sin envío ni propina, y el mismo código de entrega.
 */
import type { Order } from './orders';

export const ADD_WINDOW_MINUTES = 10;

/** ¿Este pedido todavía admite agregar productos? (solo el pedido original, aún sin salir de cocina y ya pagado o en efectivo). */
export function canAddToOrder(
  o: Pick<Order, 'status' | 'createdAt' | 'paymentState' | 'parentNumber'>,
  nowMs: number,
): boolean {
  if (o.parentNumber) return false;
  if (o.status !== 'received' && o.status !== 'preparing') return false;
  if (o.paymentState && o.paymentState !== 'paid' && o.paymentState !== 'on_delivery') return false;
  return additionSecondsLeft(o.createdAt, nowMs) > 0;
}

/** Segundos que quedan para agregar (0 si ya pasó). */
export function additionSecondsLeft(createdAt: string, nowMs: number): number {
  const end = Date.parse(createdAt) + ADD_WINDOW_MINUTES * 60_000;
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - nowMs) / 1000)) : 0;
}

/** "7:05" */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
