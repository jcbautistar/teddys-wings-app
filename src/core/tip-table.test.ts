import { describe, expect, it } from 'vitest';

import { buildMpTipBody } from './mercadopago';
import { saleFlags, type TableSale } from './table-sales';
import { canAddTip } from './tip';

const base = { mode: 'delivery', status: 'on_the_way', paymentMethod: 'card', paymentState: 'paid' } as const;

describe('propina mientras se espera', () => {
  it('se puede hasta que se entrega o se cobra', () => {
    expect(canAddTip(base)).toBe(true);
    expect(canAddTip({ ...base, status: 'delivered' })).toBe(false);
    expect(canAddTip({ ...base, status: 'cancelled' })).toBe(false);
    expect(canAddTip({ ...base, mode: 'pickup' })).toBe(false);
    expect(canAddTip({ ...base, paymentState: 'pending' })).toBe(false);
    expect(canAddTip({ ...base, paymentMethod: 'cash', paymentState: 'on_delivery' })).toBe(true);
    expect(canAddTip({ ...base, paymentMethod: 'cash', paymentState: 'on_delivery', cashReceivedAt: 'x' })).toBe(false);
  });
  it('el cobro lleva la referencia de la propina, no la del pedido', () => {
    const b = buildMpTipBody({ tipId: 'tip1', orderId: 'ord1', number: 'TW-1', total: 20, branchName: 'Calimaya', returnOrigin: 'https://x.mx' });
    expect(b.external_reference).toBe('tip1');
    expect(b.total_amount).toBe('20.00');
    expect(JSON.stringify(b.config)).toContain('/order/ord1?propina=tip1&r=ok');
  });
});

describe('avisos de puntos en mesa', () => {
  const now = Date.parse('2026-12-27T20:00:00Z');
  const sale = (id: string, customerId: string, staffId: string, daysAgo: number, k: Partial<TableSale> = {}): TableSale => ({
    id, customerId, staffId, at: new Date(now - daysAgo * 86_400_000).toISOString(), ticket: `1-${id}`, subtotal: 100, toPay: 100, pointsEarned: 100, pointsSpent: 0,
    rewardName: null, scanned: true, voided: false, customer: 'Ana', staff: 'Beto', ...k,
  });
  it('marca la tarjeta que se repite y la que siempre registra la misma persona', () => {
    const f = saleFlags([sale('1', 'c', 's', 0), sale('2', 'c', 's', 1), sale('3', 'c', 's', 2), sale('4', 'd', 's', 0)], now);
    expect(f.get('1')).toEqual(['Esta tarjeta sumó 3 veces en 7 días', 'Siempre la registra Beto']);
    expect(f.has('4')).toBe(false);
  });
  it('no cuenta lo anulado y avisa del código escrito a mano', () => {
    const f = saleFlags([sale('1', 'c', 's', 0), sale('2', 'c', 's', 1), sale('3', 'c', 's', 2, { voided: true }), sale('5', 'e', 's', 0, { scanned: false })], now);
    expect([...f.keys()]).toEqual(['5']);
  });
});
