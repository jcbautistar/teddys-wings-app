import { describe, expect, it } from 'vitest';

import { awaitingPayment, isKitchenOrder, orderStatusText, paymentFailed, statusLabel } from './orders';
import { orderFromRow, type OrderRow } from './server-orders';

const row = (over: Partial<OrderRow> = {}): OrderRow => ({
  id: 'o1',
  number: 'TW-102',
  branch_id: 'calimaya',
  customer_id: 'u1',
  created_at: '2026-11-30T20:00:00Z',
  mode: 'pickup',
  status: 'received',
  lines: [],
  subtotal: 100,
  discount: 0,
  coupon_code: null,
  delivery_fee: 0,
  total: 100,
  points_earned: 0,
  contact_name: 'Ana',
  contact_phone: '7220000000',
  delivery: null,
  reward: null,
  reviewed: false,
  payment_ref: null,
  payment_method: 'card',
  cash_change_for: null,
  cash_received_at: null,
  payment_state: 'pending',
  checkout_url: 'https://www.mercadopago.com.mx/checkout/x',
  ...over,
});

describe('estado del pago', () => {
  it('pago pendiente: se avisa al cliente y no entra a cocina', () => {
    const o = orderFromRow(row());
    expect(awaitingPayment(o)).toBe(true);
    expect(isKitchenOrder(o)).toBe(false);
    expect(orderStatusText(o)).toBe('Esperando tu pago');
    expect(o.checkoutUrl).toContain('mercadopago');
  });

  it('pagado: entra a cocina y ya no guarda el enlace de pago', () => {
    const o = orderFromRow(row({ payment_state: 'paid' }));
    expect(awaitingPayment(o)).toBe(false);
    expect(isKitchenOrder(o)).toBe(true);
    expect(o.checkoutUrl).toBeUndefined();
    expect(orderStatusText(o)).toBe(statusLabel('received', 'pickup'));
  });

  it('efectivo: entra a cocina desde el inicio', () => {
    const o = orderFromRow(row({ payment_method: 'cash', payment_state: 'on_delivery', checkout_url: null }));
    expect(isKitchenOrder(o)).toBe(true);
    expect(paymentFailed(o)).toBe(false);
  });

  it('pago rechazado o vencido: se cancela con mensaje claro', () => {
    const failed = orderFromRow(row({ status: 'cancelled', payment_state: 'failed' }));
    const expired = orderFromRow(row({ status: 'cancelled', payment_state: 'expired' }));
    expect(paymentFailed(failed)).toBe(true);
    expect(paymentFailed(expired)).toBe(true);
    expect(orderStatusText(failed)).toBe('Pago no aprobado');
    expect(orderStatusText(expired)).toBe('Pago no completado');
    expect(isKitchenOrder(failed)).toBe(false);
  });
});
