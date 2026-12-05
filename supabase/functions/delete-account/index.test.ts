// @ts-nocheck — prueba de la función de servidor con la base simulada (se ejecuta con vitest, no en Deno).
import { beforeEach, describe, expect, it, vi } from 'vitest';

let handler: (req: Request) => Promise<Response>;
let calls: string[];
let prepare: { data: unknown; error: unknown };
let del: { error: unknown };

vi.mock('npm:@supabase/supabase-js@2', () => ({
  createClient: () => ({
    auth: {
      getUser: async (token: string) =>
        token === 'bueno' ? { data: { user: { id: 'u1' } }, error: null } : { data: null, error: { message: 'x' } },
      admin: {
        deleteUser: async (id: string) => {
          calls.push(`deleteUser:${id}`);
          return del;
        },
      },
    },
    rpc: async (fn: string, args: any) => {
      calls.push(`rpc:${fn}:${args.p_user}`);
      return prepare;
    },
  }),
}));

beforeEach(async () => {
  calls = [];
  prepare = { data: 'ok', error: null };
  del = { error: null };
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k' })[k] },
    serve: (h: any) => {
      handler = h;
    },
  });
  vi.resetModules();
  await import('./index');
});

const call = (token: string | null, body: unknown = { confirm: true }, method = 'POST') =>
  handler(
    new Request('http://x/delete-account', {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }),
  );

describe('delete-account', () => {
  it('sin sesión no hace nada', async () => {
    const res = await call(null);
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('sin confirmar no toca nada', async () => {
    const res = await call('bueno', {});
    expect(res.status).toBe(400);
    const res2 = await call('bueno', { confirm: 'true' });
    expect(res2.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('con sesión y confirmación: prepara los pedidos y borra la cuenta, en ese orden', async () => {
    const res = await call('bueno');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls).toEqual(['rpc:delete_account_prepare:u1', 'deleteUser:u1']);
  });

  it('un pedido en curso la detiene y NO borra la cuenta', async () => {
    prepare = { data: 'active_orders', error: null };
    const res = await call('bueno');
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('active_orders');
    expect(calls).toEqual(['rpc:delete_account_prepare:u1']);
  });

  it('las cuentas del equipo no se eliminan desde la app', async () => {
    prepare = { data: 'staff', error: null };
    const res = await call('bueno');
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('staff');
    expect(calls).toEqual(['rpc:delete_account_prepare:u1']);
  });

  it('si la base falla, no borra la cuenta', async () => {
    prepare = { data: null, error: { message: 'boom' } };
    const res = await call('bueno');
    expect(res.status).toBe(500);
    expect(calls).toEqual(['rpc:delete_account_prepare:u1']);
  });

  it('si no se pudo borrar la cuenta, avisa del error', async () => {
    del = { error: { message: 'boom' } };
    const res = await call('bueno');
    expect(res.status).toBe(500);
    expect((await res.json()).ok).toBe(false);
  });

  it('solo acepta POST', async () => {
    const res = await call('bueno', undefined, 'GET');
    expect(res.status).toBe(405);
  });
});
