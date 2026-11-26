/** `closedWeekdays`: días de descanso, 0 = domingo … 6 = sábado. */
export type Schedule = { utcOffsetHours: number; openMinutes: number; closeMinutes: number; closedWeekdays: number[] };

const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function localWeekday(now: Date, utcOffsetHours: number): number {
  return new Date(now.getTime() + utcOffsetHours * 3600_000).getUTCDay();
}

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
  if (s.closedWeekdays.includes(localWeekday(now, s.utcOffsetHours))) return false;
  const m = localMinutes(now, s.utcOffsetHours);
  return m >= s.openMinutes && m < s.closeMinutes;
}

export function closedMessage(now: Date, s: Schedule): string {
  const m = localMinutes(now, s.utcOffsetHours);
  const today = localWeekday(now, s.utcOffsetHours);
  const opens = formatMinutes(s.openMinutes);
  const todayOpen = !s.closedWeekdays.includes(today);
  if (todayOpen && m < s.openMinutes) return `Estamos cerrados. Abrimos hoy a las ${opens}.`;

  // Busca el siguiente día de servicio.
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = (today + ahead) % 7;
    if (s.closedWeekdays.includes(day)) continue;
    const when = ahead === 1 ? 'mañana' : `el ${DAY_NAMES[day]}`;
    return todayOpen
      ? `Estamos cerrados. Abrimos ${when} a las ${opens}.`
      : `Hoy descansamos. Abrimos ${when} a las ${opens}.`;
  }
  return 'Estamos cerrados por ahora.';
}
