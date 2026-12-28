import { describe, expect, it } from 'vitest';

import { driverNextStep, driverStatusText, driverStepFromRpc } from './drivers';
import { cleanSearch, dayLabel, dayRange, groupByCustomer, localDay, momentLabel, spentIn, type HistoryOrder } from './history';
import { waitingDriver } from './kitchen';
import { staffTabFromData } from './push';
import { shoppingFromRow, shoppingText, splitShopping, validateDraft } from './shopping';

describe('pasos del repartidor', () => {
  const driver = { id: 'd1' };
  it('tomar → salir → llegar → código', () => {
    expect(driverNextStep({ status: 'received' })).toBe('take');
    expect(driverNextStep({ status: 'received', driver })).toBeNull(); // ya es suyo; falta que la cocina lo empiece
    expect(driverNextStep({ status: 'preparing', driver })).toBe('go');
    expect(driverNextStep({ status: 'on_the_way', driver })).toBe('arrived');
    expect(driverNextStep({ status: 'on_the_way', driver, driverArrivedAt: 'x' })).toBeNull(); // ahora va el código
    expect(driverNextStep({ status: 'delivered', driver })).toBeNull();
  });
  it('dice cómo va y entiende las respuestas del servidor', () => {
    expect(driverStatusText({ status: 'preparing', kitchenReadyAt: 'x' })).toContain('pasa por él');
    expect(driverStepFromRpc('taken')).toBe('taken');
    expect(driverStepFromRpc(undefined)).toBe('denied');
  });
  it('la cocina espera al repartidor solo a domicilio', () => {
    expect(waitingDriver({ mode: 'delivery', status: 'preparing', kitchenReadyAt: 'x' })).toBe(true);
    expect(waitingDriver({ mode: 'delivery', status: 'on_the_way', kitchenReadyAt: 'x' })).toBe(false);
  });
});

describe('historial de clientes', () => {
  const o = (id: string, customerId: string, createdAt: string, total: number, status = 'delivered') =>
    ({ id, customerId, createdAt, total, status, contact: { name: `N ${id}`, phone: '7220000000' } }) as unknown as HistoryOrder;
  it('el día es el local, no el de Londres', () => {
    const night = Date.parse('2026-12-28T02:18:00Z'); // 27 dic, 8:18 pm
    const day = localDay(night, -6);
    expect(dayRange(day, -6)).toEqual({ from: '2026-12-27T06:00:00.000Z', to: '2026-12-28T06:00:00.000Z' });
    expect(dayLabel(day, day)).toBe('Hoy');
    expect(dayLabel(day - 1, day)).toBe('Ayer');
    expect(dayLabel(day - 2, day)).toBe('viernes 25 dic');
    expect(momentLabel('2026-12-28T02:18:00Z', -6)).toBe('27 dic · 8:18 pm');
  });
  it('agrupa por cliente, el más reciente arriba, sin sumar cancelados', () => {
    const g = groupByCustomer([o('1', 'a', '2026-12-27T20:00:00Z', 100), o('2', 'b', '2026-12-27T21:00:00Z', 50), o('3', 'a', '2026-12-27T22:00:00Z', 70, 'cancelled')]);
    expect(g.map((x) => [x.customerId, x.orders.length, x.spent])).toEqual([['a', 2, 100], ['b', 1, 50]]);
    expect(g[0].name).toBe('N 3');
    expect(spentIn([])).toBe(0);
  });
  it('la búsqueda no puede romper el filtro', () => {
    expect(cleanSearch(' José,*(x).or ')).toBe('José x or');
  });
});

describe('lista de compras', () => {
  const row = (id: string, urgency: string, done: string | null = null) => shoppingFromRow({ id, name: `Art ${id}`, qty: id === '1' ? '2 kg' : null, urgency, created_by_name: 'Ana', created_at: `2026-12-27T0${id}:00:00Z`, done_at: done });
  it('separa urgente, 3 días y comprado, y arma el texto para compartir', () => {
    const items = [row('3', 'urgent'), row('1', 'urgent'), row('2', 'days3'), row('4', 'days3', '2026-12-27T10:00:00Z')];
    const s = splitShopping(items);
    expect([s.urgent.map((i) => i.id), s.days3.map((i) => i.id), s.done.map((i) => i.id)]).toEqual([['1', '3'], ['2'], ['4']]);
    expect(shoppingText('Calimaya', items)).toBe('Lista de compras · Calimaya\n\nURGENTE\n• Art 1 (2 kg)\n• Art 3\n\nPRÓXIMOS 3 DÍAS\n• Art 2');
  });
  it('valida lo que se escribe', () => {
    expect(validateDraft({ name: ' ', qty: '', urgency: 'urgent' })).toBe('Escribe qué falta.');
    expect(validateDraft({ name: 'Pan', qty: '', urgency: 'urgent' })).toBeNull();
  });
});

it('cada aviso abre su pestaña', () => {
  expect(staffTabFromData({ kind: 'kitchen' })).toBe('kitchen');
  expect(staffTabFromData({ kind: 'driver' })).toBe('deliveries');
  expect(staffTabFromData({ orderId: 'x' })).toBeNull();
});
