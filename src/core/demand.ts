/** Alta demanda (como en Uber): avisa a los clientes que hoy tardamos un poco más. */
export type DemandMode = 'auto' | 'high' | 'normal';
export type Demand = { level: 'normal' | 'high'; extraMinutes: number };

export const NORMAL_DEMAND: Demand = { level: 'normal', extraMinutes: 0 };
export const DEFAULT_EXTRA_MINUTES = 15;

export const DEMAND_MODES: { id: DemandMode; label: string; help: string }[] = [
  { id: 'auto', label: 'Automático', help: 'Se avisa solo cuando hay muchos pedidos en preparación.' },
  { id: 'high', label: 'Alta demanda', help: 'Siempre se muestra el aviso, sin importar cuántos pedidos haya.' },
  { id: 'normal', label: 'Apagado', help: 'Nunca se muestra el aviso.' },
];

/** Lo que responde el servidor (`branch_demand`) → algo seguro de mostrar. Ante cualquier duda, sin aviso. */
export function parseDemand(raw: unknown): Demand {
  if (typeof raw !== 'object' || raw === null) return NORMAL_DEMAND;
  const o = raw as Record<string, unknown>;
  const extra = typeof o.extraMinutes === 'number' && Number.isFinite(o.extraMinutes) ? Math.round(o.extraMinutes) : DEFAULT_EXTRA_MINUTES;
  return o.level === 'high' ? { level: 'high', extraMinutes: Math.min(Math.max(extra, 5), 120) } : NORMAL_DEMAND;
}

/** "Hoy tardamos unos 15 min más de lo normal." */
export const demandMessage = (d: Demand) =>
  `Hoy tardamos unos ${d.extraMinutes} min más de lo normal. Gracias por tu paciencia.`;

export function parseDemandMode(v: unknown): DemandMode {
  return v === 'high' || v === 'normal' ? v : 'auto';
}
