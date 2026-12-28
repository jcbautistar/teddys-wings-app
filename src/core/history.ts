/** Historial de pedidos por cliente (Modo dueño). Lógica pura. */
import type { Order } from './orders';

export type HistoryOrder = Order & { customerId: string };

const DAY = 86400_000;
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Día local (número de días desde 1970) de un momento. */
export const localDay = (ms: number, offsetHours: number) => Math.floor((ms + offsetHours * 3600_000) / DAY);

/** Inicio y fin (ISO) de un día local, para pedirlo a la base. */
export function dayRange(day: number, offsetHours: number): { from: string; to: string } {
  const start = day * DAY - offsetHours * 3600_000;
  return { from: new Date(start).toISOString(), to: new Date(start + DAY).toISOString() };
}

export function dayLabel(day: number, today: number): string {
  if (day === today) return 'Hoy';
  if (day === today - 1) return 'Ayer';
  const d = new Date(day * DAY);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "27 dic · 4:50 pm" */
export function momentLabel(iso: string, offsetHours: number): string {
  const d = new Date(Date.parse(iso) + offsetHours * 3600_000);
  const h = d.getUTCHours();
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} · ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

export type CustomerGroup = { customerId: string; name: string; phone: string; orders: HistoryOrder[]; spent: number };

/** Lo gastado no cuenta los cancelados. */
export const spentIn = (orders: Pick<Order, 'status' | 'total'>[]) => orders.reduce((s, o) => s + (o.status === 'cancelled' ? 0 : o.total), 0);

/** Pedidos agrupados por cliente; arriba quien pidió más recientemente. Nombre y celular: los del pedido más nuevo. */
export function groupByCustomer(orders: HistoryOrder[]): CustomerGroup[] {
  const map = new Map<string, HistoryOrder[]>();
  for (const o of [...orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))) map.set(o.customerId, [...(map.get(o.customerId) ?? []), o]);
  return [...map.entries()].map(([customerId, list]) => ({ customerId, name: list[0].contact.name, phone: list[0].contact.phone, orders: list, spent: spentIn(list) }));
}

/** Lo que se puede buscar sin romper el filtro de la base: letras, números y espacios. */
export const cleanSearch = (q: string) => q.replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
