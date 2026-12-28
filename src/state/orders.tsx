import { FunctionsHttpError } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { AccessInfo } from '@/core/access';
import { cancelFromRpc, type CancelResult } from '@/core/cancel';
import { makeHandoffCode, nextOrderNumber, nextStatus, verifyHandoff, type HandoffResult, type Order } from '@/core/orders';
import { cashPending } from '@/core/payment';
import { TIP_ERROR, tipErrorText, type TipState } from '@/core/tip';
import { driverStepFromRpc, type DriverStep, type DriverStepResult } from '@/core/drivers';
import type { PlaceRequest } from '@/core/place-order';
import { closureMessage, parseClosure } from '@/core/closure';
import { getBranch } from '@/core/config';
import { getProduct } from '@/core/menu-data';
import { cartShortage, parsePieceStock } from '@/core/piece-stock';
import {
  advanceFromRpc,
  handoffFromRpc,
  nextKitchenStatus,
  orderFromRow,
  type AdvanceResult,
  type OrderRow,
} from '@/core/server-orders';

import { useRewards } from './rewards';
import { useLiveRefresh } from './realtime';
import { useSession } from './session';
import { useWorkBranch } from './work-branch';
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
/**
 * `checkoutUrl` solo viene con tarjeta real: la página de Mercado Pago donde hay que pagar.
 * `network` = no hubo respuesta del servidor (mala señal): ahí conviene reintentar con el mismo identificador de pedido.
 */
export type PlaceResponse = { ok: true; order: Order; checkoutUrl?: string } | { ok: false; message: string; network?: boolean };
/** Cambiar un pedido con tarjeta sin pagar a efectivo. `paid` = el pago de tarjeta sí se aprobó (no hubo cambio). */
export type SwitchResponse = { ok: true } | { ok: false; message: string; paid?: boolean };

export type TipResponse = { ok: true; tipId?: string; checkoutUrl?: string } | { ok: false; message: string };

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
  /** Repartidor: toma el pedido, sale o avisa que llegó. */
  driverStep: (orderId: string, step: DriverStep) => Promise<DriverStepResult>;
  /** Cocina: el pedido a domicilio ya está listo; le llega aviso al repartidor. */
  kitchenReady: (orderId: string) => Promise<boolean>;
  /** Agrega o cambia los datos de acceso al fraccionamiento (ej. el QR cuando el repartidor ya va en camino). */
  setAccess: (orderId: string, access: AccessInfo | undefined) => Promise<boolean>;
  /**
   * El equipo o el repartidor teclean el código que el cliente les dice (siempre primero). Con el código bueno y el
   * pedido listo o en camino, el pedido pasa a "Entregado". Si es en efectivo, con el código bueno responde
   * 'cash_pending' y quien cobra vuelve a llamar con `cashReceived` = true: eso marca el efectivo recibido y entrega.
   */
  confirmHandoff: (orderId: string, code: string, cashReceived?: boolean) => Promise<HandoffResult>;
  /**
   * Cancelar un pedido (Modo equipo). Solo el dueño cancela sin código; el resto del equipo necesita el código que el
   * dueño genera para ese pedido. `reason` queda guardado con el pedido.
   */
  cancelOrder: (orderId: string, code: string, reason: string) => Promise<CancelResult>;
  /** Cliente: pasa un pedido con tarjeta que no se pudo pagar a efectivo (el servidor cancela antes el cobro pendiente). */
  switchToCash: (orderId: string, cashChangeFor?: number) => Promise<SwitchResponse>;
  /** Cliente: agrega propina mientras espera. Con tarjeta regresa la página de pago; se suma cuando se aprueba. */
  addTip: (orderId: string, amount: number, cash: boolean, returnOrigin?: string) => Promise<TipResponse>;
  /** Pregunta si ya se pagó una propina con tarjeta. */
  checkTip: (tipId: string) => Promise<TipState | null>;
  /** Marca que el cliente ya fue a calificar en Google. */
  markReviewed: (orderId: string) => void;
  /** Tarjeta: le pregunta al servidor (que le pregunta a Mercado Pago) cómo va el pago de ese pedido. */
  checkPayment: (orderId: string) => Promise<void>;
  /** Cliente (pick up en auto): avisa a la cocina que ya llegó. Devuelve true si quedó avisado. */
  markArrived: (orderId: string) => Promise<boolean>;
  /** Equipo: ya llegó la primera lista de pedidos del servidor (para no avisar de los que ya estaban). */
  staffLoaded: boolean;
};

const Ctx = createContext<OrdersContext | null>(null);

const NETWORK_ERROR = 'No hay conexión con el servidor. Revisa tu internet e inténtalo otra vez.';
const GENERIC_ERROR = 'No pudimos hacer tu pedido. Inténtalo de nuevo.';
const ACTIVE = ['received', 'preparing', 'ready', 'on_the_way'];

/** Lee el mensaje en español que manda la función `create-order` cuando rechaza un pedido. */
async function placeErrorMessage(error: unknown): Promise<string> {
  return (await functionError(error)).message;
}

/** El servidor no guardó el pedido: ¿acaban de cerrar la tienda o de venderse las últimas piezas? null = otra cosa. */
async function whyRejected(request: PlaceRequest): Promise<string | null> {
  try {
    const [b, s] = await Promise.all([
      supabase.from('branches').select('closed, closed_until').eq('id', request.branchId).maybeSingle(),
      supabase.from('piece_stock').select('kind, pieces').eq('branch_id', request.branchId),
    ]);
    const closure = parseClosure(b.data, Date.now());
    if (closure) return closureMessage(closure, Date.now(), getBranch(request.branchId).schedule);
    const lines = request.lines.map((l, i) => ({ id: String(i), productId: l.productId, selection: l.selection, quantity: l.quantity }));
    return cartShortage(lines, getProduct, parsePieceStock(s.data ?? []));
  } catch {
    return null;
  }
}

/** Lo que respondió una función del servidor con error: su mensaje en español, su código y si fue por falta de conexión. */
async function functionError(error: unknown, fallback = GENERIC_ERROR): Promise<{ message: string; code?: string; network: boolean; order?: unknown }> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { message?: unknown; code?: unknown; order?: unknown };
      return {
        message: typeof body?.message === 'string' && body.message ? body.message : fallback,
        code: typeof body?.code === 'string' ? body.code : undefined,
        network: false,
        order: body?.order,
      };
    } catch {
      // cae al mensaje general
    }
    return { message: fallback, network: false };
  }
  return { message: NETWORK_ERROR, network: true };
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

  // Solo los pedidos de la sucursal con la que se trabaja (el dueño elige; el equipo, la suya).
  const { branchId: workBranch } = useWorkBranch();
  const staffBranch = staff ? workBranch : null;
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
        if (error) {
          const e = await functionError(error);
          const why = e.code === 'server' ? await whyRejected(request) : null;
          return { ok: false, message: why ?? e.message, network: e.network };
        }
        if (!data?.ok || !data.order) return { ok: false, message: typeof data?.message === 'string' ? data.message : GENERIC_ERROR };
        const order = orderFromRow(data.order as OrderRow, String(data.code ?? ''));
        setRemoteOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
        void refreshAll();
        return { ok: true, order, checkoutUrl: typeof data.checkoutUrl === 'string' ? data.checkoutUrl : undefined };
      } catch {
        return { ok: false, message: NETWORK_ERROR, network: true };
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

  const driverStep = useCallback(
    async (orderId: string, step: DriverStep): Promise<DriverStepResult> => {
      try {
        const { data, error } = await supabase.rpc('driver_step', { p_order: orderId, p_step: step });
        await refreshStaff();
        return error ? 'denied' : driverStepFromRpc(data);
      } catch {
        return 'denied';
      }
    },
    [refreshStaff],
  );

  const kitchenReady = useCallback(
    async (orderId: string): Promise<boolean> => {
      try {
        const { data, error } = await supabase.rpc('kitchen_ready', { p_order: orderId });
        await refreshStaff();
        return !error && data === 'ok';
      } catch {
        return false;
      }
    },
    [refreshStaff],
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
    async (orderId: string, code: string, cashReceived = false): Promise<HandoffResult> => {
      if (!server) {
        const order = localOrders.find((o) => o.id === orderId);
        if (!order) return 'closed';
        const result = verifyHandoff(order, code, cashReceived);
        if (result === 'ok') {
          const at = new Date().toISOString();
          setLocalOrders((prev) =>
            prev.map((o) => (o.id === orderId ? { ...o, status: 'delivered', cashReceivedAt: cashPending(o) ? at : o.cashReceivedAt } : o)),
          );
          // En efectivo los puntos se dan hasta que se entrega y se cobra (con tarjeta, al aprobarse el pago).
          if (order.paymentMethod === 'cash') earnFromOrder(order.subtotal - order.discount, order.id);
        }
        return result;
      }
      try {
        const { data, error } = await supabase.rpc('confirm_delivery', { p_order: orderId, p_code: code, p_cash_received: cashReceived });
        await refreshAll();
        return error ? 'denied' : handoffFromRpc(data);
      } catch {
        return 'denied';
      }
    },
    [server, localOrders, setLocalOrders, earnFromOrder, refreshAll],
  );

  const cancelOrder = useCallback(
    async (orderId: string, code: string, reason: string): Promise<CancelResult> => {
      const why = reason.trim();
      if (!server) {
        // "Probar sin cuenta": quien prueba actúa como dueño, así que cancela sin código.
        if (why.length < 3) return 'bad_reason';
        const order = localOrders.find((o) => o.id === orderId);
        if (!order || order.status === 'delivered' || order.status === 'cancelled') return 'closed';
        setLocalOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: 'cancelled' } : o)));
        return 'ok';
      }
      try {
        const { data, error } = await supabase.rpc('cancel_order', { p_order: orderId, p_code: code, p_reason: why });
        await refreshAll();
        return error ? 'denied' : cancelFromRpc(data);
      } catch {
        return 'denied';
      }
    },
    [server, localOrders, setLocalOrders, refreshAll],
  );

  const switchToCash = useCallback(
    async (orderId: string, cashChangeFor?: number): Promise<SwitchResponse> => {
      if (!server) return { ok: false, message: 'Esto solo funciona con una cuenta real.' };
      try {
        const { data, error } = await supabase.functions.invoke('switch-to-cash', { body: { orderId, cashChangeFor } });
        if (error) {
          const e = await functionError(error);
          await refreshMine(); // si el pago sí se aprobó, la pantalla se actualiza sola
          return { ok: false, message: e.message, paid: e.code === 'already_paid' };
        }
        await refreshAll();
        return data?.ok ? { ok: true } : { ok: false, message: typeof data?.message === 'string' ? data.message : GENERIC_ERROR };
      } catch {
        return { ok: false, message: NETWORK_ERROR };
      }
    },
    [server, refreshAll, refreshMine],
  );

  const addTip = useCallback(
    async (orderId: string, amount: number, cash: boolean, returnOrigin?: string): Promise<TipResponse> => {
      if (!server) return { ok: false, message: 'Esto solo funciona con una cuenta real.' };
      try {
        if (cash) {
          const { data, error } = await supabase.rpc('add_cash_tip', { p_order: orderId, p_amount: amount });
          await refreshMine();
          return !error && data === 'ok' ? { ok: true } : { ok: false, message: tipErrorText(error ? '' : data) };
        }
        const { data, error } = await supabase.functions.invoke('add-tip', { body: { orderId, amount, returnOrigin } });
        if (error) return { ok: false, message: (await functionError(error, TIP_ERROR)).message };
        return data?.ok ? { ok: true, tipId: data.tipId, checkoutUrl: data.checkoutUrl } : { ok: false, message: TIP_ERROR };
      } catch {
        return { ok: false, message: NETWORK_ERROR };
      }
    },
    [server, refreshMine],
  );

  const checkTip = useCallback(
    async (tipId: string): Promise<TipState | null> => {
      try {
        const { data, error } = await supabase.functions.invoke('add-tip', { body: { tipId } });
        if (error || !data?.ok) return null;
        await refreshMine();
        return data.state as TipState;
      } catch {
        return null;
      }
    },
    [refreshMine],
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

  const markArrived = useCallback(
    async (orderId: string): Promise<boolean> => {
      if (!server) {
        const at = new Date().toISOString();
        setLocalOrders((prev) => prev.map((o) => (o.id === orderId && o.curbside ? { ...o, curbside: { ...o.curbside, arrivedAt: at } } : o)));
        return true;
      }
      try {
        const { data, error } = await supabase.rpc('mark_arrived', { p_order: orderId });
        await refreshAll();
        return !error && (data === 'ok' || data === 'already');
      } catch {
        return false;
      }
    },
    [server, setLocalOrders, refreshAll],
  );

  const orders = server ? remoteOrders : localOrders;
  const staffOrders = server ? remoteStaffOrders : localOrders;

  const value = useMemo(
    () => ({ orders, server, staffOrders, place, advance, driverStep, kitchenReady, setAccess, markReviewed, confirmHandoff, cancelOrder, switchToCash, addTip, checkTip, checkPayment, markArrived, staffLoaded }),
    [orders, server, staffOrders, place, advance, driverStep, kitchenReady, setAccess, markReviewed, confirmHandoff, cancelOrder, switchToCash, addTip, checkTip, checkPayment, markArrived, staffLoaded],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrders(): OrdersContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrders debe usarse dentro de OrdersProvider');
  return v;
}
