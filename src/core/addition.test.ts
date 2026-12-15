import { describe, expect, it } from 'vitest';

import { additionSecondsLeft, canAddToOrder, formatCountdown } from './addition';

const t0 = Date.parse('2026-12-15T20:00:00Z');
const base = { status: 'received' as const, createdAt: new Date(t0).toISOString(), paymentState: 'paid' as const };

describe('agregar al pedido', () => {
  it('permite dentro de los 10 minutos', () => {
    expect(canAddToOrder(base, t0 + 9 * 60_000)).toBe(true);
    expect(canAddToOrder(base, t0 + 10 * 60_000)).toBe(false);
  });
  it('no permite si ya salió, si espera pago o si ya es una adición', () => {
    expect(canAddToOrder({ ...base, status: 'on_the_way' }, t0)).toBe(false);
    expect(canAddToOrder({ ...base, paymentState: 'pending' }, t0)).toBe(false);
    expect(canAddToOrder({ ...base, parentNumber: 'TW-1' }, t0)).toBe(false);
    expect(canAddToOrder({ ...base, paymentState: 'on_delivery', status: 'preparing' }, t0)).toBe(true);
  });
  it('cuenta regresiva', () => {
    expect(additionSecondsLeft(base.createdAt, t0 + 9 * 60_000 + 55_000)).toBe(5);
    expect(formatCountdown(425)).toBe('7:05');
    expect(formatCountdown(-3)).toBe('0:00');
  });
});
