import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { nextOrderNumber, nextStatus, type Order } from '@/core/orders';

import { useSession } from './session';
import { usePersistedState } from './storage';

export type NewOrder = Omit<Order, 'id' | 'number' | 'createdAt' | 'status'>;

type OrdersContext = {
  /** Más recientes primero. */
  orders: Order[];
  place: (input: NewOrder) => Order;
  /** Solo pruebas: avanza el pedido al siguiente estado, como si la cocina lo hiciera. */
  advance: (orderId: string) => void;
};

const Ctx = createContext<OrdersContext | null>(null);

/**
 * MODO DE PRUEBA: los pedidos se guardan en el teléfono. Con el servidor, cada
 * pedido llegará a Loyverse/cocina y su estado lo cambiará el personal.
 */
export function OrdersProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const [orders, setOrders] = usePersistedState<Order[]>(`tw:orders:${user?.id ?? 'anon'}`, []);

  const place = useCallback(
    (input: NewOrder): Order => {
      const order: Order = {
        ...input,
        id: `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        number: nextOrderNumber(orders),
        createdAt: new Date().toISOString(),
        status: 'received',
      };
      setOrders((prev) => [order, ...prev]);
      return order;
    },
    [orders, setOrders],
  );

  const advance = useCallback(
    (orderId: string) =>
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const next = nextStatus(o.mode, o.status);
          return next ? { ...o, status: next } : o;
        }),
      ),
    [setOrders],
  );

  const value = useMemo(() => ({ orders, place, advance }), [orders, place, advance]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrders(): OrdersContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrders debe usarse dentro de OrdersProvider');
  return v;
}
