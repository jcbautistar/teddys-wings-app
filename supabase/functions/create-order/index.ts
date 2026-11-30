/**
 * Función de servidor `create-order` (Supabase Edge Function).
 *
 * El teléfono manda lo que el cliente eligió; aquí se vuelve a calcular todo con las mismas reglas del menú
 * (src/core/place-order.ts) y recién entonces se guarda el pedido con `place_order_internal`, que solo acepta
 * al service_role. Se publica como un solo archivo: `npm run build:functions` (esbuild) arma `dist-functions/create-order.js`.
 *
 * Usa las variables que Supabase ya pone en toda función (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY): no hay que pegar claves.
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { SAMPLE_COUPONS } from '../../../src/core/coupons';
import { buildOrder, parsePlaceRequest } from '../../../src/core/place-order';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Cuántos pedidos activos (sin entregar ni cancelar) puede tener una misma persona a la vez. */
const MAX_ACTIVE_ORDERS = 5;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'bad_request', message: 'Método no permitido.' });

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1) ¿Quién es? (el token de la sesión se valida con el servidor de cuentas)
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const { data: who, error: whoErr } = token ? await admin.auth.getUser(token) : { data: null, error: true };
    if (whoErr || !who?.user) return json(401, { ok: false, code: 'auth', message: 'Inicia sesión para hacer tu pedido.' });
    const userId = who.user.id;

    // 2) Lo que mandó la app, revisado en su forma.
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json(400, { ok: false, code: 'bad_request', message: 'No pudimos leer tu pedido. Vuelve a intentarlo.' });
    }
    const parsed = parsePlaceRequest(body);
    if (!parsed.ok) return json(400, parsed);
    const request = parsed.request;

    // 3) Lo que solo sabe el servidor: modo de prueba, agotados de esa sucursal, puntos y pedidos abiertos.
    const [settings, sold, ledger, active] = await Promise.all([
      admin.from('app_settings').select('value').eq('key', 'test_mode').maybeSingle(),
      admin.from('sold_out').select('item_key').eq('branch_id', request.branchId),
      admin.from('points_ledger').select('delta').eq('user_id', userId),
      admin.from('orders').select('id', { count: 'exact', head: true }).eq('customer_id', userId).not('status', 'in', '(delivered,cancelled)'),
    ]);
    if (settings.error || sold.error || ledger.error || active.error) {
      console.error('create-order: lectura', settings.error ?? sold.error ?? ledger.error ?? active.error);
      return json(500, { ok: false, code: 'server', message: 'No pudimos revisar tu pedido. Inténtalo de nuevo en un momento.' });
    }
    if ((active.count ?? 0) >= MAX_ACTIVE_ORDERS) {
      return json(429, { ok: false, code: 'too_many', message: 'Ya tienes varios pedidos en curso. Espera a que se entreguen para hacer otro.' });
    }
    const testMode = settings.data?.value === true;

    // 4) Recalcular todo.
    const built = buildOrder(request, {
      now: new Date(),
      testMode,
      soldOut: (sold.data ?? []).map((r: { item_key: string }) => r.item_key),
      pointsBalance: (ledger.data ?? []).reduce((s: number, r: { delta: number }) => s + r.delta, 0),
      coupons: testMode ? SAMPLE_COUPONS : [],
      testPaymentRef: `TEST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    });
    if (!built.ok) return json(422, built);

    // 5) Guardar (pedido + canje + puntos en una sola transacción).
    const { data, error } = await admin.rpc('place_order_internal', {
      p_user: userId,
      p_ref: request.clientRef,
      p_order: built.record,
      p_credit_points: built.creditPointsNow,
    });
    if (error) {
      console.error('create-order: guardar', error);
      return json(500, { ok: false, code: 'server', message: 'No pudimos guardar tu pedido. Inténtalo de nuevo.' });
    }
    if (data?.status === 'insufficient_points') {
      return json(422, { ok: false, code: 'points', message: 'Ya no te alcanzan los puntos para esa recompensa.' });
    }
    return json(200, { ok: true, order: data.order, code: data.code, duplicate: data.duplicate === true });
  } catch (e) {
    console.error('create-order: error', e);
    return json(500, { ok: false, code: 'server', message: 'Algo salió mal. Inténtalo de nuevo.' });
  }
});
