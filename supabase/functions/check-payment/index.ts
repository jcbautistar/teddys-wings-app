/**
 * Función de servidor `check-payment`: la app la llama cuando el cliente regresa del pago (o toca "Ya pagué")
 * para no depender solo del aviso (webhook). Le pregunta a Mercado Pago cómo va la order de ESE pedido del cliente
 * y aplica el resultado. Responde con el pedido actualizado.
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { PAYMENT_WINDOW_MIN } from '../../../src/core/mercadopago';
import { applyMpOrder, getMpOrder, hasMpToken } from '../_shared/mp';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false, message: 'Método no permitido.' });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const { data: who, error: whoErr } = token ? await admin.auth.getUser(token) : { data: null, error: true };
    if (whoErr || !who?.user) return json(401, { ok: false, message: 'Inicia sesión.' });

    let body: any = null;
    try {
      body = await req.json();
    } catch {
      // se valida abajo
    }
    const orderId = typeof body?.orderId === 'string' && /^[0-9a-f-]{36}$/i.test(body.orderId) ? body.orderId : null;
    if (!orderId) return json(400, { ok: false, message: 'Falta el pedido.' });

    const read = () => admin.from('orders').select('*').eq('id', orderId).eq('customer_id', who.user.id).maybeSingle();
    let { data: order, error } = await read();
    if (error) {
      console.error('check-payment: leer', error);
      return json(500, { ok: false, message: 'No pudimos revisar tu pago.' });
    }
    if (!order) return json(404, { ok: false, message: 'No encontramos ese pedido.' });

    // Solo hay algo que preguntar si es tarjeta y aún no está pagada. (Un pago tardío de uno vencido también se revisa.)
    if (order.payment_method === 'card' && order.payment_state !== 'paid' && order.mp_order_id && hasMpToken(order.branch_id)) {
      const got = await getMpOrder(order.branch_id, order.mp_order_id);
      if (got.ok) {
        const result = await applyMpOrder(admin, order, got.order);
        // Pasó la ventana de pago y Mercado Pago sigue sin cobrarlo: se da por vencido.
        const ageMin = (Date.now() - new Date(order.created_at).getTime()) / 60000;
        if (result === 'pending' && order.payment_state === 'pending' && ageMin > PAYMENT_WINDOW_MIN + 5) {
          await admin.rpc('apply_card_result', { p_order: order.id, p_result: 'expired', p_mp_order: order.mp_order_id, p_paid: null });
        }
        ({ data: order } = await read());
      } else if (!got.notFound) {
        console.error('check-payment: consulta', got.why);
      }
    }
    return json(200, { ok: true, order });
  } catch (e) {
    console.error('check-payment: error', e);
    return json(500, { ok: false, message: 'Algo salió mal.' });
  }
});
