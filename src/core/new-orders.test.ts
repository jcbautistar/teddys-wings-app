import { describe, expect, it } from 'vitest';

import { newOrderAlert, staffHearsNewOrders } from './new-orders';

const o = (id: string, status: string) => ({ id, status }) as never;

describe('aviso de pedido nuevo', () => {
  it('suena cuando llega un pedido recibido que no se había visto', () => {
    const r = newOrderAlert(new Set(['a']), [o('a', 'received'), o('b', 'received')]);
    expect(r.ring).toBe(true);
    expect(r.freshIds).toEqual(['b']);
  });

  it('no suena si no hay pedidos nuevos (aunque cambien de estado)', () => {
    const r = newOrderAlert(new Set(['a', 'b']), [o('a', 'preparing'), o('b', 'received')]);
    expect(r.ring).toBe(false);
    expect(r.freshIds).toEqual([]);
  });

  it('un pedido que entra ya en preparación se registra pero no suena', () => {
    const r = newOrderAlert(new Set(), [o('c', 'preparing')]);
    expect(r.ring).toBe(false);
    expect(r.freshIds).toEqual(['c']);
  });

  it('con varios pedidos nuevos suena una sola vez (un solo aviso)', () => {
    const r = newOrderAlert(new Set(), [o('a', 'received'), o('b', 'received')]);
    expect(r.ring).toBe(true);
    expect(r.freshIds).toHaveLength(2);
  });

  it('lo oyen dueño, encargado y cocina; el repartidor no', () => {
    expect(staffHearsNewOrders('owner')).toBe(true);
    expect(staffHearsNewOrders('manager')).toBe(true);
    expect(staffHearsNewOrders('kitchen')).toBe(true);
    expect(staffHearsNewOrders('driver')).toBe(false);
  });
});
