/**
 * PANTALLA DE COCINA (Modo equipo). Lógica pura, sin pantalla ni red, para poder probarla:
 * cuánto lleva esperando un pedido, de qué color se pinta, cómo se ordenan las tarjetas y qué dice el botón.
 */
import { nextKitchenStatus } from './server-orders';
import type { Order, OrderStatus } from './orders';

/** Minutos desde que entró el pedido (nunca negativo, aunque el reloj del aparato esté adelantado). */
export function ageMinutes(createdAt: string, now: number): number {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 60000));
}

export type AgeLevel = 'ok' | 'warn' | 'late';

/** Verde hasta 10 min, ámbar de 10 a 19 y rojo desde 20: la cocina ve de lejos cuál ya se tardó. */
export function ageLevel(minutes: number): AgeLevel {
  if (minutes >= 20) return 'late';
  if (minutes >= 10) return 'warn';
  return 'ok';
}

/** "3 min", "1 h 05 min". */
export function formatAge(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

type BoardOrder = Pick<Order, 'status' | 'createdAt'>;

export type KitchenBoard<T extends BoardOrder> = {
  /** Recién llegados (sin aceptar), del más viejo al más nuevo. */
  fresh: T[];
  /** Ya en preparación, del más viejo al más nuevo. */
  cooking: T[];
  /** Ya salieron de la cocina (listos o en camino): solo se muestran como recordatorio. */
  out: T[];
};

const byAge = <T extends BoardOrder>(a: T, b: T) => Date.parse(a.createdAt) - Date.parse(b.createdAt);

/** Reparte los pedidos en curso en las tres zonas de la pantalla. */
export function kitchenBoard<T extends BoardOrder>(orders: T[]): KitchenBoard<T> {
  const pick = (...s: OrderStatus[]) => orders.filter((o) => s.includes(o.status)).sort(byAge);
  return { fresh: pick('received'), cooking: pick('preparing'), out: pick('ready', 'on_the_way') };
}

/** A domicilio la cocina solo avisa que está listo; quien sale y lo marca «en camino» es el repartidor. */
export const waitingDriver = (o: Pick<Order, 'mode' | 'status' | 'kitchenReadyAt'>) => o.mode === 'delivery' && o.status === 'preparing' && !!o.kitchenReadyAt;

/** Texto del botón grande de cada tarjeta; null si a la cocina ya no le toca nada. */
export function kitchenActionLabel(order: Pick<Order, 'mode' | 'status' | 'kitchenReadyAt'>): string | null {
  if (!nextKitchenStatus(order)) return null;
  if (order.status === 'received') return 'Aceptar y empezar a preparar';
  if (order.mode === 'pickup') return 'Listo para recoger';
  return order.kitchenReadyAt ? null : 'Listo para el repartidor';
}
