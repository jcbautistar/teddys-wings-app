/**
 * Función de servidor `switch-to-cash`: el cliente intentó pagar con tarjeta, no le pasó (o ya no quiere), y pide pagar ESE
 * mismo pedido en efectivo. Antes de cambiarlo se cancela el cobro pendiente en Mercado Pago (para que no se le cobre
 * después por error); si Mercado Pago dice que el pago sí se aprobó, no se cambia y se confirma el pago de tarjeta.
 *
 * La regla de fondo vive en la base (`switch_order_to_cash`, solo service_role); esta función revisa quién es, el horario
 * y el monto, y habla con Mercado Pago. Responde { ok: true, order } o { ok: false, code, message }.
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { closedMessage, isOpenAt } from '../../../src/core/hours';
import { mpErrorSummary, mpVerdict } from '../../../src/core/mercadopago';
import { validateCashChangeFor } from '../../../src/core/payment';
import { BRANCHES } from '../../../src/core/config';
import { applyMpOrder, getMpOrder, hasMpToken, mpRequest } from '../_shared/mp';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (status: number, code: string, message: string) => json(status, { ok: false, code, message });

const MP_BUSY = 'No pudimos cancelar tu pago con tarjeta en este momento. Inténtalo de nuevo en un momento.';

const SWITCH_MESSAGES: Record<string, [number, string, string]> = {
  not_found: [404, 'not_found', 'No encontramos ese pedido.'],
  invalid: [409, 'invalid', 'Este pedido ya no se puede cambiar a efectivo.'],
  too_old: [409, 'too_old', 'Pasó demasiado tiempo. Haz tu pedido de nuevo.'],
  bad_amount: [422, 'cash', 'Con cuánto vas a pagar debe ser al menos el total del pedido.'],
  insufficient_points: [422, 'points', 'Ya no te alcanzan los puntos de tu recompensa. Haz tu pedido de nuevo sin ella.'],
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'bad_request', 'Método no permitido.');
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1) ¿Quién es?
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const { data: who, error: whoErr } = token ? await admin.auth.getUser(token) : { data: null, error: true };
    if (whoErr || !who?.user) return fail(401, 'auth', 'Inicia sesión.');
    const userId = who.user.id;

    // 2) Qué pidió.
    let body: any = null;
    try {
      body = await req.json();
    } catch {
      // se valida abajo
    }
    const orderId = typeof body?.orderId === 'string' && /^[0-9a-f-]{36}$/i.test(body.orderId) ? body.orderId : null;
    if (!orderId) return fail(400, 'bad_request', 'Falta el pedido.');
    const rawChange = body?.cashChangeFor;
    const changeText = rawChange === undefined || rawChange === null ? '' : String(rawChange);

    const read = () => admin.from('orders').select('*').eq('id', orderId).eq('customer_id', userId).maybeSingle();
    let { data: order, error } = await read();
    if (error) {
      console.error('switch-to-cash: leer', error);
      return fail(500, 'server', 'No pudimos revisar tu pedido. Inténtalo de nuevo.');
    }
    if (!order) return fail(404, 'not_found', 'No encontramos ese pedido.');

    // Ya está en efectivo: el cambio se repite sin problema (por si el cliente toca dos veces o se va la señal).
    if (order.payment_method === 'cash') return json(200, { ok: true, order, already: true });
    if (order.payment_method !== 'card' || !['pending', 'failed', 'expired'].includes(order.payment_state)) {
      return fail(409, 'invalid', 'Este pedido ya no se puede cambiar a efectivo.');
    }

    // 3) Monto y horario (igual que al hacer un pedido nuevo: en efectivo solo se pide cuando la sucursal está abierta).
    const problem = validateCashChangeFor(order.total, changeText);
    if (problem) return fail(422, 'cash', problem);
    const cashChangeFor = changeText.trim() === '' ? null : Number(changeText.replace(/\D/g, ''));

    const { data: settings } = await admin.from('app_settings').select('key, value').in('key', ['test_mode', 'review_user_id']);
    const setting = (key: string) => (settings ?? []).find((s: { key: string }) => s.key === key)?.value;
    const testMode = setting('test_mode') === true;
    const hoursOverride = setting('review_user_id') === userId; // cuenta de revisión de la App Store
    const branch = BRANCHES.find((b) => b.id === order.branch_id);
    if (!branch) return fail(409, 'branch', 'Esa sucursal todavía no recibe pedidos.');
    if (!testMode && !hoursOverride && !isOpenAt(new Date(), branch.schedule)) return fail(409, 'closed', closedMessage(new Date(), branch.schedule));

    // 4) Mercado Pago: que no quede un cobro vivo de este pedido.
    if (order.mp_order_id) {
      if (!hasMpToken(order.branch_id)) return fail(502, 'payment_unavailable', MP_BUSY); // sin llave no se puede asegurar que no se cobre doble
      const got = await getMpOrder(order.branch_id, order.mp_order_id);
      if (!got.ok && !got.notFound) {
        console.error('switch-to-cash: consulta', got.why);
        return fail(502, 'payment_unavailable', MP_BUSY);
      }
      if (got.ok) {
        const paidNow = async () => {
          // El pago sí se aprobó: se confirma como tarjeta y no se cambia nada.
          await applyMpOrder(admin, order, got.order);
          ({ data: order } = await read());
          return json(409, {
            ok: false,
            code: 'already_paid',
            message: 'Tu pago con tarjeta sí se aprobó, así que no hace falta pagar en efectivo. Tu pedido ya va a la cocina.',
            order,
          });
        };
        const verdict = mpVerdict(got.order);
        if (verdict === 'paid') return await paidNow();
        if (verdict === 'pending') {
          const cancel = await mpRequest(order.branch_id, 'POST', `/v1/orders/${encodeURIComponent(order.mp_order_id)}/cancel`, null, `${order.id}-cash`);
          const alreadyCanceled = cancel.status === 409 && JSON.stringify(cancel.json ?? '').includes('already_canceled');
          if (cancel.status !== 200 && !alreadyCanceled) {
            console.error('switch-to-cash: cancelar en Mercado Pago →', mpErrorSummary(cancel.status, cancel.json));
            // Quizá se pagó justo ahora (ya no se puede cancelar): se vuelve a consultar antes de rendirse.
            const again = await getMpOrder(order.branch_id, order.mp_order_id);
            if (again.ok && mpVerdict(again.order) === 'paid') {
              got.order = again.order;
              return await paidNow();
            }
            return fail(502, 'payment_unavailable', MP_BUSY);
          }
        }
        // 'failed' o 'expired': no hay nada que cancelar.
      }
    }

    // 5) Cambiar el pedido.
    const { data: res, error: rpcErr } = await admin.rpc('switch_order_to_cash', {
      p_order: orderId,
      p_user: userId,
      p_change_for: cashChangeFor,
    });
    if (rpcErr) {
      console.error('switch-to-cash: cambiar', rpcErr);
      return fail(500, 'server', 'No pudimos cambiar tu pedido. Inténtalo de nuevo.');
    }
    if (res !== 'ok' && res !== 'already') {
      const [status, code, message] = SWITCH_MESSAGES[String(res)] ?? [409, 'invalid', 'Este pedido ya no se puede cambiar a efectivo.'];
      return fail(status, code, message);
    }
    ({ data: order } = await read());
    return json(200, { ok: true, order });
  } catch (e) {
    console.error('switch-to-cash: error', e);
    return fail(500, 'server', 'Algo salió mal. Inténtalo de nuevo.');
  }
});
