import { describe, expect, it } from 'vitest';

import {
  buildMpOrderBody,
  mpAmount,
  mpErrorSummary,
  mpVerdict,
  parseMpOrder,
  sanitizeReturnOrigin,
  verifyMpSignature,
} from './mercadopago';

describe('mpAmount', () => {
  it('pone dos decimales', () => {
    expect(mpAmount(197)).toBe('197.00');
    expect(mpAmount(0)).toBe('0.00');
  });
});

describe('sanitizeReturnOrigin', () => {
  it('acepta https y se queda solo con el origen', () => {
    expect(sanitizeReturnOrigin('https://teddys.netlify.app/order/abc?x=1')).toBe('https://teddys.netlify.app');
  });
  it('acepta http solo en localhost', () => {
    expect(sanitizeReturnOrigin('http://localhost:8081/algo')).toBe('http://localhost:8081');
    expect(sanitizeReturnOrigin('http://ejemplo.com')).toBeNull();
  });
  it('rechaza esquemas raros, basura y textos largos', () => {
    expect(sanitizeReturnOrigin('javascript:alert(1)')).toBeNull();
    expect(sanitizeReturnOrigin('teddyswings://pago')).toBeNull();
    expect(sanitizeReturnOrigin('no es url')).toBeNull();
    expect(sanitizeReturnOrigin(42)).toBeNull();
    expect(sanitizeReturnOrigin(`https://a.com/${'x'.repeat(300)}`)).toBeNull();
  });
});

describe('buildMpOrderBody', () => {
  const base = { orderId: '11111111-2222-3333-4444-555555555555', number: 'TW-101', total: 197, branchName: 'Calimaya' };

  it('arma una order manual con el total y un solo renglón', () => {
    const b = buildMpOrderBody(base) as Record<string, any>;
    expect(b.type).toBe('online');
    expect(b.processing_mode).toBe('manual');
    expect(b.total_amount).toBe('197.00');
    expect(b.external_reference).toBe(base.orderId);
    expect(b.expiration_time).toBe('PT45M');
    expect(b.items).toEqual([{ title: "Pedido TW-101 · Teddy's Wings", unit_price: '197.00', quantity: 1 }]);
    expect(b.payer).toBeUndefined();
    expect(b.config).toBeUndefined();
  });

  it('el renglón siempre suma el total (requisito de Mercado Pago)', () => {
    const b = buildMpOrderBody({ ...base, total: 1234 }) as Record<string, any>;
    const sum = b.items.reduce((s: number, it: any) => s + Number(it.unit_price) * it.quantity, 0);
    expect(sum).toBe(Number(b.total_amount));
  });

  it('pone el correo solo si es válido', () => {
    expect((buildMpOrderBody({ ...base, payerEmail: 'a@b.com' }) as any).payer).toEqual({ email: 'a@b.com' });
    expect((buildMpOrderBody({ ...base, payerEmail: 'raro' }) as any).payer).toBeUndefined();
    expect((buildMpOrderBody({ ...base, payerEmail: null }) as any).payer).toBeUndefined();
  });

  it('con origen de regreso agrega las URLs y el regreso automático al aprobar', () => {
    const b = buildMpOrderBody({ ...base, returnOrigin: 'https://app.example.com' }) as any;
    expect(b.config.online.success_url).toBe(`https://app.example.com/order/${base.orderId}?pago=ok`);
    expect(b.config.online.failure_url).toContain('?pago=error');
    expect(b.config.online.pending_url).toContain('?pago=pendiente');
    expect(b.config.online.auto_return).toBe('approved');
  });
});

describe('parseMpOrder y mpVerdict', () => {
  it('lee la respuesta de crear order', () => {
    const o = parseMpOrder({
      id: 'ORD01ABC',
      status: 'created',
      status_detail: 'created',
      external_reference: 'ref-1',
      total_amount: '197.00',
      total_paid_amount: '0.00',
      checkout_url: 'https://www.mercadopago.com.mx/checkout/v1/redirect?order_id=ORD01ABC',
    });
    expect(o).toEqual({
      id: 'ORD01ABC',
      status: 'created',
      statusDetail: 'created',
      externalReference: 'ref-1',
      totalAmount: 197,
      totalPaid: 0,
      checkoutUrl: 'https://www.mercadopago.com.mx/checkout/v1/redirect?order_id=ORD01ABC',
    });
    expect(mpVerdict(o!)).toBe('pending');
  });

  it('rechaza lo que no es una order', () => {
    expect(parseMpOrder(null)).toBeNull();
    expect(parseMpOrder('x')).toBeNull();
    expect(parseMpOrder({ status: 'processed' })).toBeNull();
  });

  it('solo "processed + accredited" es pagado', () => {
    expect(mpVerdict({ status: 'processed', statusDetail: 'accredited' })).toBe('paid');
    expect(mpVerdict({ status: 'processed', statusDetail: 'partially_refunded' })).toBe('paid');
    expect(mpVerdict({ status: 'processed', statusDetail: 'refunded' })).toBe('pending');
    expect(mpVerdict({ status: 'refunded', statusDetail: 'refunded' })).toBe('pending');
    expect(mpVerdict({ status: 'action_required', statusDetail: 'waiting_payment' })).toBe('pending');
    expect(mpVerdict({ status: 'processing', statusDetail: 'in_process' })).toBe('pending');
  });

  it('fallido y cancelado/vencido', () => {
    expect(mpVerdict({ status: 'failed', statusDetail: 'high_risk' })).toBe('failed');
    expect(mpVerdict({ status: 'canceled', statusDetail: 'canceled' })).toBe('expired');
    expect(mpVerdict({ status: 'expired', statusDetail: 'expired' })).toBe('expired');
  });
});

describe('mpErrorSummary', () => {
  it('resume el error sin copiar todo el cuerpo', () => {
    expect(mpErrorSummary(400, { errors: [{ code: 'property_value', message: 'x'.repeat(500) }] })).toBe(
      `Mercado Pago respondió 400 (property_value: ${'x'.repeat(160)})`,
    );
    expect(mpErrorSummary(401, null)).toBe('Mercado Pago respondió 401');
  });
});

describe('verifyMpSignature', () => {
  // Valores calculados aparte con HMAC-SHA256 de Python (no con este código).
  const secret = 'your_secret_key_here';
  const requestId = '2066ca19-c6f1-498a-be75-1923005edd06';
  const dataId = 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3';
  const ts = '1742505638683';
  const good = '633f91233312dd391ec75fa0bea539cfc2d6c4918873305b84a96cc1c58db71c';
  const header = (h: string, t = ts) => `ts=${t},v1=${h}`;

  it('acepta una firma buena (el id se firma en minúsculas)', async () => {
    expect(await verifyMpSignature({ signature: header(good), requestId, dataId, secret })).toBe(true);
    expect(await verifyMpSignature({ signature: header(good), requestId, dataId: dataId.toLowerCase(), secret })).toBe(true);
  });

  it('sin id en la URL se firma solo request-id y ts', async () => {
    const h = '8a7b0cc777a8217c3bab41a50c95dc92debbc6f8448f1c967dfe10ac1cb8b894';
    expect(await verifyMpSignature({ signature: header(h), requestId, dataId: null, secret })).toBe(true);
  });

  it('rechaza clave equivocada, datos cambiados, hash cambiado y encabezados rotos', async () => {
    expect(await verifyMpSignature({ signature: header(good), requestId, dataId, secret: 'otra' })).toBe(false);
    expect(await verifyMpSignature({ signature: header(good), requestId, dataId: 'ORD_OTRA', secret })).toBe(false);
    expect(await verifyMpSignature({ signature: header(good), requestId: 'otro', dataId, secret })).toBe(false);
    expect(await verifyMpSignature({ signature: header(good, '1742505638684'), requestId, dataId, secret })).toBe(false);
    expect(await verifyMpSignature({ signature: header(good.replace(/.$/, '0')), requestId, dataId, secret })).toBe(false);
    expect(await verifyMpSignature({ signature: null, requestId, dataId, secret })).toBe(false);
    expect(await verifyMpSignature({ signature: 'basura', requestId, dataId, secret })).toBe(false);
    expect(await verifyMpSignature({ signature: `ts=${ts}`, requestId, dataId, secret })).toBe(false);
    expect(await verifyMpSignature({ signature: header(good), requestId, dataId, secret: '' })).toBe(false);
  });
});
