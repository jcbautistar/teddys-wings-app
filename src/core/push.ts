/** Lógica pura de las notificaciones push (sin red), para poder probarla. */
export const PUSH_CHANNEL = 'pedidos';

/** ¿El texto parece un token de Expo Push válido? */
export const isExpoPushToken = (t: unknown): t is string =>
  typeof t === 'string' && /^(Expo|Exponent)PushToken\[.+\]$/.test(t);

/** Id del pedido que viene en los datos de la notificación (o null si no es de un pedido). */
export function orderIdFromData(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const id = (data as Record<string, unknown>).orderId;
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}
