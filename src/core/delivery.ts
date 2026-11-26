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
