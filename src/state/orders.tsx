import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import type { AccessInfo } from '@/core/access';
import { BRANCH } from '@/core/config';
import { makeHandoffCode, nextOrderNumber, nextStatus, type Order } from '@/core/orders';

import { useSession } from './session';
import { usePersistedState } from './storage';

export type NewOrder = Omit<Order, 'id' | 'number' | 'createdAt' | 'status' | 'branchId' | 'handoffCode'>;

type OrdersContext = {
  /** Más recientes primero. */
  orders: Order[];
  place: (input: NewOrder) => Order;
  /** Solo pruebas: avanza el pedido al siguiente estado, como si la cocina lo hiciera. */
  advance: (orderId: string) => void;
  /** Agrega o cambia los datos de acceso al fraccionamiento (ej. el QR cuando el repartidor ya va en camino). */
  setAccess: (orderId: string, access: AccessInfo | undefined) => void;
  /** Marca que el cliente ya fue a calificar en Google. */
  markReviewed: (orderId: string) => void;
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
        branchId: BRANCH.id,
        handoffCode: makeHandoffCode(),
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

  const setAccess = useCallback(
    (orderId: string, access: AccessInfo | undefined) =>
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId && o.delivery ? { ...o, delivery: { ...o.delivery, access } } : o)),
      ),
    [setOrders],
  );

  const markReviewed = useCallback(
    (orderId: string) => setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, reviewed: true } : o))),
    [setOrders],
  );

  const value = useMemo(
    () => ({ orders, place, advance, setAccess, markReviewed }),
    [orders, place, advance, setAccess, markReviewed],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrders(): OrdersContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrders debe usarse dentro de OrdersProvider');
  return v;
}
