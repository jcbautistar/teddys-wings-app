import { describe, expect, it } from 'vitest';

import { branchesByDistance, detectBranch, formatDistance } from './branches';
import { AUTO_BRANCH_KM, BRANCHES } from './config';
import { isOpenAt } from './hours';
import { verifyHandoff } from './orders';
import {
  cashPending,
  cashSuggestions,
  changeDue,
  isCash,
  parseCashAmount,
  paymentOf,
  validateCashChangeFor,
  canCollectCash,
  canSwitchToCash,
  cashInstruction,
} from './payment';

describe('pago en efectivo', () => {
  it('lee el monto con el que va a pagar, aunque traiga signo o comas', () => {
    expect(parseCashAmount('500')).toBe(500);
    expect(parseCashAmount('$ 1,000')).toBe(1000);
    expect(parseCashAmount('')).toBeNull();
    expect(parseCashAmount('abc')).toBeNull();
    expect(parseCashAmount('0')).toBeNull();
  });

  it('"con cuánto pagas" es opcional, pero no puede ser menos que el total', () => {
    expect(validateCashChangeFor(350, '')).toBeNull();
    expect(validateCashChangeFor(350, '350')).toBeNull();
    expect(validateCashChangeFor(350, '1000')).toBeNull();
    expect(validateCashChangeFor(350, '2000')).toMatch(/No tenemos cambio/);
    expect(validateCashChangeFor(1200, '1200')).toBeNull();
    expect(validateCashChangeFor(350, '500')).toBeNull();
    expect(validateCashChangeFor(350, '300')).toMatch(/al menos el total/);
    expect(validateCashChangeFor(350, 'xx')).toMatch(/solo números/);
  });

  it('calcula el cambio que lleva el repartidor', () => {
    expect(changeDue(350, 500)).toBe(150);
    expect(changeDue(350, 350)).toBe(0);
    expect(changeDue(350, undefined)).toBe(0);
  });

  it('sugiere billetes que alcancen, máximo 3', () => {
    expect(cashSuggestions(90)).toEqual([100, 200, 500]);
    expect(cashSuggestions(350)).toEqual([500, 1000]);
    expect(cashSuggestions(950)).toEqual([1000]);
    expect(cashSuggestions(2500)).toEqual([]);
  });

  it('los pedidos viejos sin método de pago cuentan como tarjeta', () => {
    expect(paymentOf({})).toBe('card');
    expect(isCash({})).toBe(false);
    expect(cashPending({})).toBe(false);
    expect(cashPending({ paymentMethod: 'cash' })).toBe(true);
    expect(cashPending({ paymentMethod: 'cash', cashReceivedAt: '2026-11-30T21:00:00Z' })).toBe(false);
  });

  it('quién puede cobrar el efectivo: dueño, encargado y repartidor (la cocina no)', () => {
    expect(canCollectCash('owner')).toBe(true);
    expect(canCollectCash('manager')).toBe(true);
    expect(canCollectCash('driver')).toBe(true);
    expect(canCollectCash('kitchen')).toBe(false);
    expect(canCollectCash(undefined)).toBe(false);
  });

  it('en efectivo SIEMPRE se pide primero el código; con el código bueno se pasa a cobrar y ya cobrado se entrega', () => {
    const base = { status: 'on_the_way' as const, handoffCode: '0472', paymentMethod: 'cash' as const };
    // código malo: nunca se llega al cobro
    expect(verifyHandoff(base, '0473')).toBe('wrong');
    expect(verifyHandoff(base, '')).toBe('wrong');
    expect(verifyHandoff(base, '0473', true)).toBe('wrong');
    // código bueno: todavía no se entrega, ahora se cobra
    expect(verifyHandoff(base, '0472')).toBe('cash_pending');
    // código bueno + efectivo recibido: entregado
    expect(verifyHandoff(base, '0472', true)).toBe('ok');
    // si el cobro ya estaba marcado, el código basta
    expect(verifyHandoff({ ...base, cashReceivedAt: '2026-11-30T21:00:00Z' }, '0472')).toBe('ok');
    expect(verifyHandoff({ ...base, cashReceivedAt: '2026-11-30T21:00:00Z' }, '0473')).toBe('wrong');
    // con tarjeta no cambia nada, aunque se mande "efectivo recibido"
    expect(verifyHandoff({ status: 'on_the_way', handoffCode: '0472', paymentMethod: 'card' }, '0472')).toBe('ok');
    expect(verifyHandoff({ status: 'on_the_way', handoffCode: '0472', paymentMethod: 'card' }, '0472', true)).toBe('ok');
    // antes de estar listo o ya cerrado no se cobra ni se entrega
    expect(verifyHandoff({ ...base, status: 'preparing' }, '0472')).toBe('not_ready');
    expect(verifyHandoff({ ...base, status: 'delivered' }, '0472')).toBe('closed');
  });
});

describe('elegir sucursal por ubicación', () => {
  const CALIMAYA = { lat: 19.1793996, lng: -99.600025 };
  const SFR = { lat: 21.0287, lng: -101.8579 };
  const LEON_CENTRO = { lat: 21.1236, lng: -101.6819 };
  const CDMX = { lat: 19.4326, lng: -99.1332 };
  const TOLUCA = { lat: 19.2826, lng: -99.6557 };
  const METEPEC = { lat: 19.2527, lng: -99.6044 };

  it('las coordenadas de la sucursal de Guanajuato son las que dio el dueño (21°02\'10.7"N 101°51\'13.4"W)', () => {
    const sfr = BRANCHES.find((b) => b.id === 'sfr')!;
    expect(sfr.location.lat).toBeCloseTo(SFR.lat, 5);
    expect(sfr.location.lng).toBeCloseTo(SFR.lng, 5);
    expect(sfr.delivery.radiusKm).toBe(3);
  });

  it('cada sucursal tiene id único y datos completos para pedir', () => {
    expect(new Set(BRANCHES.map((b) => b.id)).size).toBe(BRANCHES.length);
    for (const b of BRANCHES) {
      expect(b.delivery.radiusKm).toBeGreaterThan(0);
      expect(typeof isOpenAt(new Date(), b.schedule)).toBe('boolean');
    }
  });

  it('el radio automático es de 10 km', () => {
    expect(AUTO_BRANCH_KM).toBe(10);
  });

  it('en Calimaya o a menos de 10 km (Metepec, ~8 km) se elige Calimaya sola', () => {
    const here = detectBranch(CALIMAYA, BRANCHES, AUTO_BRANCH_KM);
    expect(here.kind).toBe('near');
    if (here.kind === 'near') expect(here.branch.id).toBe('calimaya');
    const metepec = detectBranch(METEPEC, BRANCHES, AUTO_BRANCH_KM);
    expect(metepec.kind).toBe('near');
    if (metepec.kind === 'near') expect(metepec.branch.id).toBe('calimaya');
  });

  it('pasando los 10 km (Toluca, ~13 km) ya no se elige sola: se pide elegir a mano', () => {
    const toluca = detectBranch(TOLUCA, BRANCHES, AUTO_BRANCH_KM);
    expect(toluca.kind).toBe('far');
    if (toluca.kind === 'far') {
      expect(toluca.nearest?.id).toBe('calimaya');
      expect(toluca.distanceKm).toBeGreaterThan(10);
    }
  });

  it('lejos de todas (CDMX está a ~56 km) pide elegir a mano y dice cuál es la más cercana', () => {
    const r = detectBranch(CDMX, BRANCHES, AUTO_BRANCH_KM);
    expect(r.kind).toBe('far');
    if (r.kind === 'far') {
      expect(r.nearest?.id).toBe('calimaya');
      expect(r.distanceKm).toBeGreaterThan(50);
    }
  });

  it('cerca de una sucursal que aún no abre, avisa que viene pronto y no la elige', () => {
    const r = detectBranch(SFR, BRANCHES, AUTO_BRANCH_KM);
    expect(r.kind).toBe('soon');
    if (r.kind === 'soon') expect(r.branch.id).toBe('sfr');
  });

  it('cuando esa sucursal abra, se elige sola', () => {
    const opened = BRANCHES.map((b) => (b.id === 'sfr' ? { ...b, comingSoon: false } : b));
    const r = detectBranch(SFR, opened, AUTO_BRANCH_KM);
    expect(r.kind).toBe('near');
    if (r.kind === 'near') expect(r.branch.id).toBe('sfr');
  });

  it('la sucursal está en San Francisco del Rincón: el centro de León (~20 km) queda fuera del radio, aun abierta', () => {
    const [first] = branchesByDistance(LEON_CENTRO, BRANCHES.filter((b) => b.id === 'sfr'));
    expect(first.distanceKm).toBeGreaterThan(20);
    const opened = BRANCHES.map((b) => ({ ...b, comingSoon: false }));
    expect(detectBranch(LEON_CENTRO, BRANCHES, AUTO_BRANCH_KM).kind).toBe('far');
    expect(detectBranch(LEON_CENTRO, opened, AUTO_BRANCH_KM).kind).toBe('far');
  });

  it('ordena de la más cercana a la más lejana', () => {
    expect(branchesByDistance(SFR, BRANCHES).map((d) => d.branch.id)).toEqual(['sfr', 'calimaya']);
    expect(branchesByDistance(CALIMAYA, BRANCHES).map((d) => d.branch.id)).toEqual(['calimaya', 'sfr']);
  });

  it('muestra la distancia legible', () => {
    expect(formatDistance(0.4)).toBe('400 m');
    expect(formatDistance(3.26)).toBe('3.3 km');
    expect(formatDistance(56.5)).toBe('57 km');
  });
});

describe('de tarjeta a efectivo', () => {
  const now = new Date('2026-12-02T20:00:00Z').getTime();
  const at = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();

  it('una tarjeta sin pagar, rechazada o vencida y reciente se puede pasar a efectivo', () => {
    for (const paymentState of ['pending', 'failed', 'expired']) {
      expect(canSwitchToCash({ paymentMethod: 'card', paymentState, createdAt: at(10) }, now)).toBe(true);
    }
  });

  it('no se puede si ya se pagó, si ya es efectivo o si pasó demasiado tiempo', () => {
    expect(canSwitchToCash({ paymentMethod: 'card', paymentState: 'paid', createdAt: at(10) }, now)).toBe(false);
    expect(canSwitchToCash({ paymentMethod: 'cash', paymentState: 'on_delivery', createdAt: at(10) }, now)).toBe(false);
    expect(canSwitchToCash({ paymentMethod: 'card', paymentState: 'pending', createdAt: at(181) }, now)).toBe(false);
    expect(canSwitchToCash({ paymentMethod: 'card', paymentState: 'pending', createdAt: 'basura' }, now)).toBe(false);
  });

  it('la indicación de efectivo es clara y cambia según el modo (sin repetirse)', () => {
    const d = cashInstruction('delivery');
    const p = cashInstruction('pickup');
    expect(d).toContain('repartidor');
    expect(p).toContain('sucursal');
    for (const t of [d, p]) {
      expect(t).toContain('código de 4 dígitos');
      expect(t.toLowerCase().split('efectivo').length - 1).toBe(1); // "efectivo" aparece una sola vez
      expect(t).not.toMatch(/listo/i);
    }
  });
});
