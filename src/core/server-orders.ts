/**
 * Puente entre la app y el servidor (Supabase): convierte filas de la base en los tipos de la app,
 * arma lo que se manda a `create-order` y traduce las respuestas de las funciones del servidor.
 * Todo es lógica pura (sin red) para poder probarla.
 */
import type { AccessInfo } from './access';
import type { HandoffResult, Order, OrderLine, OrderMode, OrderStatus, PaymentState } from './orders';
import { parseDriverCard } from './drivers';
import type { PaymentMethod } from './payment';
import type { PlaceRequest } from './place-order';
import type { CartLine, LatLng, LedgerEntry, LedgerReason } from './types';

/** Una fila de la tabla `orders` tal como llega de Supabase. */
export type OrderRow = {
  id: string;
  number: string;
  branch_id: string;
  customer_id: string;
  mode: OrderMode;
  status: OrderStatus;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  coupon_code: string | null;
  delivery_fee: number;
  tip?: number;
  curbside?: { car: string; plate?: string; etaAt: string } | null;
  arrived_at?: string | null;
  scheduled_for?: string | null;
  parent_number?: string | null;
  total: number;
  points_earned: number;
  contact_name: string;
  contact_phone: string;
  delivery: {
    street: string;
    colonia: string;
    references?: string;
    point: LatLng;
    distanceKm: number;
    pinned?: boolean;
    access?: { community: string; method: AccessInfo['method']; notes?: string };
  } | null;
  reward: { id: string; name: string; points: number } | null;
  payment_ref: string | null;
  reviewed: boolean;
  created_at: string;
  payment_method: PaymentMethod;
  cash_change_for: number | null;
  cash_received_at: string | null;
  payment_state?: PaymentState;
  checkout_url?: string | null;
  driver?: unknown;
  preparing_at?: string | null;
  on_the_way_at?: string | null;
  kitchen_ready_at?: string | null;
  driver_arrived_at?: string | null;
  delivered_at?: string | null;
};

/** `handoffCode` solo lo conoce el cliente dueño del pedido; el equipo nunca lo recibe (queda vacío). */
export function orderFromRow(row: OrderRow, handoffCode = ''): Order {
  return {
    id: row.id,
    number: row.number,
    branchId: row.branch_id,
    createdAt: row.created_at,
    mode: row.mode,
    status: row.status,
    lines: row.lines ?? [],
    subtotal: row.subtotal,
    discount: row.discount,
    couponCode: row.coupon_code ?? undefined,
    deliveryFee: row.delivery_fee,
    tip: row.tip ?? 0,
    curbside: row.curbside ? { ...row.curbside, arrivedAt: row.arrived_at ?? undefined } : undefined,
    scheduledFor: row.scheduled_for ?? undefined,
    parentNumber: row.parent_number ?? undefined,
    total: row.total,
    pointsEarned: row.points_earned,
    contact: { name: row.contact_name, phone: row.contact_phone },
    delivery: row.delivery
      ? {
          street: row.delivery.street,
          colonia: row.delivery.colonia,
          references: row.delivery.references,
          point: row.delivery.point,
          distanceKm: row.delivery.distanceKm,
          pinned: row.delivery.pinned === true ? true : undefined,
          access: row.delivery.access ? { ...row.delivery.access } : undefined,
        }
      : undefined,
    reward: row.reward ?? undefined,
    handoffCode,
    reviewed: row.reviewed,
    paymentRef: row.payment_ref ?? undefined,
    paymentMethod: row.payment_method,
    cashChangeFor: row.cash_change_for ?? undefined,
    cashReceivedAt: row.cash_received_at ?? undefined,
    paymentState: row.payment_state,
    checkoutUrl: row.payment_state === 'pending' ? (row.checkout_url ?? undefined) : undefined,
    driver: parseDriverCard(row.driver),
    preparingAt: row.preparing_at ?? undefined,
    onTheWayAt: row.on_the_way_at ?? undefined,
    kitchenReadyAt: row.kitchen_ready_at ?? undefined,
    driverArrivedAt: row.driver_arrived_at ?? undefined,
    deliveredAt: row.delivered_at ?? undefined,
  };
}

export type LedgerRow = {
  id: string;
  delta: number;
  reason: LedgerReason;
  order_id: string | null;
  note: string | null;
  created_at: string;
};

export const ledgerFromRow = (r: LedgerRow): LedgerEntry => ({
  id: r.id,
  at: r.created_at,
  delta: r.delta,
  reason: r.reason,
  orderId: r.order_id ?? undefined,
  note: r.note ?? undefined,
});

/** Lo que el cliente armó en la app → lo que se manda a `create-order` (sin precios: el servidor los calcula). */
export function buildPlaceRequest(input: {
  clientRef: string;
  branchId: string;
  mode: OrderMode;
  lines: CartLine[];
  couponCode?: string;
  reward?: { id: string; choice?: string } | null;
  contact: { name: string; phone: string };
  delivery?: { street: string; colonia: string; references?: string; point: LatLng; pinned?: boolean; access?: AccessInfo };
  payment: { method: PaymentMethod; cashChangeFor?: number };
  tip?: number;
  curbside?: { car: string; plate?: string; etaAt: string };
  scheduledFor?: string;
  /** Adición: id del pedido al que se agrega (el servidor toma modo y datos de entrega de ese pedido). */
  addToOrderId?: string;
}): PlaceRequest {
  return {
    clientRef: input.clientRef,
    branchId: input.branchId,
    mode: input.mode,
    lines: input.lines.map((l) => ({ productId: l.productId, selection: l.selection, quantity: l.quantity, note: l.note })),
    couponCode: input.couponCode,
    reward: input.reward ?? undefined,
    contact: input.contact,
    delivery:
      input.mode === 'delivery' && input.delivery
        ? {
            street: input.delivery.street,
            colonia: input.delivery.colonia,
            references: input.delivery.references,
            point: input.delivery.point,
            pinned: input.delivery.pinned,
            // La foto del pase (passUri) vive en el teléfono y no se manda todavía.
            access: input.delivery.access
              ? { community: input.delivery.access.community, method: input.delivery.access.method, notes: input.delivery.access.notes }
              : undefined,
          }
        : undefined,
    payment: input.payment,
    curbside: input.mode === 'pickup' ? input.curbside : undefined,
    scheduledFor: input.scheduledFor,
    addToOrderId: input.addToOrderId,
    tip: input.mode === 'delivery' && input.tip && input.tip > 0 ? input.tip : undefined,
  };
}

/** Respuestas de `confirm_delivery` (código primero; en efectivo, después el cobro). Cualquier cosa rara se trata como "sin permiso". */
export function handoffFromRpc(value: unknown): HandoffResult {
  switch (value) {
    case 'ok':
    case 'wrong':
    case 'not_ready':
    case 'closed':
    case 'cash_pending':
    case 'cash_denied':
    case 'locked':
      return value;
    default:
      return 'denied';
  }
}

/** Respuestas de `advance_order`: 'ok' | 'invalid' (ese paso no toca) | 'denied'. */
export type AdvanceResult = 'ok' | 'invalid' | 'denied' | 'no_driver';
export const advanceFromRpc = (value: unknown): AdvanceResult => (value === 'ok' || value === 'invalid' || value === 'no_driver' ? value : 'denied');

/** El siguiente estado que el equipo puede darle a un pedido (el último paso, "entregado", solo sale del código). */
export function nextKitchenStatus(order: Pick<Order, 'mode' | 'status'>): OrderStatus | null {
  if (order.status === 'received') return 'preparing';
  if (order.status === 'preparing') return order.mode === 'pickup' ? 'ready' : 'on_the_way';
  return null;
}
