/**
 * Seguimiento del pedido a domicilio: tiempo estimado, ruta curva sobre el mapa y horas de cada paso.
 * Es una ESTIMACIÓN (no es GPS en vivo): se calcula con la distancia y la hora en que salió el repartidor.
 * Lógica pura para poder probarla.
 */
import type { Order, OrderStatus } from './orders';
import type { LatLng } from './types';

/** Minutos de cocina que se prometen desde que entra el pedido. */
export const PREP_MINUTES = 20;
/** Minutos por kilómetro en moto por la ciudad (≈ 20 km/h con tráfico y esquinas) más un colchón fijo. */
export const MIN_PER_KM = 3;
export const TRAVEL_BUFFER_MIN = 3;

export const travelMinutes = (distanceKm: number) => Math.max(5, Math.round(distanceKm * MIN_PER_KM + TRAVEL_BUFFER_MIN));

export type DeliveryEstimate = {
  /** Minutos que faltan (mínimo 1 mientras no llega). */
  minutesLeft: number;
  /** Hora estimada de llegada (ms). */
  arrivalAt: number;
  /** Avance del repartidor sobre la ruta, de 0 a 1 (0 mientras no sale). */
  routeT: number;
  phase: 'kitchen' | 'on_the_way' | 'arrived';
};

export function estimateDelivery(order: Pick<Order, 'createdAt' | 'status' | 'onTheWayAt' | 'delivery' | 'scheduledFor'>, now: number, extraPrepMinutes = 0): DeliveryEstimate | null {
  if (!order.delivery || order.status === 'cancelled') return null;
  const travel = travelMinutes(order.delivery.distanceKm);
  if (order.status === 'delivered') return { minutesLeft: 0, arrivalAt: now, routeT: 1, phase: 'arrived' };
  // Para todos igual: hora del pedido + 20 min de preparación (+ alta demanda) + tiempo de ruta.
  // En pedidos programados cuenta desde la hora en que debe empezar a prepararse.
  const placedAt = Date.parse(order.createdAt);
  const start = order.scheduledFor ? Math.max(Date.parse(order.scheduledFor) - (PREP_MINUTES + travel) * 60000, placedAt) : placedAt;
  const arrivalAt = start + (PREP_MINUTES + extraPrepMinutes + travel) * 60000;
  const minutesLeft = Math.max(1, Math.ceil((arrivalAt - now) / 60000));
  if (order.status === 'on_the_way') {
    const left = order.onTheWayAt ? Date.parse(order.onTheWayAt) : now;
    const elapsed = Math.max(0, (now - left) / 60000);
    return { minutesLeft, arrivalAt, routeT: Math.min(0.97, elapsed / travel), phase: 'on_the_way' };
  }
  return { minutesLeft, arrivalAt, routeT: 0, phase: 'kitchen' };
}

/** Curva suave (Bézier cuadrática) entre dos puntos, con un arco al costado para que no sea una raya recta. */
export function routeCurve(from: LatLng, to: LatLng, steps = 40): LatLng[] {
  const midLat = (from.lat + to.lat) / 2;
  const midLng = (from.lng + to.lng) / 2;
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  const bend = 0.18;
  const cLat = midLat + dLng * bend;
  const cLng = midLng - dLat * bend;
  const pts: LatLng[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    pts.push({ lat: a * from.lat + b * cLat + c * to.lat, lng: a * from.lng + b * cLng + c * to.lng });
  }
  return pts;
}

/** Punto de la ruta en `t` (0 a 1), interpolando entre los dos puntos vecinos. */
export function pointAt(curve: LatLng[], t: number): LatLng {
  if (curve.length === 0) return { lat: 0, lng: 0 };
  const clamped = Math.min(1, Math.max(0, t));
  const f = clamped * (curve.length - 1);
  const i = Math.min(curve.length - 2, Math.floor(f));
  if (i < 0) return curve[0];
  const k = f - i;
  return { lat: curve[i].lat + (curve[i + 1].lat - curve[i].lat) * k, lng: curve[i].lng + (curve[i + 1].lng - curve[i].lng) * k };
}

export type StepTime = { status: OrderStatus; at?: string };

/** Hora real en que empezó cada paso (el de "recibido" es la hora del pedido). */
export function stepTimes(order: Pick<Order, 'createdAt' | 'preparingAt' | 'onTheWayAt' | 'deliveredAt' | 'status'>, flow: OrderStatus[]): StepTime[] {
  return flow.map((status) => {
    const at =
      status === 'received' ? order.createdAt : status === 'preparing' ? order.preparingAt : status === 'on_the_way' ? order.onTheWayAt : status === 'delivered' ? order.deliveredAt : undefined;
    return { status, at };
  });
}

/** "3:45 pm" en la hora de la sucursal (México centro, sin horario de verano desde 2022 → UTC-6). */
export function clockLabel(iso: string | number, utcOffsetHours = -6): string {
  const ms = typeof iso === 'number' ? iso : Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + utcOffsetHours * 3600_000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
