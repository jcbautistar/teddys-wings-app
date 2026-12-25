/**
 * Armar un pedido DESDE EL SERVIDOR.
 *
 * El teléfono solo manda lo que el cliente eligió (productos, opciones, cantidades, cupón, recompensa, datos de entrega y
 * forma de pago). El servidor vuelve a calcular TODO con estas mismas reglas: precios, total, descuento, puntos, zona de
 * entrega, horario y agotados. Así, aunque alguien modifique la app, no puede pagar menos ni pedir fuera de zona.
 *
 * Esta lógica es pura (sin red ni base de datos) y se usa tal cual dentro de la función `create-order` de Supabase.
 */
import { soldOutInSelection } from './availability';
import { applyCoupon, type Coupon } from './coupons';
import { BRANCHES, CASH_PAYMENTS_ENABLED, type Branch } from './config';
import { checkDelivery, deliveryShortfall, distanceKm, minOrderMessage } from './delivery';
import { closedMessage, isOpenAt } from './hours';
import { PRODUCTS_BY_ID } from './menu-data';
import { normalizeSelection, validateSelection } from './options';
import { computeTotals, rewardLine, toOrderLines, type OrderLine, type OrderMode } from './orders';
import { validateCashChangeFor, type PaymentMethod } from './payment';
import { cleanPlate, etaInRange, validateCurbside } from './curbside';
import { scheduleValid } from './scheduled';
import { cleanTip } from './tip';
import { canRedeem, getReward, isRewardReady } from './rewards';
import type { CartLine, LatLng, Reward, Selection } from './types';
import { isMxPhone, normalizePhone } from './validation';

export type AccessMethodInput = 'meet_at_gate' | 'qr_pass' | 'guard_calls';

/** Lo que manda la app (ya limpio y validado en forma por `parsePlaceRequest`). */
export type PlaceRequest = {
  /** Identificador único del intento: si la app reintenta (mala señal), no se crea el pedido dos veces. */
  clientRef: string;
  branchId: string;
  mode: OrderMode;
  lines: { productId: string; selection: Selection; quantity: number; note?: string }[];
  couponCode?: string;
  reward?: { id: string; choice?: string };
  contact: { name: string; phone: string };
  delivery?: {
    street: string;
    colonia: string;
    references?: string;
    point: LatLng;
    /** El cliente puso el pin a mano en el mapa. */
    pinned?: boolean;
    access?: { community: string; method: AccessMethodInput; notes?: string };
  };
  payment: { method: PaymentMethod; cashChangeFor?: number };
  /** Propina para el repartidor en pesos (solo domicilio; 0 o ausente = sin propina). */
  tip?: number;
  /** Pick up en auto: datos del auto y hora estimada de llegada (solo pick up). */
  curbside?: { car: string; plate?: string; etaAt: string };
  /** Pedido programado (solo con la tienda cerrada): hora (ISO) en que lo quiere. */
  scheduledFor?: string;
  /** Adición: id del pedido original (el servidor lo revisa y toma de él modo y datos de entrega). */
  addToOrderId?: string;
};

/** Lo que el servidor sabe y la app no puede cambiar. */
export type PlaceContext = {
  now: Date;
  /** Modo de prueba del servidor: permite pedir fuera de horario y "pagar" con tarjeta simulada. */
  testMode: boolean;
  /** Cuenta de revisión de la App Store: puede pedir fuera de horario (todo lo demás se valida igual). */
  hoursOverride?: boolean;
  /** Llaves agotadas de ESA sucursal. */
  soldOut: readonly string[];
  /** Puntos que tiene el cliente. */
  pointsBalance: number;
  /** El cupón que escribió el cliente, ya buscado en la base (más los de ejemplo en modo de prueba). */
  coupons: Coupon[];
  /** Recompensas activas que definió el dueño. */
  rewards: Reward[];
  /** Puntos por cada $10 de comida (lo define el dueño). */
  pointsPer10: number;
  /** Referencia del pago simulado (solo modo de prueba). */
  testPaymentRef: string;
  /** Quién cobra las tarjetas: 'simulated' (pruebas) o 'mercadopago' (cobro real). Sin dato = simulado. */
  cardProvider?: 'simulated' | 'mercadopago';
  /** Es una adición a un pedido ya hecho: no se revisa horario ni mínimo de envío, no hay envío, propina, cupón ni recompensa. */
  addition?: { parentId: string; parentNumber: string };
  /** El dueño pausó el domicilio de esta sucursal (alta demanda): solo se puede recoger. */
  deliveryPaused?: boolean;
  /** ¿La sucursal está activa en la base? Manda sobre `comingSoon` (así se abre una sucursal sin volver a publicar el servidor). */
  branchActive?: boolean;
};

export type PlaceErrorCode =
  | 'bad_request'
  | 'branch'
  | 'closed'
  | 'product'
  | 'selection'
  | 'sold_out'
  | 'coupon'
  | 'points'
  | 'zone'
  | 'delivery_min'
  | 'delivery_paused'
  | 'cash'
  | 'card_unavailable';

export type PlaceFailure = { ok: false; code: PlaceErrorCode; message: string };

const fail = (code: PlaceErrorCode, message: string): PlaceFailure => ({ ok: false, code, message });

/** Pedido listo para guardarse. */
export type OrderRecord = {
  branchId: string;
  mode: OrderMode;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  couponCode: string | null;
  deliveryFee: number;
  tip: number;
  curbside: { car: string; plate?: string; etaAt: string } | null;
  scheduledFor: string | null;
  parentOrderId: string | null;
  parentNumber: string | null;
  total: number;
  pointsEarned: number;
  contactName: string;
  contactPhone: string;
  delivery: {
    street: string;
    colonia: string;
    references?: string;
    point: LatLng;
    distanceKm: number;
    pinned?: boolean;
    access?: { community: string; method: AccessMethodInput; notes?: string };
  } | null;
  reward: { id: string; name: string; points: number } | null;
  paymentMethod: PaymentMethod;
  cashChangeFor: number | null;
  paymentRef: string | null;
};

export type PlaceSuccess = {
  ok: true;
  record: OrderRecord;
  /** true = los puntos del pedido se abonan ya (tarjeta simulada aprobada). false = al entregar (efectivo) o al confirmarse el pago (Mercado Pago). */
  creditPointsNow: boolean;
  /** true = tarjeta con Mercado Pago: el pedido nace "esperando pago" y la cocina lo ve hasta que se confirme. */
  pendingPayment: boolean;
};

// ───────────────────────── Revisar la forma de lo que llega

const MAX_LINES = 30;
const MAX_QTY_PER_LINE = 20;
const MAX_TOTAL_QTY = 60;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, min: number, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length >= min && t.length <= max ? t : null;
};
const optText = (v: unknown, max: number): string | undefined | null => {
  if (v === undefined || v === null || v === '') return undefined;
  return text(v, 1, max);
};
const isCoord = (v: unknown, lim: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;

const ACCESS_METHODS: AccessMethodInput[] = ['meet_at_gate', 'qr_pass', 'guard_calls'];
const BAD = 'No pudimos leer tu pedido. Vuelve a intentarlo.';

export function parsePlaceRequest(raw: unknown): { ok: true; request: PlaceRequest } | PlaceFailure {
  if (!isRecord(raw)) return fail('bad_request', BAD);

  const clientRef = typeof raw.clientRef === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(raw.clientRef) ? raw.clientRef : null;
  const branchId = text(raw.branchId, 1, 40);
  const mode = raw.mode === 'pickup' || raw.mode === 'delivery' ? raw.mode : null;
  if (!clientRef || !branchId || !mode) return fail('bad_request', BAD);

  if (!Array.isArray(raw.lines) || raw.lines.length < 1 || raw.lines.length > MAX_LINES) {
    return fail('bad_request', 'Tu carrito está vacío o es demasiado grande.');
  }
  const lines: PlaceRequest['lines'] = [];
  let totalQty = 0;
  for (const l of raw.lines) {
    if (!isRecord(l)) return fail('bad_request', BAD);
    const productId = text(l.productId, 1, 80);
    const quantity = l.quantity;
    if (!productId || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_LINE) {
      return fail('bad_request', 'Hay una cantidad que no es válida en tu carrito.');
    }
    const note = optText(l.note, 200);
    if (note === null) return fail('bad_request', 'Una nota es demasiado larga.');
    const selection: Selection = {};
    if (l.selection !== undefined) {
      if (!isRecord(l.selection)) return fail('bad_request', BAD);
      for (const [group, ids] of Object.entries(l.selection)) {
        if (group.length > 40 || !Array.isArray(ids) || ids.length > 40) return fail('bad_request', BAD);
        const clean: string[] = [];
        for (const id of ids) {
          if (typeof id !== 'string' || id.length < 1 || id.length > 80) return fail('bad_request', BAD);
          clean.push(id);
        }
        selection[group] = clean;
      }
    }
    totalQty += quantity;
    lines.push({ productId, selection, quantity, note });
  }
  if (totalQty > MAX_TOTAL_QTY) return fail('bad_request', 'Son demasiados productos en un solo pedido.');

  const contactRaw = raw.contact;
  if (!isRecord(contactRaw)) return fail('bad_request', BAD);
  const contactName = text(contactRaw.name, 2, 80);
  const phoneRaw = typeof contactRaw.phone === 'string' ? contactRaw.phone : '';
  if (!contactName) return fail('bad_request', 'Escribe tu nombre.');
  if (!isMxPhone(phoneRaw)) return fail('bad_request', 'El celular debe tener 10 dígitos.');

  let delivery: PlaceRequest['delivery'];
  if (mode === 'delivery') {
    const d = raw.delivery;
    if (!isRecord(d)) return fail('bad_request', 'Falta la dirección de entrega.');
    const street = text(d.street, 3, 120);
    const colonia = text(d.colonia, 2, 80);
    const references = optText(d.references, 200);
    const p = d.point;
    if (!street || !colonia || references === null) return fail('bad_request', 'Revisa tu dirección de entrega.');
    if (!isRecord(p) || !isCoord(p.lat, 90) || !isCoord(p.lng, 180)) {
      return fail('bad_request', 'Falta la ubicación de entrega.');
    }
    let access: NonNullable<PlaceRequest['delivery']>['access'];
    if (d.access !== undefined && d.access !== null) {
      const a = d.access;
      if (!isRecord(a)) return fail('bad_request', BAD);
      const community = text(a.community, 2, 80);
      const notes = optText(a.notes, 200);
      const method = ACCESS_METHODS.find((m) => m === a.method);
      if (!community || !method || notes === null) return fail('bad_request', 'Revisa los datos de acceso al fraccionamiento.');
      access = { community, method, notes };
    }
    delivery = { street, colonia, references, point: { lat: p.lat, lng: p.lng }, pinned: d.pinned === true ? true : undefined, access };
  }

  const couponCode = optText(raw.couponCode, 40);
  if (couponCode === null) return fail('bad_request', BAD);

  let reward: PlaceRequest['reward'];
  if (raw.reward !== undefined && raw.reward !== null) {
    if (!isRecord(raw.reward)) return fail('bad_request', BAD);
    const id = text(raw.reward.id, 1, 40);
    const choice = optText(raw.reward.choice, 60);
    if (!id || choice === null) return fail('bad_request', BAD);
    reward = { id, choice };
  }

  let curbside: PlaceRequest['curbside'];
  if (mode === 'pickup' && raw.curbside !== undefined && raw.curbside !== null) {
    const c = raw.curbside;
    if (!isRecord(c)) return fail('bad_request', BAD);
    const car = typeof c.car === 'string' ? c.car.trim() : '';
    const plate = typeof c.plate === 'string' && c.plate.trim() ? cleanPlate(c.plate) : undefined;
    const etaAt = typeof c.etaAt === 'string' ? c.etaAt : null;
    if (Object.keys(validateCurbside({ car, plate: plate ?? '', etaAt })).length > 0) {
      return fail('bad_request', 'Revisa los datos de tu auto y la hora a la que llegas.');
    }
    curbside = { car, plate, etaAt: etaAt! };
  }
  const scheduledFor = typeof raw.scheduledFor === 'string' && Number.isFinite(Date.parse(raw.scheduledFor)) ? new Date(raw.scheduledFor).toISOString() : undefined;
  if (raw.scheduledFor !== undefined && raw.scheduledFor !== null && !scheduledFor) return fail('bad_request', BAD);

  const addToOrderId =
    typeof raw.addToOrderId === 'string' && /^[0-9a-f-]{36}$/i.test(raw.addToOrderId) ? raw.addToOrderId : undefined;
  if (raw.addToOrderId !== undefined && raw.addToOrderId !== null && !addToOrderId) return fail('bad_request', BAD);

  const tip = cleanTip(raw.tip);
  if (tip === null) return fail('bad_request', 'La propina no es válida.');

  const pay = raw.payment;
  if (!isRecord(pay) || (pay.method !== 'card' && pay.method !== 'cash')) return fail('bad_request', 'Elige cómo vas a pagar.');
  let cashChangeFor: number | undefined;
  if (pay.cashChangeFor !== undefined && pay.cashChangeFor !== null) {
    const n = pay.cashChangeFor;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 999_999) {
      return fail('cash', 'Escribe con cuánto vas a pagar usando solo números.');
    }
    cashChangeFor = n;
  }

  return {
    ok: true,
    request: {
      clientRef,
      branchId,
      mode,
      lines,
      couponCode,
      reward,
      contact: { name: contactName, phone: normalizePhone(phoneRaw) },
      delivery,
      payment: { method: pay.method, cashChangeFor },
      tip: tip > 0 ? tip : undefined,
      curbside,
      scheduledFor,
      addToOrderId,
    },
  };
}

// ───────────────────────── Calcular el pedido

/** Sucursales que se pueden elegir (la lista vive en config.ts; el servidor no acepta otras). */
export function findOrderableBranch(id: string, branches: Branch[] = BRANCHES): Branch | null {
  const b = branches.find((x) => x.id === id);
  return b && !b.comingSoon ? b : null;
}

export function buildOrder(req: PlaceRequest, ctx: PlaceContext): PlaceSuccess | PlaceFailure {
  const known = BRANCHES.find((b) => b.id === req.branchId) ?? null;
  const branch = ctx.branchActive === undefined ? findOrderableBranch(req.branchId) : ctx.branchActive ? known : null;
  if (!branch) return fail('branch', 'Esa sucursal todavía no recibe pedidos.');

  // Horario: abierto = pedido normal. Cerrado = solo si programó una hora válida (la cuenta de revisión y el modo de prueba también pueden pedir ya).
  const openNow = isOpenAt(ctx.now, branch.schedule);
  let scheduledFor: string | null = null;
  if (!openNow && !ctx.addition) {
    if (req.scheduledFor) {
      if (!scheduleValid(req.scheduledFor, ctx.now, branch.schedule)) return fail('closed', 'Esa hora ya no está disponible. Elige otra.');
      scheduledFor = new Date(req.scheduledFor).toISOString();
    } else if (!ctx.testMode && !ctx.hoursOverride) {
      return fail('closed', closedMessage(ctx.now, branch.schedule));
    }
  }

  // Productos: existen, la selección es válida y nada está agotado.
  const cartLines: CartLine[] = [];
  for (const [i, l] of req.lines.entries()) {
    const product = PRODUCTS_BY_ID[l.productId];
    if (!product) return fail('product', 'Uno de los productos ya no está en el menú. Revisa tu carrito.');
    const selection = normalizeSelection(product, l.selection);
    const problems = validateSelection(product, selection);
    if (problems.length > 0) return fail('selection', `${product.name}: ${problems[0]}`);
    const gone = soldOutInSelection(product, selection, ctx.soldOut);
    if (gone.length > 0) return fail('sold_out', `Se agotó: ${gone.join(', ')}. Revisa tu carrito.`);
    cartLines.push({ id: String(i), productId: product.id, selection, quantity: l.quantity, note: l.note });
  }
  const orderLines = toOrderLines(cartLines, (id) => PRODUCTS_BY_ID[id]);
  const subtotal = orderLines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

  // Cupón.
  let discount = 0;
  let couponCode: string | null = null;
  if (req.couponCode && !ctx.addition) {
    const c = applyCoupon(req.couponCode, subtotal, ctx.coupons, ctx.now);
    if (!c.ok) return fail('coupon', c.reason);
    discount = c.discount;
    couponCode = c.coupon.code;
  }

  // Recompensa con puntos (va gratis; los puntos se descuentan al crear el pedido).
  let reward: OrderRecord['reward'] = null;
  if (req.reward && !ctx.addition) {
    const r = getReward(req.reward.id, ctx.rewards);
    if (!r || !isRewardReady(r, req.reward.choice)) return fail('points', 'Esa recompensa ya no está disponible. Elígela de nuevo.');
    if (!canRedeem(ctx.pointsBalance, r)) return fail('points', 'Ya no te alcanzan los puntos para esa recompensa.');
    reward = { id: r.id, name: r.name, points: r.points };
    orderLines.push(rewardLine(r, req.reward.choice));
  }

  // Entrega a domicilio: solo dentro de la zona de la sucursal.
  let delivery: OrderRecord['delivery'] = null;
  if (req.mode === 'delivery') {
    if (ctx.deliveryPaused && !ctx.addition) return fail('delivery_paused', 'Por ahora no hacemos entregas a domicilio en esta sucursal. Puedes recoger tu pedido en la sucursal.');
    const d = req.delivery!;
    const check = checkDelivery(d.point, branch.delivery.center, branch.delivery.radiusKm);
    if (check.mode !== 'free_delivery') {
      return fail('zone', `Tu ubicación está fuera de la zona de entrega (${branch.delivery.radiusKm} km). Puedes recoger en la sucursal.`);
    }
    // Pedido mínimo para envío gratis: se mide con lo que realmente paga de comida (ya con cupón).
    const short = ctx.addition ? 0 : deliveryShortfall(Math.max(subtotal - discount, 0), branch.delivery.minOrder);
    if (short > 0) return fail('delivery_min', minOrderMessage(branch.delivery.minOrder, short));
    delivery = {
      street: d.street,
      colonia: d.colonia,
      references: d.references,
      point: d.point,
      // El radio se mide desde el centro de la zona; el camino del repartidor, desde el local.
      distanceKm: Math.round(distanceKm(d.point, branch.location) * 100) / 100,
      pinned: d.pinned,
      access: d.access,
    };
  }

  // Pick up en auto: la hora de llegada es la programada, o debe estar cerca de ahora.
  let curbside: OrderRecord['curbside'] = null;
  if (req.mode === 'pickup' && req.curbside && !ctx.addition) {
    const etaAt = scheduledFor ?? req.curbside.etaAt;
    if (!scheduledFor && !etaInRange(etaAt, ctx.now)) return fail('bad_request', 'Esa hora de llegada ya pasó. Elige otra.');
    curbside = { car: req.curbside.car, plate: req.curbside.plate, etaAt };
  }

  // Propina: solo en pedidos a domicilio.
  const tip = req.mode === 'delivery' && !ctx.addition ? (req.tip ?? 0) : 0;
  const { total, pointsEarned } = computeTotals(subtotal, discount, 0, ctx.pointsPer10, tip);

  // Forma de pago.
  const method = req.payment.method;
  let cashChangeFor: number | null = null;
  let paymentRef: string | null = null;
  let pendingPayment = false;
  if (method === 'cash') {
    if (!CASH_PAYMENTS_ENABLED) return fail('cash', 'Por ahora no recibimos pagos en efectivo.');
    const problem = validateCashChangeFor(total, req.payment.cashChangeFor === undefined ? '' : String(req.payment.cashChangeFor));
    if (problem) return fail('cash', problem);
    cashChangeFor = req.payment.cashChangeFor ?? null;
  } else if (ctx.cardProvider === 'mercadopago') {
    // Cobro real: el pedido espera a que Mercado Pago confirme el pago.
    if (total < 1) return fail('bad_request', 'El total de tu pedido no es válido. Revisa tu carrito.');
    pendingPayment = true;
  } else {
    // Tarjeta simulada: solo en modo de prueba.
    if (!ctx.testMode) return fail('card_unavailable', 'El pago con tarjeta se activa muy pronto. Por ahora paga en efectivo.');
    paymentRef = ctx.testPaymentRef;
  }

  return {
    ok: true,
    pendingPayment,
    creditPointsNow: method === 'card' && !pendingPayment,
    record: {
      branchId: branch.id,
      mode: req.mode,
      lines: orderLines,
      subtotal,
      discount,
      couponCode,
      deliveryFee: 0,
      tip,
      curbside,
      scheduledFor,
      parentOrderId: ctx.addition?.parentId ?? null,
      parentNumber: ctx.addition?.parentNumber ?? null,
      total,
      pointsEarned,
      contactName: req.contact.name,
      contactPhone: req.contact.phone,
      delivery,
      reward,
      paymentMethod: method,
      cashChangeFor,
      paymentRef,
    },
  };
}
