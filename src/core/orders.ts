import { describeSelection, unitPrice } from './options';
import { pointsForSubtotal } from './rewards';
import type { CartLine, LatLng, Product } from './types';

export type OrderMode = 'pickup' | 'delivery';
export type OrderStatus = 'received' | 'preparing' | 'ready' | 'on_the_way' | 'delivered' | 'cancelled';

export type OrderLine = {
  name: string;
  details: string[];
  note?: string;
  quantity: number;
  unitPrice: number;
};

export type Order = {
  id: string;
  /** Número corto que ve el cliente, ej. "TW-101". */
  number: string;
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
  delivery?: { street: string; colonia: string; references?: string; point: LatLng; distanceKm: number };
  /** Referencia del pago (simulada en modo de prueba). */
  paymentRef?: string;
};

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

export function nextStatus(mode: OrderMode, status: OrderStatus): OrderStatus | null {
  const flow = ORDER_FLOW[mode];
  const i = flow.indexOf(status);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

export const isActive = (o: Pick<Order, 'status'>) => o.status !== 'delivered' && o.status !== 'cancelled';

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

export function computeTotals(subtotal: number, discount: number, deliveryFee: number) {
  const food = Math.max(subtotal - discount, 0);
  return { total: food + deliveryFee, pointsEarned: pointsForSubtotal(food) };
}
