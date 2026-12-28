/**
 * Función de servidor `mp-webhook`: recibe el aviso de Mercado Pago ("Order") cuando cambia un pago.
 * No confía en el contenido del aviso: valida su firma (MP_WEBHOOK_SECRET de cada sucursal) y SIEMPRE vuelve a preguntarle a Mercado Pago
 * (con MP_ACCESS_TOKEN) cómo está la order antes de marcar algo como pagado.
 *
 * Las dos cuentas usan la MISMA URL: la firma dice de qué sucursal viene el aviso.
 *
 * URL para poner en Mercado Pago (Tus integraciones → Webhooks):
 *   https://qdgrxnxgwracccwwyydm.supabase.co/functions/v1/mp-webhook      (evento: Order)
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { verifyMpSignature } from '../../../src/core/mercadopago';
import { applyMpOrder, applyMpTip, getMpOrder, webhookBranches } from '../_shared/mp';

const reply = (status: number, text = '') => new Response(text, { status });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply(405);
  try {
    const accounts = webhookBranches();
    if (accounts.length === 0) {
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

    let branchId: string | null = null;
    for (const a of accounts) {
      const valid = await verifyMpSignature({
        signature: req.headers.get('x-signature'),
        requestId: req.headers.get('x-request-id'),
        dataId,
        secret: a.secret,
      });
      if (valid) {
        branchId = a.branchId;
        break;
      }
    }
    if (!branchId) {
      console.error('mp-webhook: firma inválida', { requestId: req.headers.get('x-request-id') });
      return reply(401, 'firma inválida');
    }
    if (!dataId) return reply(200, 'sin id');

    // Preguntarle a Mercado Pago; el aviso solo sirve para saber QUÉ order revisar.
    const got = await getMpOrder(branchId, dataId);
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
    const { data: order, error } = await admin.from('orders').select('id, mp_order_id, branch_id').eq('id', mp.externalReference).maybeSingle();
    if (error) {
      console.error('mp-webhook: leer pedido', error);
      return reply(500, 'reintentar');
    }
    if (!order) {
      // No es un pedido: puede ser una propina que el cliente agregó después.
      const { data: tip, error: tipErr } = await admin.from('order_tips').select('id, mp_order_id, orders(branch_id)').eq('id', mp.externalReference).maybeSingle();
      if (tipErr) {
        console.error('mp-webhook: leer propina', tipErr);
        return reply(500, 'reintentar');
      }
      if (!tip) return reply(200, 'pedido desconocido');
      if (tip.orders?.branch_id !== branchId) return reply(200, 'otra sucursal');
      const done = await applyMpTip(admin, tip, mp);
      console.log('mp-webhook: propina', { propina: tip.id, mp: mp.id, estado: mp.status, resultado: done });
      return done === 'error' ? reply(500, 'reintentar') : reply(200, 'ok');
    }

    if (order.branch_id !== branchId) {
      console.error('mp-webhook: el pago llegó a la cuenta de otra sucursal', { pedido: order.id, sucursal: order.branch_id, cuenta: branchId });
      return reply(200, 'otra sucursal');
    }

    const result = await applyMpOrder(admin, order, mp);
    console.log('mp-webhook:', { pedido: order.id, mp: mp.id, estado: mp.status, resultado: result });
    return result === 'error' ? reply(500, 'reintentar') : reply(200, 'ok');
  } catch (e) {
    console.error('mp-webhook: error', e);
    return reply(500, 'reintentar');
  }
});
