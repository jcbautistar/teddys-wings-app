/** Lógica pura de las notificaciones push (sin red), para poder probarla. */
export const PUSH_CHANNEL = 'pedidos';
/** Canal del equipo en Android: importancia máxima y sonido propio. El servidor lo usa solo en teléfonos que ya lo crearon. */
export const STAFF_CHANNEL = 'cocina';
export const STAFF_SOUND = 'new_order.wav';

/** ¿El texto parece un token de Expo Push válido? */
export const isExpoPushToken = (t: unknown): t is string =>
  typeof t === 'string' && /^(Expo|Exponent)PushToken\[.+\]$/.test(t);

/** Id del pedido que viene en los datos de la notificación (o null si no es de un pedido). */
export function orderIdFromData(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const id = (data as Record<string, unknown>).orderId;
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/** Avisos para el equipo: qué pestaña de Modo equipo se abre al tocarlos (null = es un aviso de cliente). */
export function staffTabFromData(data: unknown): 'kitchen' | 'deliveries' | 'shopping' | null {
  const kind = data && typeof data === 'object' ? (data as Record<string, unknown>).kind : null;
  return kind === 'kitchen' ? 'kitchen' : kind === 'driver' ? 'deliveries' : kind === 'shopping' ? 'shopping' : null;
}
