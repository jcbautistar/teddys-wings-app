/** Cierre que decide el dueño (día festivo, imprevisto). Va aparte del horario normal. Lógica pura. */
import { formatMinutes, isOpenAt, type Schedule } from './hours';

/** `until` = cuándo vuelve a abrir sola (ms); null = hasta que el dueño la abra. */
export type Closure = { until: number | null };

const DAY = 86400_000;
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Fila de `branches` → cierre vigente, o null si está abierta (o el cierre ya terminó). */
export function parseClosure(row: { closed?: unknown; closed_until?: unknown } | null | undefined, now: number): Closure | null {
  if (row?.closed !== true) return null;
  if (row.closed_until === null || row.closed_until === undefined) return { until: null };
  const until = Date.parse(String(row.closed_until));
  if (!Number.isFinite(until)) return { until: null };
  return now < until ? { until } : null;
}

export const isClosedAt = (c: Closure | null, at: number): boolean => !!c && (c.until === null || at < c.until);

/** "Hoy no abrimos. Te esperamos mañana a las 3:00 pm." */
export function closureMessage(c: Closure, now: number, s: Schedule): string {
  if (c.until === null) return 'Por ahora estamos cerrados. Muy pronto volvemos a abrir.';
  const localDay = (ms: number) => Math.floor((ms + s.utcOffsetHours * 3600_000) / DAY);
  const today = localDay(now);
  // Primer día de servicio a partir de que termina el cierre.
  for (let day = localDay(c.until); day < localDay(c.until) + 8; day += 1) {
    const opensAt = day * DAY - s.utcOffsetHours * 3600_000 + s.openMinutes * 60_000;
    if (!isOpenAt(new Date(opensAt), s)) continue;
    const ahead = day - today;
    const date = new Date(day * DAY);
    const when = ahead <= 0 ? 'hoy' : ahead === 1 ? 'mañana' : ahead < 7 ? `el ${DAYS[date.getUTCDay()]}` : `el ${date.getUTCDate()}/${date.getUTCMonth() + 1}`;
    return `Hoy no abrimos. Te esperamos ${when} a las ${formatMinutes(s.openMinutes)}.`;
  }
  return 'Por ahora estamos cerrados. Muy pronto volvemos a abrir.';
}

export const CLOSE_OPTIONS: { label: string; days: number | null }[] = [
  { label: 'Solo hoy', days: 1 },
  { label: 'Hoy y mañana', days: 2 },
  { label: 'Hasta que yo la abra', days: null },
];
