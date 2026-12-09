import { describe, expect, it } from 'vitest';

import { cleanPlate, describeCar, etaInRange, etaSlots, formatEta, validateCurbside } from './curbside';
import { demandMessage, parseDemand, parseDemandMode } from './demand';
import type { Schedule } from './hours';

const SCHEDULE: Schedule = { utcOffsetHours: -6, openMinutes: 900, closeMinutes: 1350, closedWeekdays: [1] };
// Martes 8 dic 2026, 6:05 pm en CDMX = 00:05 UTC del miércoles 9
const NOW = new Date('2026-12-09T00:05:00Z');

describe('pick up en auto', () => {
  it('pide el auto y la hora', () => {
    expect(validateCurbside({ car: '', plate: '', etaAt: null })).toEqual({ car: expect.any(String), eta: expect.any(String) });
    expect(validateCurbside({ car: 'Versa gris', plate: '', etaAt: '2026-12-09T00:30:00Z' })).toEqual({});
    expect(validateCurbside({ car: 'x'.repeat(61), plate: '', etaAt: 'x' }).car).toBeDefined();
  });
  it('limpia las placas', () => {
    expect(cleanPlate('abc-123 !')).toBe('ABC-123');
  });
  it('ofrece horas cada 15 min, desde ~15 min adelante', () => {
    const s = etaSlots(NOW, SCHEDULE);
    expect(s).toHaveLength(8);
    expect(s[0].label).toBe('6:30 pm');
    expect(s[1].label).toBe('6:45 pm');
  });
  it('no ofrece horas fuera del horario (cierra 10:30 pm)', () => {
    const late = new Date('2026-12-09T03:50:00Z'); // 9:50 pm
    const s = etaSlots(late, SCHEDULE);
    expect(s.map((x) => x.label)).toEqual(['10:15 pm']);
  });
  it('formatea la hora de llegada en hora de la sucursal', () => {
    expect(formatEta('2026-12-09T00:30:00Z', -6)).toBe('6:30 pm');
  });
  it('el servidor acepta de -10 min a +4 h', () => {
    expect(etaInRange('2026-12-09T00:30:00Z', NOW)).toBe(true);
    expect(etaInRange('2026-12-08T23:00:00Z', NOW)).toBe(false);
    expect(etaInRange('2026-12-09T05:00:00Z', NOW)).toBe(false);
    expect(etaInRange('hola', NOW)).toBe(false);
  });
  it('describe el auto', () => {
    expect(describeCar({ car: 'Versa gris' })).toBe('Versa gris');
    expect(describeCar({ car: 'Versa gris', plate: 'ABC-123' })).toBe('Versa gris · placas ABC-123');
  });
});

describe('alta demanda', () => {
  it('lee lo que manda el servidor', () => {
    expect(parseDemand({ level: 'high', extraMinutes: 20 })).toEqual({ level: 'high', extraMinutes: 20 });
    expect(parseDemand({ level: 'normal', extraMinutes: 20 }).level).toBe('normal');
    expect(parseDemand(null).level).toBe('normal');
    expect(parseDemand({ level: 'high', extraMinutes: 9999 }).extraMinutes).toBe(120);
  });
  it('arma el mensaje', () => {
    expect(demandMessage({ level: 'high', extraMinutes: 20 })).toContain('20 min');
  });
  it('modo desconocido = automático', () => {
    expect(parseDemandMode('x')).toBe('auto');
    expect(parseDemandMode('high')).toBe('high');
  });
});
