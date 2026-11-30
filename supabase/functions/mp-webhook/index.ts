/**
 * Función de servidor `mp-webhook`: recibe el aviso de Mercado Pago ("Order") cuando cambia un pago.
 * No confía en el contenido del aviso: valida su firma (MP_WEBHOOK_SECRET) y SIEMPRE vuelve a preguntarle a Mercado Pago
 * (con MP_ACCESS_TOKEN) cómo está la order antes de marcar algo como pagado.
 *
 * URL para poner en Mercado Pago (Tus integraciones → Webhooks):
 *   https://qdgrxnxgwracccwwyydm.supabase.co/functions/v1/mp-webhook      (evento: Order)
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { verifyMpSignature } from '../../../src/core/mercadopago';
import { applyMpOrder, getMpOrder, hasMpToken } from '../_shared/mp';

const reply = (status: number, text = '') => new Response(text, { status });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply(405);
  try {
    const secret = Deno.env.get('MP_WEBHOOK_SECRET') ?? '';
    if (!secret || !hasMpToken()) {
      console.error('mp-webhook: faltan los secretos MP_WEBHOOK_SECRET o MP_ACCESS_TOKEN');
      return reply(503, 'sin configurar');
    }

    const url = new URL(req.url);
    let payload: any = null;
    try {
      payload = await req.json();
    } catch {
      // algunos avisos llegan sin cuerpo; el id viene en la URL
    }
    const dataId = url.searchParams.get('data.id') ?? (typeof payload?.data?.id === 'string' ? payload.data.id : null);

    const valid = await verifyMpSignature({
      signature: req.headers.get('x-signature'),
      requestId: req.headers.get('x-request-id'),
      dataId: url.searchParams.get('data.id') ?? dataId,
      secret,
    });
    if (!valid) {
      console.error('mp-webhook: firma inválida', { requestId: req.headers.get('x-request-id') });
      return reply(401, 'firma inválida');
    }
    if (!dataId) return reply(200, 'sin id');

    // Preguntarle a Mercado Pago; el aviso solo sirve para saber QUÉ order revisar.
    const got = await getMpOrder(dataId);
    if (!got.ok) {
      if (got.notFound) return reply(200, 'order desconocida'); // por ejemplo, el aviso de prueba del panel
      console.error('mp-webhook: no pude consultar la order', got.why);
      return reply(500, 'reintentar');
    }
    const mp = got.order;
    if (!mp.externalReference) return reply(200, 'sin referencia');

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: order, error } = await admin.from('orders').select('id, mp_order_id').eq('id', mp.externalReference).maybeSingle();
    if (error) {
      console.error('mp-webhook: leer pedido', error);
      return reply(500, 'reintentar');
    }
    if (!order) return reply(200, 'pedido desconocido');

    const result = await applyMpOrder(admin, order, mp);
    console.log('mp-webhook:', { pedido: order.id, mp: mp.id, estado: mp.status, resultado: result });
    return result === 'error' ? reply(500, 'reintentar') : reply(200, 'ok');
  } catch (e) {
    console.error('mp-webhook: error', e);
    return reply(500, 'reintentar');
  }
});
