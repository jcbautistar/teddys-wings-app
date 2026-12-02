import { formatMXN } from './money';
import type { LatLng } from './types';

const EARTH_RADIUS_KM = 6371;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Distancia en línea recta entre dos puntos (fórmula de Haversine), en km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export type DeliveryCheck =
  | { mode: 'free_delivery'; distanceKm: number; fee: 0 }
  | { mode: 'pickup_only'; distanceKm: number };

/** Dentro del radio: delivery gratis. Fuera: solo pickup. */
export function checkDelivery(point: LatLng, center: LatLng, radiusKm: number): DeliveryCheck {
  const d = distanceKm(point, center);
  return d <= radiusKm ? { mode: 'free_delivery', distanceKm: d, fee: 0 } : { mode: 'pickup_only', distanceKm: d };
}

/** Cuánto le falta a la comida (ya con descuentos) para llegar al mínimo de envío a domicilio. 0 = ya alcanza. */
export function deliveryShortfall(food: number, minOrder: number): number {
  return Math.max(0, Math.ceil(minOrder - food));
}

export function minOrderMessage(minOrder: number, shortfall: number): string {
  return `Para pedir a domicilio el mínimo es ${formatMXN(minOrder)} de comida. Te faltan ${formatMXN(shortfall)}: agrega algo más o recoge en la sucursal.`;
}
