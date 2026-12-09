/** Pedidos programados: con la tienda cerrada, el cliente elige una hora de cuando ya estemos abiertos. */
import { formatClock } from './curbside';
import { isOpenAt, type Schedule } from './hours';

const STEP_MIN = 30;
const MIN_LEAD_MIN = 30; // mínimo 30 min de anticipación
const MAX_AHEAD_H = 36;
const MAX_SLOTS = 8;

export type ScheduleSlot = { iso: string; label: string };

function dayLabel(d: Date, now: Date, off: number): string {
  const day = (x: Date) => Math.floor((x.getTime() + off * 3_600_000) / 86_400_000);
  const diff = day(d) - day(now);
  if (diff <= 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  return ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][new Date(d.getTime() + off * 3_600_000).getUTCDay()];
}

/** Horas disponibles para programar (cada 30 min, solo dentro del horario). Solo se ofrecen si hoy ya estamos cerrados. */
export function scheduleSlots(now: Date, s: Schedule): ScheduleSlot[] {
  const step = STEP_MIN * 60_000;
  let t = Math.ceil((now.getTime() + MIN_LEAD_MIN * 60_000) / step) * step;
  const end = now.getTime() + MAX_AHEAD_H * 3_600_000;
  const out: ScheduleSlot[] = [];
  for (; t <= end && out.length < MAX_SLOTS; t += step) {
    const d = new Date(t);
    if (!isOpenAt(d, s)) continue;
    out.push({ iso: d.toISOString(), label: `${dayLabel(d, now, s.utcOffsetHours)} ${formatClock(d, s.utcOffsetHours)}` });
  }
  return out;
}

/** ¿El servidor acepta esa hora? (abierto a esa hora, con anticipación suficiente y no demasiado lejos) */
export function scheduleValid(iso: string, now: Date, s: Schedule): boolean {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return false;
  if (t < now.getTime() + (MIN_LEAD_MIN - 5) * 60_000 || t > now.getTime() + MAX_AHEAD_H * 3_600_000) return false;
  return isOpenAt(new Date(t), s);
}

export const scheduledLabel = (iso: string, now: Date, s: Schedule) => {
  const d = new Date(iso);
  return `${dayLabel(d, now, s.utcOffsetHours)} ${formatClock(d, s.utcOffsetHours)}`;
};
