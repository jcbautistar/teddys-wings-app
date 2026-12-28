/**
 * Mercado Pago · Checkout Pro con la API de Orders. Solo lógica pura (sin red ni claves) para poder probarla;
 * las funciones de servidor (`supabase/functions/`) son las que hablan con Mercado Pago usando su Access Token.
 *
 * Flujo: el servidor crea una order en Mercado Pago → recibe `checkout_url` → la app lleva al cliente ahí a pagar →
 * Mercado Pago avisa por webhook (y la app también consulta) → el servidor confirma el pago en nuestra base.
 * Documentación: https://www.mercadopago.com.mx/developers/es/docs/checkout-pro-orders/create-order
 */

export const MP_API = 'https://api.mercadopago.com';

/** Minutos que se espera el pago antes de dar el pedido por vencido (igual que `expire_pending_orders` en la base). */
export const PAYMENT_WINDOW_MIN = 45;

/** Pesos enteros → texto con dos decimales, como lo pide Mercado Pago ("197.00"). */
export const mpAmount = (pesos: number) => pesos.toFixed(2);

/**
 * La app manda desde dónde se abre (para que Mercado Pago regrese ahí). Solo se aceptan https
 * (o http en localhost para desarrollo) y se usa únicamente el origen: nunca una ruta arbitraria.
 */
export function sanitizeReturnOrigin(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol === 'https:' || (u.protocol === 'http:' && local)) return u.origin;
  } catch {
    // no es una URL
  }
  return null;
}

export type MpOrderInput = {
  /** Id del pedido en nuestra base (va como `external_reference` para reconocerlo después). */
  orderId: string;
  /** Número corto, ej. "TW-101". */
  number: string;
  /** Total en pesos enteros. */
  total: number;
  branchName: string;
  payerEmail?: string | null;
  /** Origen (https) de la app web, ya limpio con `sanitizeReturnOrigin`. Sin esto no se pone URL de regreso. */
  returnOrigin?: string | null;
  /** Minutos para pagar. */
  expiresInMinutes?: number;
};

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** Cuerpo de `POST /v1/orders` para Checkout Pro. Un solo renglón con el total (ya incluye descuentos). */
export function buildMpOrderBody(i: MpOrderInput): Record<string, unknown> {
  const amount = mpAmount(i.total);
  const body: Record<string, unknown> = {
    type: 'online',
    processing_mode: 'manual',
    total_amount: amount,
    external_reference: i.orderId,
    description: `Pedido ${i.number} · Teddy's Wings ${i.branchName}`,
    expiration_time: `PT${i.expiresInMinutes ?? PAYMENT_WINDOW_MIN}M`,
    items: [{ title: `Pedido ${i.number} · Teddy's Wings`, unit_price: amount, quantity: 1 }],
  };
  if (i.payerEmail && EMAIL.test(i.payerEmail)) body.payer = { email: i.payerEmail };
  if (i.returnOrigin) {
    const base = `${i.returnOrigin}/order/${i.orderId}`;
    body.config = {
      online: {
        success_url: `${base}?pago=ok`,
        failure_url: `${base}?pago=error`,
        pending_url: `${base}?pago=pendiente`,
        auto_return: 'approved',
      },
    };
  }
  return body;
}

/** Cobro aparte por una propina que se agrega a un pedido ya pagado con tarjeta. La referencia es la propina, no el pedido. */
export function buildMpTipBody(i: MpOrderInput & { tipId: string }): Record<string, unknown> {
  const body = buildMpOrderBody(i);
  body.external_reference = i.tipId;
  body.description = `Propina del pedido ${i.number} · Teddy's Wings ${i.branchName}`;
  body.items = [{ title: `Propina para tu repartidor · pedido ${i.number}`, unit_price: mpAmount(i.total), quantity: 1 }];
  if (i.returnOrigin) {
    const back = (r: string) => `${i.returnOrigin}/order/${i.orderId}?propina=${i.tipId}&r=${r}`;
    body.config = { online: { success_url: back('ok'), failure_url: back('error'), pending_url: back('pendiente'), auto_return: 'approved' } };
  }
  return body;
}

/** Lo que usamos de una order de Mercado Pago. */
export type MpOrder = {
  id: string;
  status: string;
  statusDetail: string;
  externalReference: string | null;
  /** Pesos (puede traer centavos). */
  totalAmount: number | null;
  totalPaid: number | null;
  checkoutUrl: string | null;
};

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function parseMpOrder(raw: unknown): MpOrder | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const id = str(o.id);
  if (!id) return null;
  return {
    id,
    status: str(o.status) ?? '',
    statusDetail: str(o.status_detail) ?? '',
    externalReference: str(o.external_reference),
    totalAmount: num(o.total_amount),
    totalPaid: num(o.total_paid_amount),
    checkoutUrl: str(o.checkout_url),
  };
}

export type MpVerdict = 'paid' | 'failed' | 'expired' | 'pending';

/**
 * Qué significa el estado de la order para nosotros. Solo "processed + accredited" cuenta como pagado;
 * lo demás en proceso se sigue esperando, y un reembolso nunca se toma como pago.
 */
export function mpVerdict(o: Pick<MpOrder, 'status' | 'statusDetail'>): MpVerdict {
  if (o.status === 'processed' && (o.statusDetail === 'accredited' || o.statusDetail === 'partially_refunded')) return 'paid';
  if (o.status === 'failed') return 'failed';
  if (o.status === 'canceled' || o.status === 'cancelled' || o.status === 'expired') return 'expired';
  return 'pending';
}

/** Para las funciones: el texto de un error de Mercado Pago sin datos sensibles (solo códigos). */
export function mpErrorSummary(status: number, body: unknown): string {
  const errors = (body as { errors?: { code?: unknown; message?: unknown }[] } | null)?.errors;
  const detail = Array.isArray(errors)
    ? errors
        .slice(0, 3)
        .map((e) => `${String(e?.code ?? '?')}: ${String(e?.message ?? '').slice(0, 160)}`)
        .join(' | ')
    : '';
  return `Mercado Pago respondió ${status}${detail ? ` (${detail})` : ''}`;
}

// ───────────────────────── Firma de las notificaciones (webhook)

const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

/** Comparación en tiempo constante (no se filtra cuánto coincide). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let k = 0; k < a.length; k++) diff |= a.charCodeAt(k) ^ b.charCodeAt(k);
  return diff === 0;
}

/**
 * Valida el encabezado `x-signature` ("ts=…,v1=…"). Mercado Pago firma con HMAC-SHA256 (hex) el texto
 * `id:<data.id en minúsculas>;request-id:<x-request-id>;ts:<ts>;` usando la "clave secreta" de la aplicación
 * (Tus integraciones → Webhooks). Los pares vacíos se omiten.
 */
export async function verifyMpSignature(p: {
  signature: string | null;
  requestId: string | null;
  dataId: string | null;
  secret: string;
}): Promise<boolean> {
  const signature = p.signature?.trim();
  if (!signature || !p.secret) return false;
  let ts = '';
  let v1 = '';
  for (const part of signature.split(',')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const value = part.slice(eq + 1).trim();
    if (key === 'ts') ts = value;
    else if (key === 'v1') v1 = value;
  }
  if (!ts || !v1) return false;

  const pairs: string[] = [];
  const dataId = p.dataId?.trim();
  const requestId = p.requestId?.trim();
  if (dataId) pairs.push(`id:${dataId.toLowerCase()}`);
  if (requestId) pairs.push(`request-id:${requestId}`);
  pairs.push(`ts:${ts}`);
  const manifest = `${pairs.join(';')};`;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(p.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = hex(await crypto.subtle.sign('HMAC', key, enc.encode(manifest)));
  return safeEqual(mac, v1.toLowerCase());
}
