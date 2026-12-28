// @ts-nocheck — dos cuentas de Mercado Pago simuladas: cada aviso se consulta con la llave de SU sucursal.
import { createHmac } from 'node:crypto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

let handler: (req: Request) => Promise<Response>;
let order: any;
let tip: any;
let used: string[];
let applied: any[];
let env: Record<string, string>;

vi.mock('npm:@supabase/supabase-js@2', () => ({
  createClient: () => ({
    from: (table: string) => {
      const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: table === 'order_tips' ? tip : order, error: null }) };
      return q;
    },
    rpc: async (fn: string, args: any) => {
      applied.push({ fn, ...args });
      return { data: 'ok', error: null };
    },
  }),
}));

const call = (secret: string) => {
  const ts = '1700000000';
  const v1 = createHmac('sha256', secret).update(`id:ord1;request-id:r1;ts:${ts};`).digest('hex');
  return handler(new Request('https://x/mp-webhook?data.id=ORD1&type=order', { method: 'POST', body: '{}', headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'r1' } }));
};

beforeEach(async () => {
  used = [];
  applied = [];
  tip = null;
  order = { id: 'p1', mp_order_id: 'ORD1', branch_id: 'sfr' };
  env = { SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k', MP_ACCESS_TOKEN: 'llave-calimaya-1', MP_WEBHOOK_SECRET: 'firma-cal', MP_ACCESS_TOKEN_SFR: 'llave-sfr-12345', MP_WEBHOOK_SECRET_SFR: 'firma-sfr' };
  vi.stubGlobal('fetch', async (_: string, init: any) => {
    used.push(init.headers.Authorization);
    return new Response(JSON.stringify({ id: 'ORD1', status: 'processed', status_detail: 'accredited', external_reference: 'p1', total_amount: '100.00', total_paid_amount: '100.00' }), { status: 200 });
  });
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (fn: any) => (handler = fn) });
  vi.resetModules();
  await import('./index');
});
afterEach(() => vi.unstubAllGlobals());

describe('mp-webhook con dos cuentas', () => {
  it('aviso de San Francisco: se consulta con la llave de San Francisco y se confirma', async () => {
    expect((await call('firma-sfr')).status).toBe(200);
    expect(used).toEqual(['Bearer llave-sfr-12345']);
    expect(applied[0]).toMatchObject({ p_order: 'p1', p_result: 'paid' });
  });
  it('aviso de Calimaya: sigue igual que antes', async () => {
    order.branch_id = 'calimaya';
    await call('firma-cal');
    expect(used).toEqual(['Bearer llave-calimaya-1']);
    expect(applied).toHaveLength(1);
  });
  it('si el dinero cayera en la cuenta de otra sucursal, no se confirma', async () => {
    await call('firma-cal');
    expect(applied).toHaveLength(0);
  });
  it('firma desconocida: rechazada, y sin las llaves de San Francisco su firma tampoco vale', async () => {
    expect((await call('otra')).status).toBe(401);
    delete env.MP_ACCESS_TOKEN_SFR;
    expect((await call('firma-sfr')).status).toBe(401);
    expect(used).toEqual([]);
  });
  it('propina agregada después: se suma por su cuenta, sin tocar el pago del pedido', async () => {
    order = null;
    tip = { id: 'p1', mp_order_id: 'ORD1', orders: { branch_id: 'sfr' } };
    expect((await call('firma-sfr')).status).toBe(200);
    expect(applied).toEqual([{ fn: 'apply_tip_result', p_tip: 'p1', p_result: 'paid', p_mp_order: 'ORD1', p_paid: 100 }]);
  });
  it('propina que llega a la cuenta de otra sucursal: no se suma', async () => {
    order = null;
    tip = { id: 'p1', mp_order_id: 'ORD1', orders: { branch_id: 'sfr' } };
    await call('firma-cal');
    expect(applied).toHaveLength(0);
  });
});
