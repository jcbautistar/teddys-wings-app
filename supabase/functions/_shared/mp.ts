/**
 * Lo que comparten las funciones de pago: hablar con Mercado Pago y aplicar su resultado en nuestra base.
 * El Access Token de Mercado Pago vive SOLO en los secretos de la función (MP_ACCESS_TOKEN); nunca en el repo ni en la app.
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { MP_API, mpErrorSummary, mpVerdict, parseMpOrder, type MpOrder } from '../../../src/core/mercadopago';

export const hasMpToken = () => (Deno.env.get('MP_ACCESS_TOKEN') ?? '').length > 10;

/**
 * Llamada a la API de Mercado Pago. Nunca imprime el token.
 * `body` = undefined: sin cuerpo ni tipo; `null`: solo el encabezado JSON, sin cuerpo (así se pide cancelar una order).
 */
export async function mpRequest(method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${Deno.env.get('MP_ACCESS_TOKEN') ?? ''}`,
    Accept: 'application/json',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey;
  const res = await fetch(`${MP_API}${path}`, {
    method,
    headers,
    body: body === undefined || body === null ? undefined : JSON.stringify(body),
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // sin cuerpo
  }
  return { status: res.status, json };
}

/** Consulta una order de Mercado Pago. `notFound` = Mercado Pago no la conoce (ej. aviso de prueba). */
export async function getMpOrder(mpOrderId: string): Promise<{ ok: true; order: MpOrder } | { ok: false; notFound: boolean; why: string }> {
  const r = await mpRequest('GET', `/v1/orders/${encodeURIComponent(mpOrderId)}`);
  if (r.status === 404) return { ok: false, notFound: true, why: mpErrorSummary(r.status, r.json) };
  const order = r.status === 200 ? parseMpOrder(r.json) : null;
  if (!order) return { ok: false, notFound: false, why: mpErrorSummary(r.status, r.json) };
  return { ok: true, order };
}

export type SyncResult = 'paid' | 'pending' | 'failed' | 'expired' | 'mismatch' | 'error';

/**
 * Aplica en nuestra base lo que dice Mercado Pago de ese pedido. Se puede repetir sin problema (lo hacen el webhook
 * y la consulta de la app). Verifica que la order de Mercado Pago realmente sea de ESTE pedido.
 */
export async function applyMpOrder(admin: any, order: { id: string; mp_order_id: string | null }, mp: MpOrder): Promise<SyncResult> {
  if (mp.externalReference !== order.id || (order.mp_order_id && order.mp_order_id !== mp.id)) {
    console.error('mp: la order de Mercado Pago no corresponde al pedido', { pedido: order.id, mp: mp.id });
    return 'mismatch';
  }
  const verdict = mpVerdict(mp);
  if (verdict === 'pending') return 'pending';
  const { data, error } = await admin.rpc('apply_card_result', {
    p_order: order.id,
    p_result: verdict,
    p_mp_order: mp.id,
    p_paid: mp.totalPaid,
  });
  if (error) {
    console.error('mp: apply_card_result', error);
    return 'error';
  }
  if (data === 'amount_mismatch') {
    console.error('mp: el monto pagado no cubre el total', { pedido: order.id, pagado: mp.totalPaid });
    return 'mismatch';
  }
  return verdict;
}
