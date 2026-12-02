import { FunctionsHttpError } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { AccessInfo } from '@/core/access';
import { makeHandoffCode, nextOrderNumber, nextStatus, verifyHandoff, type HandoffResult, type Order } from '@/core/orders';
import { verifyCashCollection, type CashResult } from '@/core/payment';
import type { PlaceRequest } from '@/core/place-order';
import {
  advanceFromRpc,
  cashFromRpc,
  handoffFromRpc,
  nextKitchenStatus,
  orderFromRow,
  type AdvanceResult,
  type OrderRow,
} from '@/core/server-orders';

import { useRewards } from './rewards';
import { useLiveRefresh } from './realtime';
import { useSession } from './session';
import { usePersistedState } from './storage';
import { supabase } from './supabase';

/** Pedido con precios ya calculados en el teléfono (solo se usa en "Probar sin cuenta", donde no hay servidor). */
export type NewOrder = Omit<Order, 'id' | 'number' | 'createdAt' | 'status' | 'branchId' | 'handoffCode'>;

export type PlaceInput = {
  /** Vista previa con precios, para el modo local. */
  preview: NewOrder;
  /** Lo que se manda al servidor, que vuelve a calcular todo (ver core/place-order.ts). */
  request: PlaceRequest;
  /** Dirección (https) de la app web, para que Mercado Pago regrese ahí después de pagar. */
  returnOrigin?: string;
};
/** `checkoutUrl` solo viene con tarjeta real: la página de Mercado Pago donde hay que pagar. */
export type PlaceResponse = { ok: true; order: Order; checkoutUrl?: string } | { ok: false; message: string };

type OrdersContext = {
  /** Mis pedidos, más recientes primero. */
  orders: Order[];
  /** true = cuenta real (los pedidos viven en el servidor). false = "Probar sin cuenta" (solo en este teléfono). */
  server: boolean;
  /** Pedidos en curso que le toca atender al equipo (su sucursal; el dueño, todas). */
  staffOrders: Order[];
  /** Hace el pedido. En el servidor, él recalcula todo y puede rechazarlo (agotado, fuera de zona, cerrado…). */
  place: (input: PlaceInput) => Promise<PlaceResponse>;
  /**
   * Equipo: pasa el pedido al siguiente paso (recibido → preparando → listo/en camino). "Entregado" solo sale de
   * `confirmHandoff`. En "Probar sin cuenta" avanza cualquier paso, como si lo hiciera la cocina.
   */
  advance: (orderId: string) => Promise<AdvanceResult>;
  /** Agrega o cambia los datos de acceso al fraccionamiento (ej. el QR cuando el repartidor ya va en camino). */
  setAccess: (orderId: string, access: AccessInfo | undefined) => Promise<boolean>;
  /**
   * El equipo o el repartidor teclean el código que el cliente les dice. Si es correcto (y el pedido ya
   * está listo o en camino, y cobrado si es en efectivo) el pedido pasa a "Entregado".
   */
  confirmHandoff: (orderId: string, code: string) => Promise<HandoffResult>;
  /** El repartidor (o el encargado en sucursal) marca que ya recibió el efectivo. */
  markCashReceived: (orderId: string) => Promise<CashResult>;
  /** Marca que el cliente ya fue a calificar en Google. */
  markReviewed: (orderId: string) => void;
  /** Tarjeta: le pregunta al servidor (que le pregunta a Mercado Pago) cómo va el pago de ese pedido. */
  checkPayment: (orderId: string) => Promise<void>;
  /** Equipo: ya llegó la primera lista de pedidos del servidor (para no avisar de los que ya estaban). */
  staffLoaded: boolean;
};

const Ctx = createContext<OrdersContext | null>(null);

const NETWORK_ERROR = 'No hay conexión con el servidor. Revisa tu internet e inténtalo otra vez.';
const GENERIC_ERROR = 'No pudimos hacer tu pedido. Inténtalo de nuevo.';
const ACTIVE = ['received', 'preparing', 'ready', 'on_the_way'];

/** Lee el mensaje en español que manda la función `create-order` cuando rechaza un pedido. */
async function placeErrorMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { message?: unknown };
      if (typeof body?.message === 'string' && body.message) return body.message;
    } catch {
      // cae al mensaje general
    }
    return GENERIC_ERROR;
  }
  return NETWORK_ERROR;
}

/**
 * Cuenta real: los pedidos viven en el servidor (Supabase), se actualizan en vivo y los crea la función `create-order`.
 * "Probar sin cuenta" (solo modo de prueba): todo queda en este teléfono, como antes.
 */
export function OrdersProvider({ children }: { children: ReactNode }) {
  const { user, staff, isDemo } = useSession();
  const { earnFromOrder } = useRewards();
  const server = !!user && !isDemo;
  const uid = user?.id ?? 'anon';

  // ───────── Modo local ("Probar sin cuenta")
  const [localOrders, setLocalOrders] = usePersistedState<Order[]>(`tw:orders:${uid}`, []);

  // ───────── Modo servidor
  const [remoteOrders, setRemoteOrders] = useState<Order[]>([]);
  const [remoteStaffOrders, setRemoteStaffOrders] = useState<Order[]>([]);
  const [staffLoaded, setStaffLoaded] = useState(false);

  const refreshMine = useCallback(async () => {
    if (!server) return;
    const { data: rows, error } = await supabase
      .from('orders')
      .select('*')
      .eq('customer_id', uid)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !rows) return;
    const codes = new Map<string, string>();
    if (rows.length > 0) {
      const { data } = await supabase
        .from('order_codes')
        .select('order_id, code')
        .in('order_id', rows.map((r) => r.id as string));
      for (const c of data ?? []) codes.set(c.order_id as string, c.code as string);
    }
    setRemoteOrders(rows.map((r) => orderFromRow(r as OrderRow, codes.get(r.id as string) ?? '')));
  }, [server, uid]);

  const staffBranch = staff?.branchId ?? null;
  const isStaff = server && !!staff;
  const refreshStaff = useCallback(async () => {
    if (!isStaff) return;
    let q = supabase
      .from('orders')
      .select('*')
      .in('status', ACTIVE)
      .in('payment_state', ['paid', 'on_delivery']) // la cocina no ve pedidos que todavía esperan pago
      .order('created_at', { ascending: true })
      .limit(100);
    if (staffBranch) q = q.eq('branch_id', staffBranch);
    const { data, error } = await q;
    if (error || !data) return;
    setRemoteStaffOrders(data.map((r) => orderFromRow(r as OrderRow)));
    setStaffLoaded(true);
  }, [isStaff, staffBranch]);

  useLiveRefresh({ channel: `orders-mine-${uid}`, table: 'orders', filter: `customer_id=eq.${uid}`, enabled: server, onChange: refreshMine });
  useLiveRefresh({
    channel: `orders-staff-${uid}`,
    table: 'orders',
    filter: staffBranch ? `branch_id=eq.${staffBranch}` : undefined,
    enabled: isStaff,
    onChange: refreshStaff,
  });

  const refreshAll = useCallback(() => Promise.all([refreshMine(), refreshStaff()]).then(() => undefined), [refreshMine, refreshStaff]);

  // Cuando cambia de cuenta, no se queda nada de la anterior.
  const [seenUid, setSeenUid] = useState(uid);
  if (seenUid !== uid) {
    setSeenUid(uid);
    setRemoteOrders([]);
    setRemoteStaffOrders([]);
    setStaffLoaded(false);
  }

  // ───────── Acciones
  const place = useCallback(
    async ({ preview, request, returnOrigin }: PlaceInput): Promise<PlaceResponse> => {
      if (!server) {
        const order: Order = {
          ...preview,
          id: `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          number: nextOrderNumber(localOrders),
          branchId: request.branchId,
          handoffCode: makeHandoffCode(),
          createdAt: new Date().toISOString(),
          status: 'received',
        };
        setLocalOrders((prev) => [order, ...prev]);
        return { ok: true, order };
      }
      try {
        const { data, error } = await supabase.functions.invoke('create-order', { body: { ...request, returnOrigin } });
        if (error) return { ok: false, message: await placeErrorMessage(error) };
        if (!data?.ok || !data.order) return { ok: false, message: typeof data?.message === 'string' ? data.message : GENERIC_ERROR };
        const order = orderFromRow(data.order as OrderRow, String(data.code ?? ''));
        setRemoteOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
        void refreshAll();
        return { ok: true, order, checkoutUrl: typeof data.checkoutUrl === 'string' ? data.checkoutUrl : undefined };
      } catch {
        return { ok: false, message: NETWORK_ERROR };
      }
    },
    [server, localOrders, setLocalOrders, refreshAll],
  );

  const advance = useCallback(
    async (orderId: string): Promise<AdvanceResult> => {
      if (!server) {
        setLocalOrders((prev) =>
          prev.map((o) => {
            if (o.id !== orderId) return o;
            const next = nextStatus(o.mode, o.status);
            return next ? { ...o, status: next } : o;
          }),
        );
        return 'ok';
      }
      const order = remoteStaffOrders.find((o) => o.id === orderId) ?? remoteOrders.find((o) => o.id === orderId);
      const next = order ? nextKitchenStatus(order) : null;
      if (!next) return 'invalid';
      try {
        const { data, error } = await supabase.rpc('advance_order', { p_order: orderId, p_status: next });
        await refreshAll();
        return error ? 'denied' : advanceFromRpc(data);
      } catch {
        return 'denied';
      }
    },
    [server, setLocalOrders, remoteStaffOrders, remoteOrders, refreshAll],
  );

  const setAccess = useCallback(
    async (orderId: string, access: AccessInfo | undefined): Promise<boolean> => {
      if (!server) {
        setLocalOrders((prev) =>
          prev.map((o) => (o.id === orderId && o.delivery ? { ...o, delivery: { ...o.delivery, access } } : o)),
        );
        return true;
      }
      try {
        const { data, error } = await supabase.rpc('set_order_access', {
          p_order: orderId,
          p_access: access ? { community: access.community, method: access.method, notes: access.notes ?? null } : null,
        });
        await refreshMine();
        return !error && data === 'ok';
      } catch {
        return false;
      }
    },
    [server, setLocalOrders, refreshMine],
  );

  const markReviewed = useCallback(
    (orderId: string) => {
      if (!server) {
        setLocalOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, reviewed: true } : o)));
        return;
      }
      setRemoteOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, reviewed: true } : o)));
      void supabase.from('orders').update({ reviewed: true }).eq('id', orderId).then(() => undefined);
    },
    [server, setLocalOrders],
  );

  const confirmHandoff = useCallback(
    async (orderId: string, code: string): Promise<HandoffResult> => {
      if (!server) {
        const order = localOrders.find((o) => o.id === orderId);
        if (!order) return 'closed';
        const result = verifyHandoff(order, code);
        if (result === 'ok') {
          setLocalOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'delivered' } : o)));
          // En efectivo los puntos se dan hasta que se entrega y se cobra (con tarjeta, al aprobarse el pago).
          if (order.paymentMethod === 'cash') earnFromOrder(order.subtotal - order.discount, order.id);
        }
        return result;
      }
      try {
        const { data, error } = await supabase.rpc('confirm_delivery', { p_order: orderId, p_code: code });
        await refreshAll();
        return error ? 'denied' : handoffFromRpc(data);
      } catch {
        return 'denied';
      }
    },
    [server, localOrders, setLocalOrders, earnFromOrder, refreshAll],
  );

  const markCashReceived = useCallback(
    async (orderId: string): Promise<CashResult> => {
      if (!server) {
        const order = localOrders.find((o) => o.id === orderId);
        if (!order) return 'closed';
        const result = verifyCashCollection(order);
        if (result === 'ok') {
          const at = new Date().toISOString();
          setLocalOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, cashReceivedAt: at } : o)));
        }
        return result;
      }
      try {
        const { data, error } = await supabase.rpc('mark_cash_received', { p_order: orderId });
        await refreshAll();
        return error ? 'denied' : cashFromRpc(data);
      } catch {
        return 'denied';
      }
    },
    [server, localOrders, setLocalOrders, refreshAll],
  );

  const checkPayment = useCallback(
    async (orderId: string): Promise<void> => {
      if (!server) return;
      try {
        await supabase.functions.invoke('check-payment', { body: { orderId } });
      } catch {
        // sin conexión: se vuelve a intentar solo
      }
      await refreshMine();
    },
    [server, refreshMine],
  );

  const orders = server ? remoteOrders : localOrders;
  const staffOrders = server ? remoteStaffOrders : localOrders;

  const value = useMemo(
    () => ({ orders, server, staffOrders, place, advance, setAccess, markReviewed, confirmHandoff, markCashReceived, checkPayment, staffLoaded }),
    [orders, server, staffOrders, place, advance, setAccess, markReviewed, confirmHandoff, markCashReceived, checkPayment, staffLoaded],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrders(): OrdersContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrders debe usarse dentro de OrdersProvider');
  return v;
}
