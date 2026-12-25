/**
 * Función de servidor `create-order` (Supabase Edge Function).
 *
 * El teléfono manda lo que el cliente eligió; aquí se vuelve a calcular todo con las mismas reglas del menú
 * (src/core/place-order.ts) y recién entonces se guarda el pedido con `place_order_internal`, que solo acepta
 * al service_role. Se publica como un solo archivo: `npm run build:functions` (esbuild) arma `dist-functions/create-order.js`.
 *
 * Tarjeta: según `app_settings.card_provider` es simulada (pruebas) o real con Mercado Pago. Con Mercado Pago el pedido
 * nace "esperando pago" y la respuesta trae `checkoutUrl`, la página de pago a la que se manda al cliente.
 *
 * Usa las variables que Supabase ya pone en toda función (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
 * El Access Token de Mercado Pago de cada sucursal es un secreto (`MP_ACCESS_TOKEN`, `MP_ACCESS_TOKEN_SFR`; los pega el dueño en el panel de Supabase).
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { parseCoupon, SAMPLE_COUPONS } from '../../../src/core/coupons';
import { mpErrorSummary, buildMpOrderBody, parseMpOrder, sanitizeReturnOrigin } from '../../../src/core/mercadopago';
import { BRANCHES } from '../../../src/core/config';
import { ADD_WINDOW_MINUTES } from '../../../src/core/addition';
import { setMenu } from '../../../src/core/menu-data';
import { activeMenu, type CategoryRow, type OverrideRow, type ProductRow } from '../../../src/core/menu-db';
import { buildOrder, parsePlaceRequest } from '../../../src/core/place-order';
import { rewardFromRow } from '../../../src/core/rewards';
import { hasMpToken, mpRequest } from '../_shared/mp';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Cuántos pedidos activos (sin entregar ni cancelar) puede tener una misma persona a la vez. */
const MAX_ACTIVE_ORDERS = 5;

const PAY_DOWN = 'No pudimos abrir el pago con tarjeta. Inténtalo de nuevo en un momento o paga en efectivo.';

/** Crea la order en Mercado Pago y guarda su enlace de pago. Si falla, el pedido se marca como no pagado. */
async function openCheckout(admin: any, order: any, email: string | null, returnOrigin: string | null) {
  if (!hasMpToken(order.branch_id)) {
    console.error('create-order: falta la llave de Mercado Pago de', order.branch_id);
    await admin.rpc('apply_card_result', { p_order: order.id, p_result: 'failed', p_mp_order: null, p_paid: null });
    return null;
  }
  const branch = BRANCHES.find((b) => b.id === order.branch_id);
  const body = buildMpOrderBody({
    orderId: order.id,
    number: order.number,
    total: order.total,
    branchName: branch?.name ?? '',
    payerEmail: email,
    returnOrigin,
  });
  let r = await mpRequest(order.branch_id, 'POST', '/v1/orders', body, order.id);
  // Si Mercado Pago no acepta el plazo de pago, se reintenta sin él (otra llave de idempotencia porque cambia el cuerpo).
  if (r.status === 400 && JSON.stringify(r.json ?? '').includes('expiration')) {
    delete body.expiration_time;
    r = await mpRequest(order.branch_id, 'POST', '/v1/orders', body, `${order.id}-b`);
  }
  const mp = r.status === 200 || r.status === 201 ? parseMpOrder(r.json) : null;
  if (!mp || !mp.checkoutUrl) {
    console.error('create-order: Mercado Pago no creó la order →', mpErrorSummary(r.status, r.json));
    await admin.rpc('apply_card_result', { p_order: order.id, p_result: 'failed', p_mp_order: null, p_paid: null });
    return null;
  }
  await admin.rpc('set_checkout', { p_order: order.id, p_mp_order: mp.id, p_url: mp.checkoutUrl });
  return { mpOrderId: mp.id, checkoutUrl: mp.checkoutUrl };
}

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
    let request = parsed.request;
    const returnOrigin = sanitizeReturnOrigin((body as { returnOrigin?: unknown })?.returnOrigin);

    // 2b) Adición a un pedido ya hecho: se revisa el original y de ÉL se toman sucursal, modo y datos de entrega (la app no decide eso).
    let addition: { parentId: string; parentNumber: string } | undefined;
    if (request.addToOrderId) {
      const { data: parent } = await admin
        .from('orders')
        .select('id, number, branch_id, mode, status, payment_state, created_at, contact_name, contact_phone, delivery, parent_order_id')
        .eq('id', request.addToOrderId)
        .eq('customer_id', userId)
        .maybeSingle();
      const windowMs = ADD_WINDOW_MINUTES * 60_000;
      const valid =
        !!parent &&
        !parent.parent_order_id &&
        ['received', 'preparing'].includes(parent.status) &&
        ['paid', 'on_delivery'].includes(parent.payment_state) &&
        Date.now() - Date.parse(parent.created_at) < windowMs;
      if (!valid) {
        return json(422, { ok: false, code: 'addition_closed', message: 'Ya pasó el tiempo para agregar productos a ese pedido. Puedes hacer un pedido nuevo.' });
      }
      addition = { parentId: parent.id, parentNumber: parent.number };
      request = {
        ...request,
        branchId: parent.branch_id,
        mode: parent.mode,
        contact: { name: parent.contact_name, phone: parent.contact_phone },
        delivery: parent.mode === 'delivery' ? parent.delivery : undefined,
        curbside: undefined,
        scheduledFor: undefined,
        couponCode: undefined,
        reward: undefined,
        tip: undefined,
      };
    }

    // 3) Lo que solo sabe el servidor: modo de prueba, proveedor de tarjeta, agotados de esa sucursal, puntos, pedidos abiertos,
    //    las recompensas y el valor de los puntos que define el dueño, y el cupón que escribió el cliente (con sus usos).
    await admin.rpc('expire_pending_orders', { p_user: userId }); // los que esperaban pago hace mucho dejan de contar
    const [settings, sold, ledger, active, rewardRows, couponRes, menuCats, menuProds, menuOver] = await Promise.all([
      admin.from('app_settings').select('key, value').in('key', ['test_mode', 'card_provider', 'mp_test_payer_email', 'points_per_10', 'review_user_id']),
      admin.from('sold_out').select('item_key').eq('branch_id', request.branchId),
      admin.from('points_ledger').select('delta').eq('user_id', userId),
      admin.from('orders').select('id', { count: 'exact', head: true }).eq('customer_id', userId).not('status', 'in', '(delivered,cancelled)'),
      admin.from('rewards').select('id, name, points, value, choice_label, choices').eq('active', true),
      request.couponCode ? admin.rpc('coupon_lookup', { p_user: userId, p_code: request.couponCode }) : Promise.resolve({ data: null, error: null }),
      admin.from('menu_categories').select('id, name, subtitle, sort, active'),
      admin.from('menu_products').select('id, category_id, name, description, base_price, option_groups, image_path, active, sort'),
      admin.from('menu_branch_overrides').select('branch_id, product_id, active, base_price, option_groups, name, description').eq('branch_id', request.branchId),
    ]);
    if (settings.error || sold.error || ledger.error || active.error || rewardRows.error || couponRes.error || menuCats.error || menuProds.error || menuOver.error) {
      console.error('create-order: lectura', settings.error ?? sold.error ?? ledger.error ?? active.error ?? rewardRows.error ?? couponRes.error ?? menuCats.error ?? menuProds.error ?? menuOver.error);
      return json(500, { ok: false, code: 'server', message: 'No pudimos revisar tu pedido. Inténtalo de nuevo en un momento.' });
    }
    if ((active.count ?? 0) >= MAX_ACTIVE_ORDERS) {
      return json(429, { ok: false, code: 'too_many', message: 'Ya tienes varios pedidos en curso. Espera a que se entreguen para hacer otro.' });
    }
    const setting = (key: string) => (settings.data ?? []).find((s: { key: string }) => s.key === key)?.value;
    const testMode = setting('test_mode') === true;
    const cardProvider = setting('card_provider') === 'mercadopago' ? 'mercadopago' : 'simulated';
    // Solo en pruebas: con credenciales de prueba, Mercado Pago exige que el comprador también sea de prueba, así que se
    // puede fijar aquí el correo de la cuenta de prueba "comprador". Con test_mode apagado (producción) se ignora.
    const testPayer = setting('mp_test_payer_email');
    const payerEmail = testMode && typeof testPayer === 'string' && testPayer.includes('@') ? testPayer.trim() : (who.user.email ?? null);

    const per10 = setting('points_per_10');
    const dbCoupon = parseCoupon(couponRes.data);

    // 4) Recalcular todo, con el MENÚ Y LOS PRECIOS VIGENTES de la base de datos (nunca los de la app): un producto borrado u oculto no se puede pedir.
    const menu = activeMenu((menuCats.data ?? []) as CategoryRow[], (menuProds.data ?? []) as ProductRow[], Deno.env.get('SUPABASE_URL')!, (menuOver.data ?? []) as OverrideRow[], request.branchId);
    if (menu.categories.length === 0) {
      console.error('create-order: menú vacío');
      return json(500, { ok: false, code: 'server', message: 'No pudimos revisar tu pedido. Inténtalo de nuevo en un momento.' });
    }
    setMenu(menu.categories, menu.products);
    const branchRow = await admin.from('branches').select('delivery_paused, active').eq('id', request.branchId).maybeSingle();
    const built = buildOrder(request, {
      now: new Date(),
      testMode,
      hoursOverride: setting('review_user_id') === userId,
      cardProvider,
      soldOut: (sold.data ?? []).map((r: { item_key: string }) => r.item_key),
      pointsBalance: (ledger.data ?? []).reduce((s: number, r: { delta: number }) => s + r.delta, 0),
      coupons: [...(dbCoupon ? [dbCoupon] : []), ...(testMode ? SAMPLE_COUPONS : [])],
      rewards: (rewardRows.data ?? []).map((r: unknown) => rewardFromRow(r)),
      pointsPer10: typeof per10 === 'number' && per10 >= 1 ? per10 : 10,
      addition,
      branchActive: typeof branchRow.data?.active === 'boolean' ? branchRow.data.active : undefined,
      deliveryPaused: branchRow.data?.delivery_paused === true,
      testPaymentRef: `TEST-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    });
    if (!built.ok) return json(422, built);
    if (built.pendingPayment && !hasMpToken(request.branchId)) {
      return json(422, { ok: false, code: 'card_unavailable', message: 'El pago con tarjeta todavía no está disponible en esta sucursal. Por ahora paga en efectivo.' });
    }

    // 5) Guardar (pedido + canje + puntos en una sola transacción; con Mercado Pago, esperando pago y sin mover puntos).
    const { data, error } = await admin.rpc('place_order_internal', {
      p_user: userId,
      p_ref: request.clientRef,
      p_order: built.record,
      p_credit_points: built.creditPointsNow,
      p_pending: built.pendingPayment,
    });
    if (error) {
      // La base hace la última revisión: tienda abierta y piezas suficientes.
      const why = String(error.message ?? '');
      if (why.includes('TW_CLOSED')) return json(422, { ok: false, code: 'closed', message: 'La sucursal acaba de cerrar y ya no recibe pedidos por hoy.' });
      if (why.includes('TW_STOCK')) return json(422, { ok: false, code: 'sold_out', message: 'Se acaban de agotar piezas de alitas o boneless. Baja la cantidad o cambia tu pedido.' });
      console.error('create-order: guardar', error);
      return json(500, { ok: false, code: 'server', message: 'No pudimos guardar tu pedido. Inténtalo de nuevo.' });
    }
    if (data?.status === 'insufficient_points') {
      return json(422, { ok: false, code: 'points', message: 'Ya no te alcanzan los puntos para esa recompensa.' });
    }

    // 6) Tarjeta con Mercado Pago: abrir (o reusar) la página de pago.
    let order = data.order;
    let checkoutUrl: string | null = order.payment_state === 'pending' ? (order.checkout_url ?? null) : null;
    if (order.payment_method === 'card' && ['failed', 'expired'].includes(order.payment_state)) {
      return json(409, { ok: false, code: 'payment_expired', message: 'Ese pago ya no está vigente. Haz tu pedido de nuevo.' });
    }
    if (built.pendingPayment && order.payment_state === 'pending' && !checkoutUrl) {
      const opened = await openCheckout(admin, order, payerEmail, returnOrigin);
      if (!opened) return json(502, { ok: false, code: 'payment_unavailable', message: PAY_DOWN });
      order = { ...order, mp_order_id: opened.mpOrderId, checkout_url: opened.checkoutUrl };
      checkoutUrl = opened.checkoutUrl;
    }
    return json(200, { ok: true, order, code: data.code, duplicate: data.duplicate === true, checkoutUrl });
  } catch (e) {
    console.error('create-order: error', e);
    return json(500, { ok: false, code: 'server', message: 'Algo salió mal. Inténtalo de nuevo.' });
  }
});
