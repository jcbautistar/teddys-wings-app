import { describe, expect, it } from 'vitest';

import { deliveryMessage, validateCheckout, type CheckoutForm } from './checkout';
import { phoneDisplay } from './config';
import { checkDelivery } from './delivery';
import { applyCoupon, SAMPLE_COUPONS } from './coupons';
import { closedMessage, formatMinutes, isOpenAt } from './hours';
import { computeTotals, isActive, nextOrderNumber, nextStatus, ORDER_FLOW, statusLabel } from './orders';

const center = { lat: 19.1793996, lng: -99.600025 };
const schedule = { utcOffsetHours: -6, openMinutes: 15 * 60, closeMinutes: 22 * 60 + 30, closedWeekdays: [1] };
// Hora del centro de México = UTC-6. 21:00Z = 15:00 local.
const at = (utcHour: number, utcMin = 0) => new Date(Date.UTC(2026, 10, 26, utcHour, utcMin));

describe('días de servicio: martes a domingo', () => {
  // Hora local = UTC-6. 2026-11-30 es lunes, 2026-11-29 domingo, 2026-12-01 martes.
  const local = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(Date.UTC(y, mo - 1, d, h + 6, mi));
  it('los lunes están cerrados aunque sea la hora de servicio', () => {
    expect(isOpenAt(local(2026, 11, 30, 18), schedule)).toBe(false);
    expect(isOpenAt(local(2026, 12, 1, 18), schedule)).toBe(true);
    expect(isOpenAt(local(2026, 11, 29, 18), schedule)).toBe(true);
  });
  it('mensajes según el día', () => {
    expect(closedMessage(local(2026, 11, 30, 18), schedule)).toBe('Hoy descansamos. Abrimos mañana a las 3:00 pm.');
    expect(closedMessage(local(2026, 11, 29, 23), schedule)).toBe('Estamos cerrados. Abrimos el martes a las 3:00 pm.');
    expect(closedMessage(local(2026, 12, 1, 10), schedule)).toBe('Estamos cerrados. Abrimos hoy a las 3:00 pm.');
    expect(closedMessage(local(2026, 12, 1, 23), schedule)).toBe('Estamos cerrados. Abrimos mañana a las 3:00 pm.');
  });
});

describe('horario 3:00 pm a 10:30 pm', () => {
  it('abre a las 3:00 pm y cierra a las 10:30 pm', () => {
    expect(isOpenAt(at(20, 59), schedule)).toBe(false); // 2:59 pm
    expect(isOpenAt(at(21, 0), schedule)).toBe(true); // 3:00 pm
    expect(isOpenAt(new Date(Date.UTC(2026, 10, 27, 4, 29)), schedule)).toBe(true); // 10:29 pm del 26
    expect(isOpenAt(new Date(Date.UTC(2026, 10, 27, 4, 30)), schedule)).toBe(false); // 10:30 pm
  });
  it('mensajes y formato', () => {
    expect(formatMinutes(15 * 60)).toBe('3:00 pm');
    expect(formatMinutes(22 * 60 + 30)).toBe('10:30 pm');
    expect(formatMinutes(0)).toBe('12:00 am');
    expect(closedMessage(at(16), schedule)).toBe('Estamos cerrados. Abrimos hoy a las 3:00 pm.'); // 10 am
    expect(closedMessage(new Date(Date.UTC(2026, 10, 27, 5, 0)), schedule)).toBe('Estamos cerrados. Abrimos mañana a las 3:00 pm.'); // 11 pm
  });
});

describe('cupones', () => {
  const now = new Date('2026-11-26T12:00:00Z');
  it('porcentaje, redondeando hacia abajo', () => {
    const r = applyCoupon(' prueba10 ', 159, SAMPLE_COUPONS, now);
    expect(r.ok && r.discount).toBe(15);
  });
  it('monto fijo con mínimo', () => {
    expect(applyCoupon('TEDDY20', 100, SAMPLE_COUPONS, now)).toEqual({
      ok: false,
      reason: 'Este cupón pide un pedido de al menos $120.',
    });
    const r = applyCoupon('TEDDY20', 120, SAMPLE_COUPONS, now);
    expect(r.ok && r.discount).toBe(20);
  });
  it('vencido, inexistente, vacío y desactivado', () => {
    expect(applyCoupon('VENCIDO', 200, SAMPLE_COUPONS, now)).toEqual({ ok: false, reason: 'Ese cupón ya venció.' });
    expect(applyCoupon('NOEXISTE', 200, SAMPLE_COUPONS, now).ok).toBe(false);
    expect(applyCoupon('', 200, SAMPLE_COUPONS, now)).toEqual({ ok: false, reason: 'Escribe tu código.' });
    const off = [{ ...SAMPLE_COUPONS[0], active: false }];
    expect(applyCoupon('PRUEBA10', 200, off, now).ok).toBe(false);
  });
  it('el descuento nunca pasa del subtotal', () => {
    const big = [{ code: 'GRANDE', description: '', type: 'fixed' as const, value: 500, active: true }];
    const r = applyCoupon('GRANDE', 79, big, now);
    expect(r.ok && r.discount).toBe(79);
  });
});

describe('pedidos', () => {
  it('totales y puntos sobre lo que realmente se paga en comida', () => {
    expect(computeTotals(200, 20, 0)).toEqual({ total: 180, pointsEarned: 180 });
    expect(computeTotals(79, 100, 0)).toEqual({ total: 0, pointsEarned: 0 });
  });
  it('flujo de estados distinto para pickup y delivery', () => {
    expect(ORDER_FLOW.pickup).toContain('ready');
    expect(ORDER_FLOW.delivery).toContain('on_the_way');
    expect(nextStatus('pickup', 'preparing')).toBe('ready');
    expect(nextStatus('delivery', 'preparing')).toBe('on_the_way');
    expect(nextStatus('delivery', 'delivered')).toBeNull();
    expect(statusLabel('ready', 'pickup')).toBe('Listo para recoger');
    expect(isActive({ status: 'on_the_way' })).toBe(true);
    expect(isActive({ status: 'delivered' })).toBe(false);
  });
  it('numera los pedidos desde TW-101', () => {
    expect(nextOrderNumber([])).toBe('TW-101');
    expect(nextOrderNumber([{ number: 'TW-101' }, { number: 'TW-107' }])).toBe('TW-108');
  });
});

describe('validación del checkout', () => {
  const base: CheckoutForm = {
    mode: 'delivery',
    name: 'Ana',
    phone: '722 123 4567',
    street: 'Av. Calimaya 20',
    colonia: 'Las Torres',
    references: '',
    point: { lat: center.lat + 0.009, lng: center.lng },
  };
  it('delivery válido dentro de la zona', () => {
    expect(validateCheckout(base, center, 2)).toEqual({});
    // pedido mínimo para domicilio
    expect(validateCheckout(base, center, 2, { minOrder: 99, shortfall: 0 })).toEqual({});
    expect(validateCheckout(base, center, 2, { minOrder: 99, shortfall: 61 }).minimum).toContain('$61');
  });
  it('delivery sin ubicación o fuera de zona', () => {
    expect(validateCheckout({ ...base, point: null }, center, 2).point).toBeDefined();
    expect(validateCheckout({ ...base, point: { lat: center.lat + 0.03, lng: center.lng } }, center, 2).point).toContain('fuera de la zona');
  });
  it('pickup no pide dirección ni ubicación, pero sí nombre y celular', () => {
    const pickup = { ...base, mode: 'pickup' as const, street: '', colonia: '', point: null };
    expect(validateCheckout(pickup, center, 2)).toEqual({});
    expect(validateCheckout({ ...pickup, phone: '123' }, center, 2).phone).toBeDefined();
    expect(validateCheckout({ ...pickup, name: '' }, center, 2).name).toBeDefined();
  });
  it('mensajes de entrega', () => {
    const inside = checkDelivery({ lat: center.lat + 0.009, lng: center.lng }, center, 2);
    expect(deliveryMessage(inside, 2)).toBe('¡Sí llegamos! Estás a 1.0 km. El envío es gratis.');
    const outside = checkDelivery({ lat: center.lat + 0.03, lng: center.lng }, center, 2);
    expect(deliveryMessage(outside, 2)).toContain('fuera de nuestra zona de entrega (2 km)');
  });
});

describe('formato de teléfono', () => {
  it('2-4-4 para 55/56/33/81 y 3-3-4 para el resto', () => {
    expect(phoneDisplay('5659281030')).toBe('56 5928 1030');
    expect(phoneDisplay('7221234567')).toBe('722 123 4567');
    expect(phoneDisplay('123')).toBe('123');
  });
});
