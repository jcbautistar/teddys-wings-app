export type Schedule = { utcOffsetHours: number; openMinutes: number; closeMinutes: number };

/** Minutos desde la medianoche, en la hora local de la sucursal. */
function localMinutes(now: Date, utcOffsetHours: number): number {
  const shifted = new Date(now.getTime() + utcOffsetHours * 3600_000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export function formatMinutes(total: number): string {
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h24 >= 12 ? 'pm' : 'am';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Abierto de apertura (incluida) a cierre (excluido). No soporta horarios que cruzan la medianoche. */
export function isOpenAt(now: Date, s: Schedule): boolean {
  const m = localMinutes(now, s.utcOffsetHours);
  return m >= s.openMinutes && m < s.closeMinutes;
}

export function closedMessage(now: Date, s: Schedule): string {
  const m = localMinutes(now, s.utcOffsetHours);
  const opens = formatMinutes(s.openMinutes);
  return m < s.openMinutes ? `Estamos cerrados. Abrimos hoy a las ${opens}.` : `Estamos cerrados. Abrimos mañana a las ${opens}.`;
}
