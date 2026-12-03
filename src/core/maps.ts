/**
 * Mapas: enlaces para que el repartidor llegue directo y reglas del selector de ubicación del cliente.
 * Lógica pura (sin pantallas) para poder probarla.
 */
import type { LatLng } from './types';

/** Zoom del selector: 17 deja ver calles y casas; el mínimo evita que el cliente se pierda lejos de su zona. */
export const PIN_ZOOM = { initial: 17, min: 12, max: 19 } as const;

const round = (n: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
};

/** Longitud siempre entre -180 y 180 (si el mapa se arrastra dando la vuelta al mundo). */
export function normalizeLng(lng: number): number {
  if (!Number.isFinite(lng)) return 0;
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

/** Punto válido y redondeado a ~1 m (6 decimales): suficiente para llegar a una puerta. */
export function cleanPoint(p: LatLng): LatLng | null {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || Math.abs(p.lat) > 90) return null;
  return { lat: round(p.lat, 6), lng: round(normalizeLng(p.lng), 6) };
}

const coord = (p: LatLng) => `${round(p.lat, 6)},${round(p.lng, 6)}`;

/** Google Maps con la ruta ya puesta (abre la app si está instalada; no necesita llave). */
export const mapsDirectionsUrl = (p: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${coord(p)}&travelmode=driving`;

/** Google Maps mostrando el punto (para ver dónde cayó el pin). */
export const mapsPlaceUrl = (p: LatLng) => `https://www.google.com/maps/search/?api=1&query=${coord(p)}`;

/** Waze con la navegación iniciada. */
export const wazeUrl = (p: LatLng) => `https://waze.com/ul?ll=${coord(p)}&navigate=yes`;

/** "19.17940, -99.60003" para leerlo o dictarlo. */
export const formatCoords = (p: LatLng) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

/**
 * Configuración de los mosaicos del mapa. Por omisión OpenStreetMap (sin llave, con su atribución obligatoria): sirve para
 * un negocio chico. Si crece el uso, se cambia a un proveedor con llave definiendo EXPO_PUBLIC_MAP_TILES_URL (y la atribución
 * que ese proveedor pida en EXPO_PUBLIC_MAP_ATTRIBUTION) sin tocar código.
 */
export function mapTiles(env: { url?: string; attribution?: string } = {}) {
  const url = env.url && /^https:\/\/.+\{z\}.+\{x\}.+\{y\}/.test(env.url) ? env.url : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const custom = url !== 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const attribution = custom ? (env.attribution ?? '') : '© OpenStreetMap';
  return { url, attribution, maxZoom: PIN_ZOOM.max };
}
