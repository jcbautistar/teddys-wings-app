/**
 * Función de servidor `add-tip`: propina con tarjeta para un pedido que ya se pagó con tarjeta y todavía no se entrega.
 *  - { orderId, amount, returnOrigin } → crea un cobro aparte en Mercado Pago (cuenta de la sucursal) y regresa su página de pago.
 *  - { tipId } → pregunta a Mercado Pago cómo va ese cobro y, si se aprobó, suma la propina al pedido.
 * En efectivo no pasa por aquí: lo hace `add_cash_tip` en la base.
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { BRANCHES } from '../../../src/core/config';
import { buildMpTipBody, mpErrorSummary, parseMpOrder, sanitizeReturnOrigin } from '../../../src/core/mercadopago';
import { MAX_TIP } from '../../../src/core/tip';
import { applyMpTip, getMpOrder, hasMpToken, mpRequest } from '../_shared/mp';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (status: number, code: string, message: string) => json(status, { ok: false, code, message });
const DOWN = 'No pudimos abrir el pago de la propina. Inténtalo de nuevo en un momento.';
const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'bad_request', 'Método no permitido.');
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const { data: who, error: whoErr } = token ? await admin.auth.getUser(token) : { data: null, error: true };
    if (whoErr || !who?.user) return fail(401, 'auth', 'Inicia sesión.');

    let body: any = null;
    try {
      body = await req.json();
    } catch {
      // se valida abajo
    }

    // ── ¿Ya se pagó esa propina?
    const tipId = uuid(body?.tipId);
    if (tipId) {
      const { data: tip } = await admin.from('order_tips').select('id, state, mp_order_id, orders(customer_id, branch_id)').eq('id', tipId).maybeSingle();
      if (!tip || tip.orders?.customer_id !== who.user.id) return fail(404, 'not_found', 'No encontramos esa propina.');
      let state = tip.state;
      if (state !== 'paid' && tip.mp_order_id && hasMpToken(tip.orders.branch_id)) {
        const got = await getMpOrder(tip.orders.branch_id, tip.mp_order_id);
        if (got.ok) {
          const r = await applyMpTip(admin, tip, got.order);
          if (r === 'paid' || r === 'failed' || r === 'expired') state = r;
        }
      }
      return json(200, { ok: true, state });
    }

    // ── Propina nueva
    const orderId = uuid(body?.orderId);
    const amount = body?.amount;
    if (!orderId || !Number.isInteger(amount) || amount < 1 || amount > MAX_TIP) return fail(400, 'invalid', 'Revisa la cantidad: puede ser de $1 a $500.');
    const { data: order, error } = await admin
      .from('orders')
      .select('id, number, branch_id, mode, status, payment_method, payment_state, tip')
      .eq('id', orderId)
      .eq('customer_id', who.user.id)
      .maybeSingle();
    if (error) return fail(500, 'server', DOWN);
    if (!order) return fail(404, 'not_found', 'No encontramos ese pedido.');
    if (order.mode !== 'delivery' || order.payment_method !== 'card' || order.payment_state !== 'paid' || order.tip + amount > 2000) return fail(409, 'invalid', 'A este pedido no se le puede agregar propina con tarjeta.');
    if (['delivered', 'cancelled'].includes(order.status)) return fail(409, 'closed', 'Tu pedido ya se entregó. Si gustas, puedes darle la propina directo al repartidor.');
    if (!hasMpToken(order.branch_id)) return fail(502, 'payment_unavailable', DOWN);

    const { data: tip, error: insErr } = await admin.from('order_tips').insert({ order_id: order.id, amount, method: 'card' }).select('id').single();
    if (insErr || !tip) {
      console.error('add-tip: guardar', insErr);
      return fail(500, 'server', DOWN);
    }
    const mpBody = buildMpTipBody({
      tipId: tip.id,
      orderId: order.id,
      number: order.number,
      total: amount,
      branchName: BRANCHES.find((b) => b.id === order.branch_id)?.name ?? '',
      payerEmail: who.user.email ?? null,
      returnOrigin: sanitizeReturnOrigin(body?.returnOrigin),
      expiresInMinutes: 30,
    });
    let r = await mpRequest(order.branch_id, 'POST', '/v1/orders', mpBody, tip.id);
    if (r.status === 400 && JSON.stringify(r.json ?? '').includes('expiration')) {
      delete mpBody.expiration_time;
      r = await mpRequest(order.branch_id, 'POST', '/v1/orders', mpBody, `${tip.id}-b`);
    }
    const mp = r.status === 200 || r.status === 201 ? parseMpOrder(r.json) : null;
    if (!mp?.checkoutUrl) {
      console.error('add-tip: Mercado Pago no creó el cobro →', mpErrorSummary(r.status, r.json));
      await admin.from('order_tips').update({ state: 'failed' }).eq('id', tip.id);
      return fail(502, 'payment_unavailable', DOWN);
    }
    await admin.from('order_tips').update({ mp_order_id: mp.id, checkout_url: mp.checkoutUrl }).eq('id', tip.id);
    return json(200, { ok: true, tipId: tip.id, checkoutUrl: mp.checkoutUrl });
  } catch (e) {
    console.error('add-tip: error', e);
    return fail(500, 'server', DOWN);
  }
});
