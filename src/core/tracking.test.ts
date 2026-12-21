import { describe, expect, it } from 'vitest';

import { clockLabel, estimateDelivery, pointAt, routeCurve, stepTimes, travelMinutes } from './tracking';

const delivery = { street: 'x', colonia: 'y', point: { lat: 19.18, lng: -99.6 }, distanceKm: 2 };
const T0 = Date.parse('2026-12-21T21:00:00Z');

describe('seguimiento', () => {
  it('estima el viaje por distancia', () => {
    expect(travelMinutes(2)).toBe(9);
    expect(travelMinutes(0.1)).toBe(5);
  });
  it('en cocina promete cocina + viaje', () => {
    const e = estimateDelivery({ createdAt: new Date(T0).toISOString(), status: 'received', delivery } as never, T0)!;
    expect(e.phase).toBe('kitchen');
    expect(e.minutesLeft).toBe(29);
    expect(estimateDelivery({ createdAt: new Date(T0).toISOString(), status: 'preparing', delivery } as never, T0 + 10 * 60000)!.minutesLeft).toBe(19);
    expect(estimateDelivery({ createdAt: new Date(T0).toISOString(), status: 'received', delivery } as never, T0, 10)!.minutesLeft).toBe(39);
  });
  it('en camino avanza con el tiempo y nunca llega a 100%', () => {
    const base = { createdAt: new Date(T0).toISOString(), status: 'on_the_way', onTheWayAt: new Date(T0).toISOString(), delivery } as never;
    expect(estimateDelivery(base, T0)!.routeT).toBe(0);
    const half = estimateDelivery(base, T0 + 4.5 * 60000)!;
    expect(half.routeT).toBeCloseTo(0.5, 1);
    expect(estimateDelivery(base, T0 + 60 * 60000)!.routeT).toBeLessThan(1);
    expect(estimateDelivery(base, T0 + 60 * 60000)!.minutesLeft).toBe(1);
    // La hora de llegada es siempre pedido + 20 + ruta (9 min a 2 km), salga cuando salga el repartidor.
    expect(estimateDelivery(base, T0 + 4 * 60000)!.minutesLeft).toBe(25);
  });
  it('entregado o cancelado', () => {
    expect(estimateDelivery({ createdAt: '', status: 'delivered', delivery } as never, T0)!.phase).toBe('arrived');
    expect(estimateDelivery({ createdAt: '', status: 'cancelled', delivery } as never, T0)).toBeNull();
  });
  it('la curva empieza y termina en los puntos', () => {
    const c = routeCurve({ lat: 1, lng: 1 }, { lat: 2, lng: 3 });
    expect(c[0]).toEqual({ lat: 1, lng: 1 });
    expect(c[c.length - 1].lat).toBeCloseTo(2);
    expect(pointAt(c, 0)).toEqual(c[0]);
    expect(pointAt(c, 1).lng).toBeCloseTo(3);
  });
  it('horas de cada paso y reloj', () => {
    const t = stepTimes({ createdAt: 'a', preparingAt: 'b', status: 'preparing' }, ['received', 'preparing', 'on_the_way', 'delivered']);
    expect(t.map((s) => s.at)).toEqual(['a', 'b', undefined, undefined]);
    expect(clockLabel('2026-12-21T21:05:00Z')).toBe('3:05 pm');
    expect(clockLabel('2026-12-21T06:00:00Z')).toBe('12:00 am');
  });
});
