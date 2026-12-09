/**
 * "Pick up en auto": el cliente avisa a qué hora llega y cómo es su auto; al llegar toca "Ya llegué" y la cocina le lleva el pedido.
 * Todo es lógica pura para poder probarla.
 */
import { formatMinutes, isOpenAt, type Schedule } from './hours';

export type Curbside = {
  /** Marca, modelo y color, ej. "Nissan Versa gris". */
  car: string;
  /** Placas (opcional, ayuda a ubicar el auto). */
  plate?: string;
  /** Hora estimada de llegada (ISO). */
  etaAt: string;
  /** Cuándo tocó "Ya llegué" (ISO). */
  arrivedAt?: string;
};

export const CAR_MIN = 3;
export const CAR_MAX = 60;
export const PLATE_MAX = 10;
const SLOT_MINUTES = 15;
const SLOT_COUNT = 8; // 2 horas de opciones

export type CurbsideErrors = Partial<Record<'car' | 'eta', string>>;

export function validateCurbside(input: { car: string; plate: string; etaAt: string | null }): CurbsideErrors {
  const e: CurbsideErrors = {};
  const car = input.car.trim();
  if (car.length < CAR_MIN) e.car = 'Escribe marca, modelo y color de tu auto (ej. Versa gris).';
  else if (car.length > CAR_MAX) e.car = 'Es muy largo. Escribe solo marca, modelo y color.';
  if (!input.etaAt) e.eta = 'Elige a qué hora llegas.';
  return e;
}

/** Placas en mayúsculas y sin símbolos raros. */
export const cleanPlate = (s: string) => s.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, PLATE_MAX);

export type EtaSlot = { iso: string; label: string };

/** Opciones de hora de llegada: cada 15 min desde dentro de ~15 min, solo dentro del horario de la sucursal. */
export function etaSlots(now: Date, schedule: Schedule, allowClosed = false): EtaSlot[] {
  const step = SLOT_MINUTES * 60_000;
  // Primer horario: al menos 15 minutos adelante, redondeado al siguiente cuarto de hora.
  let t = Math.ceil((now.getTime() + step) / step) * step;
  const out: EtaSlot[] = [];
  for (let i = 0; i < SLOT_COUNT * 3 && out.length < SLOT_COUNT; i++, t += step) {
    const d = new Date(t);
    if (!allowClosed && !isOpenAt(d, schedule)) continue;
    out.push({ iso: d.toISOString(), label: formatClock(d, schedule.utcOffsetHours) });
  }
  return out;
}

/** "6:15 pm" en la hora de la sucursal. */
export function formatClock(d: Date, utcOffsetHours: number): string {
  const shifted = new Date(d.getTime() + utcOffsetHours * 3_600_000);
  return formatMinutes(shifted.getUTCHours() * 60 + shifted.getUTCMinutes());
}

export const formatEta = (iso: string, utcOffsetHours: number) => formatClock(new Date(iso), utcOffsetHours);

/** El servidor acepta una hora de llegada entre 10 minutos atrás y 4 horas adelante. */
export function etaInRange(etaAt: string, now: Date): boolean {
  const t = Date.parse(etaAt);
  if (!Number.isFinite(t)) return false;
  return t >= now.getTime() - 10 * 60_000 && t <= now.getTime() + 4 * 3_600_000;
}

/** Línea corta para cocina y para el cliente: "Nissan Versa gris · placas ABC-123". */
export const describeCar = (c: Pick<Curbside, 'car' | 'plate'>) => (c.plate ? `${c.car} · placas ${c.plate}` : c.car);
