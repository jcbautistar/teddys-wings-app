import { distanceKm } from './delivery';
import type { LatLng } from './types';

/** Lo mínimo que necesita saber de una sucursal para elegir la más cercana. */
export type BranchPoint = { id: string; location: LatLng; comingSoon?: boolean };

export type BranchDistance<B extends BranchPoint> = { branch: B; distanceKm: number };

/** Todas las sucursales, de la más cercana a la más lejana (distancia en línea recta). */
export function branchesByDistance<B extends BranchPoint>(point: LatLng, branches: B[]): BranchDistance<B>[] {
  return branches
    .map((branch) => ({ branch, distanceKm: distanceKm(point, branch.location) }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export type BranchDetection<B extends BranchPoint> =
  /** Hay una sucursal abierta dentro del radio: se elige sola. */
  | { kind: 'near'; branch: B; distanceKm: number }
  /** Hay una sucursal dentro del radio, pero todavía no abre. */
  | { kind: 'soon'; branch: B; distanceKm: number }
  /** Ninguna sucursal dentro del radio: que elija a mano. `nearest` es la más cercana de las abiertas. */
  | { kind: 'far'; nearest: B | null; distanceKm: number | null };

/**
 * Elige la sucursal para un cliente según dónde está. Solo cuentan las sucursales abiertas;
 * si dentro del radio solo hay una por abrir, avisa que viene pronto.
 */
export function detectBranch<B extends BranchPoint>(point: LatLng, branches: B[], maxKm: number): BranchDetection<B> {
  const sorted = branchesByDistance(point, branches);
  const open = sorted.find((d) => !d.branch.comingSoon);
  if (open && open.distanceKm <= maxKm) return { kind: 'near', branch: open.branch, distanceKm: open.distanceKm };
  const soon = sorted.find((d) => d.branch.comingSoon && d.distanceKm <= maxKm);
  if (soon) return { kind: 'soon', branch: soon.branch, distanceKm: soon.distanceKm };
  return { kind: 'far', nearest: open?.branch ?? null, distanceKm: open?.distanceKm ?? null };
}

/** "3 km", "850 m", "230 km": distancia legible para la lista de sucursales. */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}
