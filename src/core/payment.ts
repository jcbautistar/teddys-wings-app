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

/** Quién puede recibir el efectivo: dueño, encargado o repartidor (la cocina no cobra). */
export const canCollectCash = (role: string | undefined) => role === 'owner' || role === 'manager' || role === 'driver';

/** Cómo se paga el efectivo: primero el código del cliente y, ya validado, el efectivo. Una sola redacción para pago y pedido. */
export const cashInstruction = (mode: 'pickup' | 'delivery') =>
  mode === 'delivery'
    ? 'Al recibir tu pedido, dile tu código de 4 dígitos al repartidor y después entrégale el efectivo.'
    : 'Al recoger tu pedido, dile tu código de 4 dígitos al equipo en sucursal y después entrega el efectivo.';

/** Minutos que tiene un pedido con tarjeta sin pagar para poder cambiarse a efectivo (lo vuelve a revisar el servidor). */
export const CASH_SWITCH_MAX_MIN = 180;

/**
 * Tarjeta que no se pudo pagar (esperando pago, rechazada o vencida) y todavía reciente: el cliente puede pasarla a
 * efectivo en vez de empezar de cero.
 */
export function canSwitchToCash(
  o: { paymentMethod?: PaymentMethod; paymentState?: string; createdAt: string },
  now: number = Date.now(),
): boolean {
  if (paymentOf(o) !== 'card') return false;
  if (o.paymentState !== 'pending' && o.paymentState !== 'failed' && o.paymentState !== 'expired') return false;
  const age = now - new Date(o.createdAt).getTime();
  return Number.isFinite(age) && age < CASH_SWITCH_MAX_MIN * 60_000;
}

/** Pedidos de más de $500 solo se pagan con tarjeta (no se manejan efectivos grandes ni cambio alto). */
export const CASH_MAX_TOTAL = 500;
export const cashAllowed = (total: number) => total <= CASH_MAX_TOTAL;
export const CASH_LIMIT_MESSAGE = `Los pedidos de más de $${CASH_MAX_TOTAL} se pagan solo con tarjeta.`;
