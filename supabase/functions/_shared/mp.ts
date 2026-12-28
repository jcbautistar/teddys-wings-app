/**
 * Lo que comparten las funciones de pago: hablar con Mercado Pago y aplicar su resultado en nuestra base.
 * Cada sucursal cobra en SU cuenta de Mercado Pago. Las llaves viven SOLO en los secretos de la función; nunca en el repo ni en la app.
 */
// @ts-nocheck — se ejecuta en Deno (Supabase), no en la app.
import { MP_API, mpErrorSummary, mpVerdict, parseMpOrder, type MpOrder } from '../../../src/core/mercadopago';

/**
 * Terminación de los secretos de cada sucursal: MP_ACCESS_TOKEN / MP_WEBHOOK_SECRET (Calimaya) y …_SFR (San Francisco).
 * Una sucursal sin llave NO cobra con tarjeta: jamás se usa la cuenta de otra.
 */
const SECRET_SUFFIX: Record<string, string> = { calimaya: '', sfr: '_SFR' };
const secretFor = (name: string, branchId: string) => (branchId in SECRET_SUFFIX ? (Deno.env.get(`${name}${SECRET_SUFFIX[branchId]}`) ?? '').trim() : '');

export const hasMpToken = (branchId: string) => secretFor('MP_ACCESS_TOKEN', branchId).length > 10;
/** Sucursales que ya tienen sus dos llaves, con la clave que firma sus avisos. */
export const webhookBranches = () =>
  Object.keys(SECRET_SUFFIX)
    .filter(hasMpToken)
    .map((branchId) => ({ branchId, secret: secretFor('MP_WEBHOOK_SECRET', branchId) }))
    .filter((b) => b.secret);

/**
 * Llamada a la API de Mercado Pago. Nunca imprime el token.
 * `body` = undefined: sin cuerpo ni tipo; `null`: solo el encabezado JSON, sin cuerpo (así se pide cancelar una order).
 */
export async function mpRequest(branchId: string, method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretFor('MP_ACCESS_TOKEN', branchId)}`,
    Accept: 'application/json',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey;
  if (!hasMpToken(branchId)) return { status: 0, json: null }; // sin llave no se llama a nadie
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
export async function getMpOrder(branchId: string, mpOrderId: string): Promise<{ ok: true; order: MpOrder } | { ok: false; notFound: boolean; why: string }> {
  const r = await mpRequest(branchId, 'GET', `/v1/orders/${encodeURIComponent(mpOrderId)}`);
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

/** Igual que `applyMpOrder`, para una propina agregada después (tabla `order_tips`). */
export async function applyMpTip(admin: any, tip: { id: string; mp_order_id: string | null }, mp: MpOrder): Promise<SyncResult> {
  if (mp.externalReference !== tip.id || (tip.mp_order_id && tip.mp_order_id !== mp.id)) return 'mismatch';
  const verdict = mpVerdict(mp);
  if (verdict === 'pending') return 'pending';
  const { data, error } = await admin.rpc('apply_tip_result', { p_tip: tip.id, p_result: verdict, p_mp_order: mp.id, p_paid: mp.totalPaid });
  if (error) {
    console.error('mp: apply_tip_result', error);
    return 'error';
  }
  return data === 'amount_mismatch' ? 'mismatch' : verdict;
}
