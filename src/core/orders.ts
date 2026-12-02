import type { AccessInfo } from './access';
import { describeSelection, unitPrice } from './options';
import { cashPending, type PaymentMethod } from './payment';
import { pointsForSubtotal } from './rewards';
import type { CartLine, LatLng, Product, Reward } from './types';

export type OrderMode = 'pickup' | 'delivery';
export type OrderStatus = 'received' | 'preparing' | 'ready' | 'on_the_way' | 'delivered' | 'cancelled';

export type OrderLine = {
  name: string;
  details: string[];
  note?: string;
  quantity: number;
  unitPrice: number;
  /** Línea gratis por canje de puntos. */
  isReward?: boolean;
};

export type Order = {
  id: string;
  /** Número corto que ve el cliente, ej. "TW-101". */
  number: string;
  /** Sucursal que prepara el pedido (define el enlace de reseña de Google). */
  branchId: string;
  createdAt: string;
  mode: OrderMode;
  status: OrderStatus;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  couponCode?: string;
  deliveryFee: number;
  total: number;
  pointsEarned: number;
  contact: { name: string; phone: string };
  delivery?: {
    street: string;
    colonia: string;
    references?: string;
    point: LatLng;
    distanceKm: number;
    /** Fraccionamiento o privada con caseta, si aplica. */
    access?: AccessInfo;
  };
  /** Recompensa canjeada con puntos en este pedido. */
  reward?: { id: string; name: string; points: number };
  /** Código de 4 dígitos que el cliente le dice al repartidor (o muestra en sucursal). */
  handoffCode: string;
  /** El cliente ya tocó "Calificar en Google" (solo para no insistirle). */
  reviewed?: boolean;
  /** Referencia del pago (simulada en modo de prueba). */
  paymentRef?: string;
  /** Tarjeta (Mercado Pago) o efectivo al recibir. Sin dato = tarjeta (pedidos anteriores). */
  paymentMethod?: PaymentMethod;
  /** Efectivo: con cuánto va a pagar el cliente (para llevar su cambio). Vacío = pago justo. */
  cashChangeFor?: number;
  /** Efectivo: cuándo recibió el dinero el repartidor o el encargado. Sin esto no se puede entregar. */
  cashReceivedAt?: string;
  /**
   * Tarjeta con Mercado Pago: 'pending' = esperando el pago (la cocina todavía no lo ve), 'paid', 'failed' o 'expired'.
   * Efectivo = 'on_delivery'. Sin dato = pedido anterior (ya pagado).
   */
  paymentState?: PaymentState;
  /** Página de pago de Mercado Pago de un pedido que espera pago. */
  checkoutUrl?: string;
};

export type PaymentState = 'pending' | 'paid' | 'failed' | 'expired' | 'on_delivery';

/** Tarjeta con Mercado Pago que todavía no se paga. */
export const awaitingPayment = (o: Pick<Order, 'paymentState'>) => o.paymentState === 'pending';
/** Tarjeta que no se completó (se rechazó o venció el tiempo): el pedido se cancela y no se cobra. */
export const paymentFailed = (o: Pick<Order, 'paymentState'>) => o.paymentState === 'failed' || o.paymentState === 'expired';

/** Lo que ve el cliente como estado: primero cómo va el pago, después el avance del pedido. */
export function orderStatusText(o: Pick<Order, 'status' | 'mode' | 'paymentState'>): string {
  if (awaitingPayment(o)) return 'Esperando tu pago';
  if (o.paymentState === 'expired') return 'Pago no completado';
  if (o.paymentState === 'failed') return 'Pago no aprobado';
  return statusLabel(o.status, o.mode);
}

/** Pasos del pedido. En pickup el paso 3 es "listo para recoger"; en delivery, "en camino". */
export const ORDER_FLOW: Record<OrderMode, OrderStatus[]> = {
  pickup: ['received', 'preparing', 'ready', 'delivered'],
  delivery: ['received', 'preparing', 'on_the_way', 'delivered'],
};

export function statusLabel(status: OrderStatus, mode: OrderMode): string {
  switch (status) {
    case 'received':
      return 'Pedido recibido';
    case 'preparing':
      return 'Preparando tu pedido';
    case 'ready':
      return 'Listo para recoger';
    case 'on_the_way':
      return 'En camino';
    case 'delivered':
      return mode === 'pickup' ? 'Entregado en sucursal' : 'Entregado';
    case 'cancelled':
      return 'Cancelado';
  }
}

/** Emoji animado de cada paso del pedido. */
export function statusEmoji(status: OrderStatus, mode: OrderMode): string {
  switch (status) {
    case 'received':
      return '☑️';
    case 'preparing':
      return '🧑‍🍳🍔';
    case 'ready':
      return mode === 'pickup' ? '🛍️🔥' : '🏍️🔥';
    case 'on_the_way':
      return '🏍️🔥';
    case 'delivered':
      return '✅';
    case 'cancelled':
      return '✖️';
  }
}

/** Tipo de movimiento del emoji en cada paso (lo dibuja la pantalla). */
export type EmojiMotion = 'pop' | 'wiggle' | 'ride' | 'bounce' | 'cheer' | 'none';

export function statusMotion(status: OrderStatus, mode: OrderMode): EmojiMotion {
  switch (status) {
    case 'received':
      return 'pop';
    case 'preparing':
      return 'wiggle';
    case 'ready':
      return mode === 'pickup' ? 'bounce' : 'ride';
    case 'on_the_way':
      return 'ride';
    case 'delivered':
      return 'cheer';
    case 'cancelled':
      return 'none';
  }
}

/** 'locked' (5 intentos fallidos, espera 10 min) y 'denied' (no es del equipo de esa sucursal) solo los responde el servidor. */
export type HandoffResult = 'ok' | 'wrong' | 'not_ready' | 'closed' | 'cash_pending' | 'locked' | 'denied';

/**
 * El equipo o el repartidor teclean el código que el cliente les dice.
 * Solo se puede entregar cuando el pedido ya está listo / en camino y, si es en efectivo,
 * después de marcar que se recibió el dinero.
 */
export function verifyHandoff(
  order: Pick<Order, 'status' | 'handoffCode' | 'paymentMethod' | 'cashReceivedAt'>,
  input: string,
): HandoffResult {
  if (!isActive(order)) return 'closed';
  if (order.status !== 'ready' && order.status !== 'on_the_way') return 'not_ready';
  if (cashPending(order)) return 'cash_pending';
  return input.replace(/\D/g, '') === order.handoffCode ? 'ok' : 'wrong';
}

/** Código de 4 dígitos (0000–9999). `random` se puede inyectar para pruebas. */
export function makeHandoffCode(random: () => number = Math.random): string {
  return String(Math.floor(random() * 10000)).padStart(4, '0');
}

export function nextStatus(mode: OrderMode, status: OrderStatus): OrderStatus | null {
  const flow = ORDER_FLOW[mode];
  const i = flow.indexOf(status);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

export const isActive = (o: Pick<Order, 'status'>) => o.status !== 'delivered' && o.status !== 'cancelled';

/** Pedidos que el equipo ya puede ver y preparar: en curso y ya pagados (o en efectivo). */
export const isKitchenOrder = (o: Pick<Order, 'status' | 'paymentState'>) => isActive(o) && !awaitingPayment(o);

/** Siguiente número de pedido en este teléfono (en producción lo asigna el servidor). */
export function nextOrderNumber(orders: Pick<Order, 'number'>[]): string {
  const nums = orders.map((o) => Number(o.number.replace(/\D/g, ''))).filter((n) => Number.isFinite(n));
  return `TW-${Math.max(100, ...nums) + 1}`;
}

export function toOrderLines(lines: CartLine[], getProduct: (id: string) => Product | undefined): OrderLine[] {
  const out: OrderLine[] = [];
  for (const line of lines) {
    const product = getProduct(line.productId);
    if (!product) continue;
    out.push({
      name: product.name,
      details: describeSelection(product, line.selection),
      note: line.note,
      quantity: line.quantity,
      unitPrice: unitPrice(product, line.selection),
    });
  }
  return out;
}

/** Línea de $0 que representa una recompensa canjeada. */
export function rewardLine(reward: Reward, choice?: string): OrderLine {
  return {
    name: reward.name,
    details: [choice, 'Canje de puntos'].filter((d): d is string => !!d),
    quantity: 1,
    unitPrice: 0,
    isReward: true,
  };
}

export function computeTotals(subtotal: number, discount: number, deliveryFee: number, pointsPer10?: number) {
  const food = Math.max(subtotal - discount, 0);
  return { total: food + deliveryFee, pointsEarned: pointsForSubtotal(food, pointsPer10) };
}
