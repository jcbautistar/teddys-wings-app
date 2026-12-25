import { describe, expect, it } from 'vitest';

import { SAMPLE_COUPONS, type Coupon } from './coupons';
import { BRANCHES } from './config';
import { PRODUCTS_BY_ID } from './menu-data';
import { unitPrice } from './options';
import { REWARD_CATALOG } from './rewards';
import { buildOrder, findOrderableBranch, parsePlaceRequest, type PlaceContext, type PlaceRequest } from './place-order';

// Martes 2026-12-01 18:00 hora de México (abierto) y lunes 2026-11-30 18:00 (descansan).
const OPEN = new Date('2026-12-01T18:00:00-06:00');
const MONDAY = new Date('2026-11-30T18:00:00-06:00');
const CENTER = BRANCHES[0].delivery.center;

const ctx = (over: Partial<PlaceContext> = {}): PlaceContext => ({
  now: OPEN,
  testMode: false,
  soldOut: [],
  pointsBalance: 0,
  coupons: [],
  rewards: REWARD_CATALOG,
  pointsPer10: 10,
  testPaymentRef: 'TEST-ABC123',
  ...over,
});

const base = (over: Partial<PlaceRequest> = {}): PlaceRequest => ({
  clientRef: 'ref-12345678',
  branchId: 'calimaya',
  mode: 'pickup',
  lines: [{ productId: 'teddy-burger', selection: {}, quantity: 1 }],
  contact: { name: 'Mario Prueba', phone: '7221234567' },
  payment: { method: 'cash' },
  ...over,
});

const BURGER_X2 = [{ productId: 'teddy-burger', selection: {}, quantity: 2 }]; // $158

const ok = (r: ReturnType<typeof buildOrder>) => {
  if (!r.ok) throw new Error(`esperaba éxito: ${r.code} ${r.message}`);
  return r;
};

describe('parsePlaceRequest: lo que llega de la app', () => {
  const good = {
    clientRef: 'ref-12345678',
    branchId: 'calimaya',
    mode: 'pickup',
    lines: [{ productId: 'teddy-burger', selection: { carne: ['doble'] }, quantity: 2, note: ' sin jitomate ' }],
    contact: { name: ' Mario ', phone: '+52 722 123 4567' },
    payment: { method: 'cash', cashChangeFor: 500 },
  };

  it('acepta un pedido bien formado y limpia los datos', () => {
    const r = parsePlaceRequest(good);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.request.contact).toEqual({ name: 'Mario', phone: '7221234567' });
      expect(r.request.lines[0].note).toBe('sin jitomate');
      expect(r.request.payment.cashChangeFor).toBe(500);
    }
  });

  it.each([
    ['no es un objeto', 'hola'],
    ['sin clientRef', { ...good, clientRef: undefined }],
    ['clientRef corto', { ...good, clientRef: 'abc' }],
    ['modo raro', { ...good, mode: 'volando' }],
    ['carrito vacío', { ...good, lines: [] }],
    ['cantidad 0', { ...good, lines: [{ productId: 'teddy-burger', selection: {}, quantity: 0 }] }],
    ['cantidad con decimales', { ...good, lines: [{ productId: 'teddy-burger', selection: {}, quantity: 1.5 }] }],
    ['cantidad enorme', { ...good, lines: [{ productId: 'teddy-burger', selection: {}, quantity: 999 }] }],
    ['nombre muy corto', { ...good, contact: { name: 'A', phone: '7221234567' } }],
    ['celular inválido', { ...good, contact: { name: 'Mario', phone: '123' } }],
    ['sin forma de pago', { ...good, payment: {} }],
    ['pago en efectivo negativo', { ...good, payment: { method: 'cash', cashChangeFor: -5 } }],
    ['selección que no es lista', { ...good, lines: [{ productId: 'teddy-burger', selection: { carne: 'doble' }, quantity: 1 }] }],
    ['domicilio sin dirección', { ...good, mode: 'delivery' }],
    [
      'domicilio con ubicación inventada',
      { ...good, mode: 'delivery', delivery: { street: 'Calle 1', colonia: 'Centro', point: { lat: 'x', lng: 1 } } },
    ],
  ])('rechaza: %s', (_label, body) => {
    expect(parsePlaceRequest(body).ok).toBe(false);
  });

  it('el límite de piezas por pedido evita pedidos absurdos', () => {
    const lines = Array.from({ length: 4 }, () => ({ productId: 'teddy-burger', selection: {}, quantity: 20 }));
    expect(parsePlaceRequest({ ...good, lines }).ok).toBe(false);
  });
});

describe('buildOrder: el servidor calcula todo', () => {
  it('recalcula el precio con las reglas del menú (la app no manda precios)', () => {
    const selection = { carne: ['doble'], combo: ['combo'], bebida: ['soda-sprite'] };
    const r = ok(buildOrder(base({ lines: [{ productId: 'teddy-burger', selection, quantity: 2 }] }), ctx()));
    const unit = unitPrice(PRODUCTS_BY_ID['teddy-burger'], selection);
    expect(r.record.subtotal).toBe(unit * 2);
    expect(r.record.total).toBe(unit * 2);
    expect(r.record.pointsEarned).toBe(unit * 2); // 10 puntos por cada $10
    expect(r.record.lines[0].unitPrice).toBe(unit);
    expect(r.record.branchId).toBe('calimaya');
  });

  it('quita opciones inventadas en vez de cobrarlas raro', () => {
    const r = ok(buildOrder(base({ lines: [{ productId: 'teddy-burger', selection: { regalo: ['gratis'] }, quantity: 1 }] }), ctx()));
    expect(r.record.total).toBe(79);
  });

  it('un producto que no existe se rechaza', () => {
    const r = buildOrder(base({ lines: [{ productId: 'pizza', selection: {}, quantity: 1 }] }), ctx());
    expect(r).toMatchObject({ ok: false, code: 'product' });
  });

  it('no deja saltarse una opción obligatoria (alitas sin tamaño no salen gratis)', () => {
    const r = buildOrder(base({ lines: [{ productId: 'alitas-boneless', selection: {}, quantity: 1 }] }), ctx());
    expect(r).toMatchObject({ ok: false, code: 'selection' });
    const withSize = buildOrder(
      base({ lines: [{ productId: 'alitas-boneless', selection: { tipo: ['alitas'], tamano: ['p12'], salsas: ['diablo'] }, quantity: 1 }] }),
      ctx(),
    );
    // si "diablo" existe como salsa, el pedido es válido; si no, es un error de selección, nunca un precio menor
    if (withSize.ok) expect(withSize.record.total).toBeGreaterThanOrEqual(179);
  });

  it('respeta lo agotado de esa sucursal', () => {
    const r = buildOrder(base(), ctx({ soldOut: ['teddy-burger'] }));
    expect(r).toMatchObject({ ok: false, code: 'sold_out' });
  });

  it('fuera de horario no se puede pedir (el lunes descansan), salvo en modo de prueba', () => {
    expect(buildOrder(base(), ctx({ now: MONDAY }))).toMatchObject({ ok: false, code: 'closed' });
    expect(buildOrder(base(), ctx({ now: MONDAY, testMode: true })).ok).toBe(true);
  });

  it('la cuenta de revisión de la App Store puede pedir fuera de horario, pero el pago con tarjeta simulada sigue cerrado', () => {
    expect(buildOrder(base(), ctx({ now: MONDAY, hoursOverride: true })).ok).toBe(true);
    expect(buildOrder(base({ branchId: 'sfr' }), ctx({ now: MONDAY, hoursOverride: true }))).toMatchObject({ ok: false, code: 'branch' });
    const card = buildOrder(base({ payment: { method: 'card' } }), ctx({ now: MONDAY, hoursOverride: true, cardProvider: 'simulated' }));
    expect(card).toMatchObject({ ok: false, code: 'card_unavailable' });
  });

  it('una sucursal que aún no abre o que no existe se rechaza', () => {
    expect(buildOrder(base({ branchId: 'sfr' }), ctx())).toMatchObject({ ok: false, code: 'branch' });
    expect(buildOrder(base({ branchId: 'nadie' }), ctx())).toMatchObject({ ok: false, code: 'branch' });
    expect(findOrderableBranch('calimaya')?.id).toBe('calimaya');
  });

  describe('domicilio', () => {
    const delivery = (point: { lat: number; lng: number }) => ({
      street: 'Av. Hidalgo 12',
      colonia: 'Centro',
      point,
      access: { community: 'Las Torres', method: 'meet_at_gate' as const },
    });

    it('dentro de 2 km: envío gratis y se guarda la distancia', () => {
      const r = ok(buildOrder(base({ mode: 'delivery', lines: BURGER_X2, delivery: delivery({ lat: CENTER.lat + 0.01, lng: CENTER.lng }) }), ctx()));
      expect(r.record.deliveryFee).toBe(0);
      expect(r.record.delivery?.distanceKm).toBeGreaterThan(1);
      expect(r.record.delivery?.distanceKm).toBeLessThanOrEqual(2);
      expect(r.record.delivery?.access?.community).toBe('Las Torres');
    });

    it('el pin marcado a mano en el mapa se guarda; una dirección sin pin no lo trae (el repartidor sabe qué tan exacto es)', () => {
      const point = { lat: CENTER.lat + 0.01, lng: CENTER.lng };
      const raw = (extra: Record<string, unknown>) => ({
        ...base({ mode: 'delivery', lines: BURGER_X2 }),
        delivery: { ...delivery(point), ...extra },
      });
      const pinned = parsePlaceRequest(raw({ pinned: true }));
      const loose = parsePlaceRequest(raw({}));
      const fake = parsePlaceRequest(raw({ pinned: 'sí' })); // solo vale el booleano true
      if (!pinned.ok || !loose.ok || !fake.ok) throw new Error('debían ser válidos');
      expect(pinned.request.delivery?.pinned).toBe(true);
      expect(loose.request.delivery?.pinned).toBeUndefined();
      expect(fake.request.delivery?.pinned).toBeUndefined();
      expect(ok(buildOrder(pinned.request, ctx())).record.delivery?.pinned).toBe(true);
      expect(ok(buildOrder(loose.request, ctx())).record.delivery?.pinned).toBeUndefined();
    });

    it('pedido mínimo de $100 de comida para domicilio: una sola Coca se rechaza, a recoger sí', () => {
      const near = delivery({ lat: CENTER.lat + 0.01, lng: CENTER.lng });
      const coca = [{ productId: 'soda-coca-cola', selection: {}, quantity: 1 }]; // $38
      const r = buildOrder(base({ mode: 'delivery', lines: coca, delivery: near }), ctx());
      expect(r).toMatchObject({ ok: false, code: 'delivery_min' });
      if (!r.ok) expect(r.message).toContain('$62'); // le faltan $62 para llegar a $100
      ok(buildOrder(base({ mode: 'pickup', lines: coca }), ctx())); // recoger no tiene mínimo
    });

    it('el mínimo se cuenta con lo que paga: $107 pasa; $99 y un cupón que lo baje no', () => {
      const near = delivery({ lat: CENTER.lat + 0.01, lng: CENTER.lng });
      const sobra = [
        { productId: 'soda-coca-cola', selection: {}, quantity: 1 }, // 38
        { productId: 'tiramisu', selection: {}, quantity: 1 }, // 69 → 107
      ];
      ok(buildOrder(base({ mode: 'delivery', lines: sobra, delivery: near }), ctx()));
      const burger99 = [{ productId: 'aloha-burger', selection: {}, quantity: 1 }]; // $99
      expect(buildOrder(base({ mode: 'delivery', lines: burger99, delivery: near }), ctx())).toMatchObject({ ok: false, code: 'delivery_min' });
      const conCupon = buildOrder(base({ mode: 'delivery', lines: sobra, delivery: near, couponCode: 'PRUEBA10' }), ctx({ coupons: SAMPLE_COUPONS }));
      expect(conCupon).toMatchObject({ ok: false, code: 'delivery_min' }); // 107 − 10 = 97
    });

    it('la base decide si una sucursal ya abrió: San Francisco activa acepta pedidos; apagada, no', () => {
      const req = base({ branchId: 'sfr', mode: 'pickup' });
      expect(buildOrder(req, ctx())).toMatchObject({ ok: false, code: 'branch' });
      expect(buildOrder(req, ctx({ branchActive: false }))).toMatchObject({ ok: false, code: 'branch' });
      ok(buildOrder(req, ctx({ branchActive: true })));
    });

    it('fuera de la zona se rechaza aunque la app diga que sí', () => {
      const r = buildOrder(base({ mode: 'delivery', delivery: delivery({ lat: CENTER.lat + 0.1, lng: CENTER.lng }) }), ctx());
      expect(r).toMatchObject({ ok: false, code: 'zone' });
    });
  });

  describe('cupones y puntos', () => {
    it('aplica un cupón válido y rechaza uno inventado', () => {
      const r = ok(buildOrder(base({ couponCode: 'prueba10' }), ctx({ coupons: SAMPLE_COUPONS })));
      expect(r.record.couponCode).toBe('PRUEBA10');
      expect(r.record.discount).toBe(7);
      expect(r.record.total).toBe(72);
      expect(buildOrder(base({ couponCode: 'GRATIS100' }), ctx({ coupons: SAMPLE_COUPONS }))).toMatchObject({ ok: false, code: 'coupon' });
      // sin cupones vigentes en el servidor, ningún código sirve
      expect(buildOrder(base({ couponCode: 'PRUEBA10' }), ctx())).toMatchObject({ ok: false, code: 'coupon' });
    });

    it('un canje agrega la línea gratis y guarda cuántos puntos cuesta', () => {
      const r = ok(buildOrder(base({ reward: { id: 'papas' } }), ctx({ pointsBalance: 1000 })));
      expect(r.record.reward).toEqual({ id: 'papas', name: 'Papas a la francesa 200 g', points: 900 });
      const free = r.record.lines.find((l) => l.isReward);
      expect(free?.unitPrice).toBe(0);
      expect(r.record.total).toBe(79);
    });

    it('sin puntos suficientes, o con una recompensa a medias, se rechaza', () => {
      expect(buildOrder(base({ reward: { id: 'papas' } }), ctx({ pointsBalance: 100 }))).toMatchObject({ ok: false, code: 'points' });
      expect(buildOrder(base({ reward: { id: 'aderezo' } }), ctx({ pointsBalance: 5000 }))).toMatchObject({ ok: false, code: 'points' });
      expect(buildOrder(base({ reward: { id: 'no-existe' } }), ctx({ pointsBalance: 5000 }))).toMatchObject({ ok: false, code: 'points' });
    });

    it('usa las recompensas y los puntos que define el dueño, no los de la app', () => {
      const rewards = [{ id: 'combo-vip', name: 'Combo VIP', points: 400, value: 150 }];
      const r = ok(buildOrder(base({ reward: { id: 'combo-vip' } }), ctx({ rewards, pointsBalance: 400 })));
      expect(r.record.reward).toEqual({ id: 'combo-vip', name: 'Combo VIP', points: 400 });
      // una recompensa del catálogo viejo que el dueño ya quitó no se puede canjear
      expect(buildOrder(base({ reward: { id: 'papas' } }), ctx({ rewards, pointsBalance: 5000 }))).toMatchObject({ ok: false, code: 'points' });
      // 15 puntos por cada $10 → $79 dan 118; con 5 por cada $10 → 39
      expect(ok(buildOrder(base(), ctx({ pointsPer10: 15 }))).record.pointsEarned).toBe(118);
      expect(ok(buildOrder(base(), ctx({ pointsPer10: 5 }))).record.pointsEarned).toBe(39);
    });

    it('cupones con límite de usos: agotado, ya usado por esta persona o vencido', () => {
      const cupon = (over: Partial<Coupon>): Coupon => ({ code: 'BIENVENIDA', description: '10%', type: 'percent', value: 10, active: true, ...over });
      const pide = (c: Coupon) => buildOrder(base({ couponCode: 'bienvenida' }), ctx({ coupons: [c] }));
      ok(pide(cupon({ maxUses: 50, usedTotal: 49 })));
      expect(pide(cupon({ maxUses: 50, usedTotal: 50 }))).toMatchObject({ ok: false, code: 'coupon', message: 'Ese cupón ya se agotó.' });
      expect(pide(cupon({ maxUsesPerUser: 1, usedByUser: 1 }))).toMatchObject({ ok: false, code: 'coupon', message: 'Ya usaste este cupón.' });
      ok(pide(cupon({ maxUsesPerUser: 2, usedByUser: 1 })));
      expect(pide(cupon({ active: false }))).toMatchObject({ ok: false, code: 'coupon' });
      expect(pide(cupon({ expiresAt: '2020-01-01T00:00:00Z' }))).toMatchObject({ ok: false, code: 'coupon' });
    });
  });

  describe('forma de pago', () => {
    it('efectivo: guarda con cuánto paga, y los puntos se dan hasta entregar', () => {
      const r = ok(buildOrder(base({ payment: { method: 'cash', cashChangeFor: 200 } }), ctx()));
      expect(r.record.paymentMethod).toBe('cash');
      expect(r.record.cashChangeFor).toBe(200);
      expect(r.record.paymentRef).toBeNull();
      expect(r.creditPointsNow).toBe(false);
    });

    it('efectivo: no puede pagar con menos que el total', () => {
      expect(buildOrder(base({ payment: { method: 'cash', cashChangeFor: 50 } }), ctx())).toMatchObject({ ok: false, code: 'cash' });
    });

    it('tarjeta: sin Mercado Pago activo solo funciona en modo de prueba y abona puntos al instante', () => {
      expect(buildOrder(base({ payment: { method: 'card' } }), ctx())).toMatchObject({ ok: false, code: 'card_unavailable' });
      const r = ok(buildOrder(base({ payment: { method: 'card' } }), ctx({ testMode: true })));
      expect(r.record.paymentRef).toBe('TEST-ABC123');
      expect(r.creditPointsNow).toBe(true);
      expect(r.pendingPayment).toBe(false);
    });

    it('tarjeta con Mercado Pago: nace esperando pago, sin referencia de prueba y sin puntos todavía', () => {
      const r = ok(buildOrder(base({ payment: { method: 'card' } }), ctx({ cardProvider: 'mercadopago' })));
      expect(r.pendingPayment).toBe(true);
      expect(r.creditPointsNow).toBe(false);
      expect(r.record.paymentRef).toBeNull();
      expect(r.record.paymentMethod).toBe('card');
    });

    it('tarjeta con Mercado Pago funciona aunque el modo de prueba esté apagado (cobro real)', () => {
      const r = ok(buildOrder(base({ payment: { method: 'card' } }), ctx({ testMode: false, cardProvider: 'mercadopago' })));
      expect(r.pendingPayment).toBe(true);
    });

    it('efectivo nunca queda esperando pago aunque Mercado Pago esté activo', () => {
      const r = ok(buildOrder(base({ payment: { method: 'cash' } }), ctx({ cardProvider: 'mercadopago' })));
      expect(r.pendingPayment).toBe(false);
    });

    it('con Mercado Pago activo el canje de puntos se valida igual (se descuenta al pagar)', () => {
      expect(
        buildOrder(base({ payment: { method: 'card' }, reward: { id: 'aderezo' } }), ctx({ cardProvider: 'mercadopago', pointsBalance: 0 })),
      ).toMatchObject({ ok: false, code: 'points' });
    });
  });
});

describe('propina para el repartidor', () => {
  const delivery = (point: { lat: number; lng: number }) => ({
    street: 'Av. Hidalgo 12',
    colonia: 'Centro',
    point,
    access: { community: 'Las Torres', method: 'meet_at_gate' as const },
  });
  const dl = (over: Partial<PlaceRequest> = {}) =>
    base({ mode: 'delivery', lines: BURGER_X2, delivery: delivery({ lat: CENTER.lat + 0.01, lng: CENTER.lng }), ...over });

  it('suma al total en domicilio y no da puntos', () => {
    const sin = ok(buildOrder(dl(), ctx()));
    const con = ok(buildOrder(dl({ tip: 20 }), ctx()));
    expect(con.record.tip).toBe(20);
    expect(con.record.total).toBe(sin.record.total + 20);
    expect(con.record.pointsEarned).toBe(sin.record.pointsEarned);
  });

  it('en pick up se ignora', () => {
    const r = ok(buildOrder(base({ tip: 50 }), ctx()));
    expect(r.record.tip).toBe(0);
  });

  it('rechaza propinas inválidas', () => {
    for (const tip of [-5, 1.5, 501, 'x']) {
      const r = parsePlaceRequest({ clientRef: 'ref-12345678', branchId: 'calimaya', mode: 'pickup', lines: [{ productId: 'teddy-burger', selection: {}, quantity: 1 }], contact: { name: 'Mario', phone: '7221234567' }, payment: { method: 'cash' }, tip });
      expect(r.ok).toBe(false);
    }
  });
});

describe('pedidos programados y pick up en auto', () => {
  const car = (etaAt: string) => ({ car: 'Versa gris', plate: 'ABC-123', etaAt });
  it('cerrado sin hora programada: se rechaza', () => {
    const r = buildOrder(base(), ctx({ now: MONDAY }));
    expect(r.ok).toBe(false);
  });
  it('cerrado con hora válida (martes 4 pm): se programa', () => {
    const r = ok(buildOrder(base({ scheduledFor: '2026-12-01T16:00:00-06:00' }), ctx({ now: MONDAY })));
    expect(r.record.scheduledFor).toBe('2026-12-01T22:00:00.000Z');
  });
  it('cerrado con hora en que seguimos cerrados: se rechaza', () => {
    const r = buildOrder(base({ scheduledFor: '2026-12-01T10:00:00-06:00' }), ctx({ now: MONDAY }));
    expect(r.ok).toBe(false);
  });
  it('abierto: la hora programada se ignora', () => {
    const r = ok(buildOrder(base({ scheduledFor: '2026-12-02T16:00:00-06:00' }), ctx()));
    expect(r.record.scheduledFor).toBeNull();
  });
  it('pick up en auto guarda auto y hora; programado usa la hora programada', () => {
    const eta = new Date(OPEN.getTime() + 20 * 60_000).toISOString();
    expect(ok(buildOrder(base({ curbside: car(eta) }), ctx())).record.curbside).toEqual({ car: 'Versa gris', plate: 'ABC-123', etaAt: eta });
    const s = ok(buildOrder(base({ curbside: car('2026-01-01T00:00:00Z'), scheduledFor: '2026-12-01T16:00:00-06:00' }), ctx({ now: MONDAY })));
    expect(s.record.curbside?.etaAt).toBe('2026-12-01T22:00:00.000Z');
  });
  it('hora de llegada vieja se rechaza', () => {
    expect(buildOrder(base({ curbside: car('2026-01-01T00:00:00Z') }), ctx()).ok).toBe(false);
  });
});

describe('adición a un pedido ya hecho', () => {
  const addition = { parentId: '123e4567-e89b-12d3-a456-426614174000', parentNumber: 'TW-101' };
  const POINT = { lat: CENTER.lat, lng: CENTER.lng };
  const delivery = { street: 'Calle 1', colonia: 'Centro', point: POINT };

  it('se acepta addToOrderId solo si parece un id', () => {
    const good = { clientRef: 'ref-12345678', branchId: 'calimaya', mode: 'pickup', lines: [{ productId: 'teddy-burger', selection: {}, quantity: 1 }], contact: { name: 'Mario', phone: '7221234567' }, payment: { method: 'cash' } };
    const r = parsePlaceRequest({ ...good, addToOrderId: addition.parentId });
    expect(r.ok && r.request.addToOrderId).toBe(addition.parentId);
    expect(parsePlaceRequest({ ...good, addToOrderId: 'hola' }).ok).toBe(false);
  });

  it('una adición chica a domicilio no tiene mínimo, envío, propina ni cupón, y queda ligada al original', () => {
    const r = ok(
      buildOrder(
        base({ mode: 'delivery', delivery, tip: 30, couponCode: 'X', reward: { id: 'r' }, payment: { method: 'cash' } }),
        ctx({ addition, coupons: SAMPLE_COUPONS }),
      ),
    );
    expect(r.record.deliveryFee).toBe(0);
    expect(r.record.tip).toBe(0);
    expect(r.record.discount).toBe(0);
    expect(r.record.reward).toBeNull();
    expect(r.record.parentOrderId).toBe(addition.parentId);
    expect(r.record.parentNumber).toBe('TW-101');
    expect(r.record.total).toBe(r.record.subtotal);
  });

  it('un pedido normal chico a domicilio sí se rechaza por el mínimo', () => {
    const r = buildOrder(base({ mode: 'delivery', delivery }), ctx());
    expect(r.ok).toBe(false);
  });

  it('no se revisa el horario en una adición (el original ya se hizo abierto)', () => {
    expect(ok(buildOrder(base(), ctx({ now: MONDAY, addition }))).record.parentOrderId).toBe(addition.parentId);
    expect(buildOrder(base(), ctx({ now: MONDAY })).ok).toBe(false);
  });

  it('lo agotado se sigue respetando', () => {
    const r = buildOrder(base(), ctx({ addition, soldOut: ['teddy-burger'] }));
    expect(r.ok).toBe(false);
  });
});
