import { formatMXN } from './money';

/** Cómo paga el cliente. El efectivo se cobra al entregar (domicilio) o al recoger (sucursal). */
export type PaymentMethod = 'card' | 'cash';

export const PAYMENT_LABEL: Record<PaymentMethod, string> = { card: 'Tarjeta', cash: 'Efectivo' };

type CashOrder = { paymentMethod?: PaymentMethod; cashReceivedAt?: string };

/** Los pedidos viejos no traen método de pago: eran con tarjeta. */
export const paymentOf = (o: Pick<CashOrder, 'paymentMethod'>): PaymentMethod => o.paymentMethod ?? 'card';

export const isCash = (o: Pick<CashOrder, 'paymentMethod'>) => paymentOf(o) === 'cash';

/** ¿Es un pedido en efectivo al que todavía no se le cobra? Mientras sea true no se puede entregar. */
export const cashPending = (o: CashOrder) => isCash(o) && !o.cashReceivedAt;

/** "500" o "$ 1,000" → número entero en pesos. Vacío o sin dígitos → null. */
export function parseCashAmount(raw: string): number | null {
  const digits = raw.replace(/\D/g, '').slice(0, 6);
  if (!digits) return null;
  const n = Number(digits);
  return n > 0 ? n : null;
}

/** "¿Con cuánto pagas?" es opcional (vacío = pago justo), pero no puede ser menos que el total. */
export function validateCashChangeFor(total: number, raw: string): string | null {
  if (raw.trim() === '') return null;
  const amount = parseCashAmount(raw);
  if (amount === null) return 'Escribe solo números, por ejemplo 500.';
  if (amount < total) return `Debe ser al menos el total (${formatMXN(total)}).`;
  return null;
}

/** Cambio que debe llevar el repartidor. */
export const changeDue = (total: number, cashChangeFor?: number) =>
  cashChangeFor && cashChangeFor > total ? cashChangeFor - total : 0;

/** Billetes comunes que alcanzan para pagar el total (hasta 3), para tocar en vez de escribir. */
export function cashSuggestions(total: number): number[] {
  return [100, 200, 500, 1000, 2000].filter((b) => b >= total).slice(0, 3);
}

/** 'denied' solo lo responde el servidor (la persona no es dueño, encargado ni repartidor de esa sucursal). */
export type CashResult = 'ok' | 'already' | 'not_cash' | 'not_ready' | 'closed' | 'denied';

/**
 * El repartidor (o el encargado en sucursal) marca que ya recibió el efectivo.
 * Solo cuando el pedido ya está listo o en camino, y solo una vez.
 */
export function verifyCashCollection(order: CashOrder & { status: string }): CashResult {
  if (order.status === 'delivered' || order.status === 'cancelled') return 'closed';
  if (!isCash(order)) return 'not_cash';
  if (order.cashReceivedAt) return 'already';
  if (order.status !== 'ready' && order.status !== 'on_the_way') return 'not_ready';
  return 'ok';
}
