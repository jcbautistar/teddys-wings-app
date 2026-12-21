/** Reserva de mesa sencilla: "quiero comer en el establecimiento". Lógica pura (días, horas, textos y validación). */
import type { Branch } from './config';

export const PARTY_MAX = 20;
export const BOOK_DAYS_AHEAD = 14;
/** Cuánto antes de la hora hay que avisar. */
export const MIN_LEAD_MINUTES = 30;

export type TableStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

export type TableRequest = {
  id: string;
  branchId: string;
  name: string;
  phone: string;
  partySize: number;
  wantedAt: string;
  note?: string;
  status: TableStatus;
  createdAt: string;
};

export type TableRow = {
  id: string;
  branch_id: string;
  name: string;
  phone: string;
  party_size: number;
  wanted_at: string;
  note: string | null;
  status: TableStatus;
  created_at: string;
};

export const tableFromRow = (r: TableRow): TableRequest => ({
  id: r.id,
  branchId: r.branch_id,
  name: r.name,
  phone: r.phone,
  partySize: r.party_size,
  wantedAt: r.wanted_at,
  note: r.note ?? undefined,
  status: r.status,
  createdAt: r.created_at,
});

export const STATUS_TEXT: Record<TableStatus, string> = {
  pending: 'Esperando respuesta',
  confirmed: '¡Confirmada!',
  declined: 'Sin lugar a esa hora',
  cancelled: 'Cancelada',
};

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Hora local de la sucursal como si fuera UTC (para leer día y hora sin depender del teléfono). */
const localOf = (ms: number, offsetHours: number) => new Date(ms + offsetHours * 3600_000);

export type DayOption = { key: string; label: string; y: number; m: number; d: number };

/** Los próximos días en que la sucursal abre (sin contar los días de cierre). Hoy solo si todavía hay horas disponibles. */
export function dayOptions(now: number, schedule: Branch['schedule'], count = 7): DayOption[] {
  const out: DayOption[] = [];
  const base = localOf(now, schedule.utcOffsetHours);
  for (let i = 0; i <= BOOK_DAYS_AHEAD && out.length < count; i += 1) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + i));
    if (schedule.closedWeekdays.includes(d.getUTCDay())) continue;
    const opt = { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
    if (timeOptions(opt, now, schedule).length === 0) continue;
    const label = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${WEEKDAYS[d.getUTCDay()].slice(0, 3)} ${opt.d} ${MONTHS[opt.m]}`;
    out.push({ ...opt, key: `${opt.y}-${opt.m}-${opt.d}`, label });
  }
  return out;
}

export type TimeOption = { minutes: number; label: string; at: number };

const hhmm = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

/** Horas cada 30 min desde que abre hasta media hora antes de cerrar, que todavía no pasaron (con el aviso mínimo). */
export function timeOptions(day: Pick<DayOption, 'y' | 'm' | 'd'>, now: number, schedule: Branch['schedule']): TimeOption[] {
  const out: TimeOption[] = [];
  for (let min = schedule.openMinutes; min <= schedule.closeMinutes - 30; min += 30) {
    const at = Date.UTC(day.y, day.m, day.d, 0, min) - schedule.utcOffsetHours * 3600_000;
    if (at >= now + MIN_LEAD_MINUTES * 60_000) out.push({ minutes: min, label: hhmm(min), at });
  }
  return out;
}

/** "mañana a las 6:30 pm", "sáb 27 dic a las 4:00 pm". */
export function whenLabel(iso: string, now: number, offsetHours: number): string {
  const ms = Date.parse(iso);
  const l = localOf(ms, offsetHours);
  const n = localOf(now, offsetHours);
  const dayDiff = Math.round((Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 86400000);
  const day = dayDiff === 0 ? 'hoy' : dayDiff === 1 ? 'mañana' : `${WEEKDAYS[l.getUTCDay()].slice(0, 3)} ${l.getUTCDate()} ${MONTHS[l.getUTCMonth()]}`;
  return `${day} a las ${hhmm(l.getUTCHours() * 60 + l.getUTCMinutes())}`;
}

export type TableForm = { name: string; phone: string; party: number; at: number | null; note: string };

export function validateTable(f: TableForm): string | null {
  if (f.name.trim().length < 2) return 'Escribe tu nombre.';
  if (!/^\d{10}$/.test(f.phone.replace(/\D/g, ''))) return 'Tu celular debe tener 10 dígitos.';
  if (!Number.isInteger(f.party) || f.party < 1 || f.party > PARTY_MAX) return `Las personas deben ser de 1 a ${PARTY_MAX}.`;
  if (f.at === null) return 'Elige el día y la hora.';
  return null;
}

export const REQUEST_RESULT_TEXT: Record<string, string> = {
  ok: 'Listo, mandamos tu solicitud. Te avisamos por aquí en cuanto la sucursal responda.',
  denied: 'Inicia sesión para pedir tu mesa.',
  bad_branch: 'Esa sucursal todavía no recibe solicitudes.',
  invalid: 'Revisa tus datos e inténtalo de nuevo.',
  bad_time: 'Esa hora ya no está disponible. Elige otra.',
  too_many: 'Ya tienes 3 solicitudes esperando respuesta. Espera a que respondan o cancela una.',
};
