import type { Order } from './orders';

/** Propina para el repartidor (opcional, solo en pedidos a domicilio). El 100% es para el equipo. */
export const TIP_OPTIONS = [0, 10, 20, 30] as const;
export const MAX_TIP = 500;

export const TIP_NOTE = '¡Gracias! El 100% de la propina es para nuestro equipo de repartidores.';

/** Propina válida (pesos enteros, 0–MAX_TIP). Devuelve null si el valor no sirve. */
export function cleanTip(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return 0;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_TIP ? v : null;
}

/** Texto escrito por el cliente ("Otro monto") → pesos enteros, o null si no es válido. */
export function parseTipInput(text: string): number | null {
  const t = text.replace(/[^\d]/g, '');
  if (t === '') return 0;
  const n = Number(t);
  return n <= MAX_TIP ? n : null;
}

/** Cuánto se puede agregar de un toque mientras se espera el pedido. */
export const ADD_TIP_OPTIONS = [10, 20, 30, 50] as const;

export type TipState = 'pending' | 'paid' | 'failed' | 'expired';

/** Se puede dejar propina desde que el pedido está pagado (o es en efectivo) hasta que se entrega o se cobra. */
export function canAddTip(o: Pick<Order, 'mode' | 'status' | 'paymentMethod' | 'paymentState' | 'cashReceivedAt' | 'parentNumber'>): boolean {
  if (o.mode !== 'delivery' || o.status === 'delivered' || o.status === 'cancelled' || o.parentNumber) return false;
  return o.paymentMethod === 'cash' ? !o.cashReceivedAt : o.paymentState === 'paid';
}

export const TIP_ERROR = 'No pudimos agregar la propina. Inténtalo de nuevo en un momento.';
export function tipErrorText(code: unknown): string {
  if (code === 'closed') return 'Tu pedido ya se entregó o ya se cobró. Si gustas, puedes darle la propina directo al repartidor.';
  if (code === 'invalid') return 'Revisa la cantidad: puede ser de $1 a $500.';
  return TIP_ERROR;
}
