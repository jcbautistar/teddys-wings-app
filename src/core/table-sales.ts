/** Puntos sumados en mesa: lo que ve el dueño para detectar abusos del equipo. */
export type TableSale = {
  id: string;
  at: string;
  ticket: string;
  subtotal: number;
  toPay: number;
  pointsEarned: number;
  pointsSpent: number;
  rewardName: string | null;
  /** true = con la cámara; false = código escrito a mano; null = versión anterior de la app. */
  scanned: boolean | null;
  voided: boolean;
  customerId: string;
  customer: string;
  staff: string;
  staffId: string | null;
};

const WEEK = 7 * 86_400_000;
export const OFTEN = 3;

/** Avisos por registro (id → textos). No prueban nada: dicen qué tickets conviene comparar con Loyverse. */
export function saleFlags(sales: TableSale[], now: number): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const live = sales.filter((s) => !s.voided);
  for (const s of live) {
    const same = live.filter((x) => x.customerId === s.customerId);
    const week = same.filter((x) => now - Date.parse(x.at) < WEEK).length;
    const flags: string[] = [];
    if (week >= OFTEN && now - Date.parse(s.at) < WEEK) flags.push(`Esta tarjeta sumó ${week} veces en 7 días`);
    if (same.length >= OFTEN && s.staffId && same.every((x) => x.staffId === s.staffId)) flags.push(`Siempre la registra ${s.staff}`);
    if (s.scanned === false) flags.push('Código escrito a mano, sin escanear');
    if (flags.length > 0) out.set(s.id, flags);
  }
  return out;
}

export function parseTableSales(data: unknown): TableSale[] | null {
  return Array.isArray(data) ? (data as TableSale[]) : null;
}
