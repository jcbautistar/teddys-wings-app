import { describe, expect, it } from 'vitest';

import type { Order } from './orders';
import { orderProgress, trackedOrders } from './progress';

const order = (over: Partial<Order>): Order =>
  ({
    id: 'a',
    number: 'TW-101',
    branchId: 'calimaya',
    createdAt: '2026-12-02T19:00:00Z',
    mode: 'pickup',
    status: 'received',
    lines: [],
    subtotal: 100,
    discount: 0,
    deliveryFee: 0,
    total: 100,
    pointsEarned: 0,
    contact: { name: 'Ana', phone: '7221234567' },
    handoffCode: '0000',
    ...over,
  }) as Order;

describe('progreso del pedido', () => {
  it('avanza paso a paso en recoger y en domicilio', () => {
    expect(orderProgress(order({ status: 'received' }))).toMatchObject({ steps: 4, filled: 1, label: 'Pedido recibido' });
    expect(orderProgress(order({ status: 'preparing' }))).toMatchObject({ filled: 2, label: 'Preparando tu pedido' });
    expect(orderProgress(order({ status: 'ready' }))).toMatchObject({ filled: 3, label: 'Listo para recoger' });
    expect(orderProgress(order({ mode: 'delivery', status: 'on_the_way' }))).toMatchObject({ filled: 3, label: 'En camino' });
    expect(orderProgress(order({ status: 'delivered' }))).toMatchObject({ filled: 4 });
  });

  it('con tarjeta sin pagar todavía no avanza ningún paso', () => {
    expect(orderProgress(order({ paymentState: 'pending' }))).toEqual({ steps: 4, filled: 0, label: 'Esperando tu pago', waitingPayment: true });
  });

  it('solo sigue los pedidos en curso, el más reciente primero', () => {
    const list = [
      order({ id: 'viejo', createdAt: '2026-12-02T18:00:00Z', status: 'preparing' }),
      order({ id: 'entregado', status: 'delivered' }),
      order({ id: 'cancelado', status: 'cancelled' }),
      order({ id: 'fallido', paymentState: 'failed', status: 'cancelled' }),
      order({ id: 'nuevo', createdAt: '2026-12-02T19:30:00Z', status: 'received' }),
      order({ id: 'sin-pagar', createdAt: '2026-12-02T19:10:00Z', paymentState: 'pending' }),
    ];
    expect(trackedOrders(list).map((o) => o.id)).toEqual(['nuevo', 'sin-pagar', 'viejo']);
    expect(trackedOrders([])).toEqual([]);
  });
});
