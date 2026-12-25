// @ts-nocheck — prueba de la función de servidor con Mercado Pago y la base simulados (se ejecuta con vitest, no en Deno).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let handler: (req: Request) => Promise<Response>;
let db: any;
let mp: any;
let calls: string[];

vi.mock('npm:@supabase/supabase-js@2', () => ({
  createClient: () => ({
    auth: {
      getUser: async (token: string) =>
        token === 'bueno' ? { data: { user: { id: 'u1' } }, error: null } : { data: null, error: { message: 'x' } },
    },
    from: (table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        in: async () => ({
          data: [
            { key: 'test_mode', value: db.testMode },
            ...(db.reviewUser ? [{ key: 'review_user_id', value: db.reviewUser }] : []),
          ],
          error: null,
        }),
        maybeSingle: async () => {
          return { data: db.order ? { ...db.order } : null, error: null };
        },
      };
      return q;
    },
    rpc: async (fn: string, args: any) => {
      calls.push(`rpc:${fn}`);
      if (fn === 'switch_order_to_cash') {
        if (db.switchResult === 'ok') db.order = { ...db.order, payment_method: 'cash', payment_state: 'on_delivery', cash_change_for: args.p_change_for };
        return { data: db.switchResult, error: null };
      }
      if (fn === 'apply_card_result') {
        if (args.p_result === 'paid') db.order = { ...db.order, payment_state: 'paid' };
        return { data: 'ok', error: null };
      }
      return { data: null, error: null };
    },
  }),
}));

beforeEach(async () => {
  calls = [];
  db = {
    testMode: false,
    switchResult: 'ok',
    order: {
      id: '11111111-1111-1111-1111-111111111111',
      customer_id: 'u1',
      branch_id: 'calimaya',
      total: 200,
      payment_method: 'card',
      payment_state: 'pending',
      mp_order_id: 'ORD1',
      status: 'received',
    },
  };
  // Mercado Pago: la consulta devuelve `mp.get`; cancelar devuelve `mp.cancel`.
  mp = {
    get: [{ id: 'ORD1', status: 'created', status_detail: 'created', external_reference: db.order.id, total_amount: '200.00' }],
    cancel: { status: 200, body: { id: 'ORD1', status: 'canceled' } },
  };
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    const isCancel = String(url).endsWith('/cancel');
    calls.push(`${init?.method ?? 'GET'}:${isCancel ? 'cancel' : 'order'}`);
    if (isCancel) return new Response(JSON.stringify(mp.cancel.body), { status: mp.cancel.status });
    const body = mp.get.length > 1 ? mp.get.shift() : mp.get[0];
    return new Response(JSON.stringify(body), { status: 200 });
  });
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k', MP_ACCESS_TOKEN: 'APP_USR-token-largo-de-prueba' })[k] },
    serve: (fn: any) => {
      handler = fn;
    },
  });
  // miércoles 2 dic 2026, 7:00 pm hora de Calimaya (UTC-6) = abierto
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T01:00:00Z'));
  vi.resetModules();
  await import('./index');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const call = async (body: any, token = 'bueno') => {
  const res = await handler(new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
};
const ID = '11111111-1111-1111-1111-111111111111';

describe('switch-to-cash', () => {
  it('sin sesión no hace nada', async () => {
    const r = await call({ orderId: ID }, 'malo');
    expect(r.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('tarjeta sin pagar: cancela el cobro en Mercado Pago y luego lo pasa a efectivo', async () => {
    const r = await call({ orderId: ID, cashChangeFor: 500 });
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
    expect(r.json.order.payment_method).toBe('cash');
    expect(calls).toEqual(['GET:order', 'POST:cancel', 'rpc:switch_order_to_cash']); // primero se cancela, después se cambia
  });

  it('si Mercado Pago ya cobró, NO se cambia a efectivo: se confirma el pago de tarjeta', async () => {
    mp.get = [{ id: 'ORD1', status: 'processed', status_detail: 'accredited', external_reference: ID, total_amount: '200.00', total_paid_amount: '200.00' }];
    const r = await call({ orderId: ID });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe('already_paid');
    expect(calls).not.toContain('rpc:switch_order_to_cash');
    expect(calls).not.toContain('POST:cancel');
    expect(calls).toContain('rpc:apply_card_result');
    expect(r.json.order.payment_state).toBe('paid');
  });

  it('si no se puede cancelar en Mercado Pago, NO se cambia (no se arriesga un cobro doble)', async () => {
    mp.cancel = { status: 400, body: { errors: [{ code: 'cannot_cancel_order', message: 'x' }] } };
    const r = await call({ orderId: ID });
    expect(r.status).toBe(502);
    expect(r.json.code).toBe('payment_unavailable');
    expect(calls).not.toContain('rpc:switch_order_to_cash');
  });

  it('si no se pudo cancelar porque justo se pagó, lo confirma como pagado', async () => {
    mp.cancel = { status: 400, body: { errors: [{ code: 'cannot_cancel_order' }] } };
    mp.get = [
      { id: 'ORD1', status: 'created', status_detail: 'created', external_reference: ID },
      { id: 'ORD1', status: 'processed', status_detail: 'accredited', external_reference: ID, total_paid_amount: '200.00' },
    ];
    const r = await call({ orderId: ID });
    expect(r.json.code).toBe('already_paid');
    expect(calls).not.toContain('rpc:switch_order_to_cash');
  });

  it('una order que ya estaba cancelada en Mercado Pago no es problema', async () => {
    mp.cancel = { status: 409, body: { errors: [{ code: 'order_already_canceled' }] } };
    const r = await call({ orderId: ID });
    expect(r.status).toBe(200);
    expect(calls).toContain('rpc:switch_order_to_cash');
  });

  it('tarjeta rechazada o vencida: no hay nada que cancelar y se cambia', async () => {
    db.order.payment_state = 'failed';
    mp.get = [{ id: 'ORD1', status: 'failed', status_detail: 'failed', external_reference: ID }];
    const r = await call({ orderId: ID });
    expect(r.status).toBe(200);
    expect(calls).not.toContain('POST:cancel');
    expect(calls).toContain('rpc:switch_order_to_cash');
  });

  it('ya en efectivo: responde bien sin tocar Mercado Pago (se puede tocar dos veces)', async () => {
    db.order = { ...db.order, payment_method: 'cash', payment_state: 'on_delivery' };
    const r = await call({ orderId: ID });
    expect(r.status).toBe(200);
    expect(r.json.already).toBe(true);
    expect(calls).toEqual([]);
  });

  it('un pedido ya pagado con tarjeta no se cambia', async () => {
    db.order.payment_state = 'paid';
    const r = await call({ orderId: ID });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe('invalid');
    expect(calls).toEqual([]);
  });

  it('el monto con el que paga no puede ser menor al total', async () => {
    const r = await call({ orderId: ID, cashChangeFor: 150 });
    expect(r.status).toBe(422);
    expect(calls).toEqual([]);
  });

  it('con la sucursal cerrada no se cambia (lunes)', async () => {
    vi.setSystemTime(new Date('2026-12-08T01:00:00Z')); // lunes 7 pm local
    const r = await call({ orderId: ID });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe('closed');
    expect(calls).toEqual([]);
  });

  it('la cuenta de revisión de la App Store sí puede cambiar a efectivo aunque esté cerrado', async () => {
    vi.setSystemTime(new Date('2026-12-08T01:00:00Z')); // lunes, cerrado
    db.reviewUser = 'u1';
    const r = await call({ orderId: ID });
    expect(r.status).toBe(200);
    expect(calls).toContain('rpc:switch_order_to_cash');
    db.reviewUser = 'otra-persona';
    calls.length = 0;
    db.order = { ...db.order, payment_method: 'card', payment_state: 'pending' };
    const r2 = await call({ orderId: ID });
    expect(r2.json.code).toBe('closed');
  });

  it('pedido de otra persona o que no existe', async () => {
    db.order = null;
    const r = await call({ orderId: ID });
    expect(r.status).toBe(404);
  });

  it('pide el número de pedido', async () => {
    const r = await call({});
    expect(r.status).toBe(400);
  });

  it('si el servidor rechaza el cambio, lo dice en español', async () => {
    db.switchResult = 'too_old';
    mp.get = [{ id: 'ORD1', status: 'failed', status_detail: 'failed', external_reference: ID }];
    const r = await call({ orderId: ID });
    expect(r.status).toBe(409);
    expect(r.json.message).toMatch(/demasiado tiempo/);
  });
});

it('pedido de una sucursal sin llave de Mercado Pago: no se cambia ni se usa la cuenta de otra', async () => {
  db.order.branch_id = 'sfr';
  const r = await handler(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer bueno' }, body: JSON.stringify({ orderId: db.order.id }) }));
  expect(r.status).toBe(502);
  expect(calls.some((c) => c.startsWith('GET') || c.startsWith('POST') || c === 'rpc:switch_order_to_cash')).toBe(false);
});
