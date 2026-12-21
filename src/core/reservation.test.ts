import { describe, expect, it } from 'vitest';

import { dayOptions, timeOptions, validateTable, whenLabel } from './reservation';

const schedule = { utcOffsetHours: -6, openMinutes: 15 * 60, closeMinutes: 22 * 60, closedWeekdays: [1] };
// Martes 22 dic 2026, 2:00 pm hora local = 20:00 UTC.
const NOW = Date.parse('2026-12-22T20:00:00Z');

describe('reserva de mesa', () => {
  it('ofrece horas cada 30 min, sin pasadas y con aviso mínimo', () => {
    const t = timeOptions({ y: 2026, m: 11, d: 22 }, NOW, schedule);
    expect(t[0].label).toBe('3:00 pm');
    expect(t[t.length - 1].label).toBe('9:30 pm');
    const late = timeOptions({ y: 2026, m: 11, d: 22 }, Date.parse('2026-12-23T00:00:00Z'), schedule); // 6:00 pm local
    expect(late[0].label).toBe('6:30 pm');
  });
  it('salta el lunes y empieza hoy', () => {
    const days = dayOptions(NOW, schedule, 7);
    expect(days[0].label).toBe('Hoy');
    expect(days[1].label).toBe('Mañana');
    expect(days.some((d) => d.label.startsWith('lun'))).toBe(false);
    expect(days).toHaveLength(7);
  });
  it('si ya no quedan horas hoy, no ofrece hoy', () => {
    const days = dayOptions(Date.parse('2026-12-23T03:30:00Z'), schedule, 3); // 9:30 pm local
    expect(days[0].label).not.toBe('Hoy');
  });
  it('escribe la fecha en español', () => {
    expect(whenLabel('2026-12-23T00:30:00Z', NOW, -6)).toBe('hoy a las 6:30 pm');
    expect(whenLabel('2026-12-24T00:30:00Z', NOW, -6)).toBe('mañana a las 6:30 pm');
  });
  it('valida el formulario', () => {
    expect(validateTable({ name: '', phone: '', party: 2, at: null, note: '' })).toMatch(/nombre/);
    expect(validateTable({ name: 'Ana', phone: '7221234567', party: 2, at: null, note: '' })).toMatch(/día/);
    expect(validateTable({ name: 'Ana', phone: '7221234567', party: 2, at: NOW, note: '' })).toBeNull();
  });
});
