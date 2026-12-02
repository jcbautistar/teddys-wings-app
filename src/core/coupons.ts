import { formatMXN } from './money';

export type Coupon = {
  code: string;
  description: string;
  type: 'percent' | 'fixed';
  /** Porcentaje (ej. 10) o monto en pesos, según `type`. */
  value: number;
  minSubtotal?: number;
  /** ISO 8601. Después de esta fecha ya no sirve. */
  expiresAt?: string;
  active: boolean;
  /** Usos permitidos en total y por cliente (sin dato = sin límite). */
  maxUses?: number;
  maxUsesPerUser?: number;
  /** Cuántas veces se ha usado (lo cuenta el servidor). */
  usedTotal?: number;
  usedByUser?: number;
};

export type CouponResult = { ok: true; coupon: Coupon; discount: number } | { ok: false; reason: string };

export const normalizeCode = (s: string) => s.replace(/\s+/g, '').toUpperCase();

/** Valida un cupón contra una lista y calcula el descuento (nunca mayor al subtotal). */
export function applyCoupon(code: string, subtotal: number, coupons: Coupon[], now: Date = new Date()): CouponResult {
  const wanted = normalizeCode(code);
  if (!wanted) return { ok: false, reason: 'Escribe tu código.' };
  const coupon = coupons.find((c) => normalizeCode(c.code) === wanted && c.active);
  if (!coupon) return { ok: false, reason: 'Ese cupón no existe o ya no está disponible.' };
  if (coupon.expiresAt && now.getTime() > new Date(coupon.expiresAt).getTime()) {
    return { ok: false, reason: 'Ese cupón ya venció.' };
  }
  if (coupon.maxUses && (coupon.usedTotal ?? 0) >= coupon.maxUses) {
    return { ok: false, reason: 'Ese cupón ya se agotó.' };
  }
  if (coupon.maxUsesPerUser && (coupon.usedByUser ?? 0) >= coupon.maxUsesPerUser) {
    return { ok: false, reason: coupon.maxUsesPerUser === 1 ? 'Ya usaste este cupón.' : 'Ya alcanzaste el límite de uso de este cupón.' };
  }
  if (coupon.minSubtotal && subtotal < coupon.minSubtotal) {
    return { ok: false, reason: `Este cupón pide un pedido de al menos ${formatMXN(coupon.minSubtotal)}.` };
  }
  const raw = coupon.type === 'percent' ? Math.floor((subtotal * coupon.value) / 100) : coupon.value;
  const discount = Math.min(Math.max(raw, 0), subtotal);
  if (discount <= 0) return { ok: false, reason: 'Este cupón no aplica a tu pedido.' };
  return { ok: true, coupon, discount };
}

/**
 * CUPONES DE EJEMPLO, solo para pruebas (TEST_MODE). Los reales los creará el
 * dueño desde su panel cuando conectemos el servidor.
 */
export const SAMPLE_COUPONS: Coupon[] = [
  { code: 'PRUEBA10', description: '10% de descuento', type: 'percent', value: 10, active: true },
  { code: 'TEDDY20', description: '$20 de descuento en pedidos desde $120', type: 'fixed', value: 20, minSubtotal: 120, active: true },
  { code: 'VENCIDO', description: 'Cupón vencido de ejemplo', type: 'percent', value: 50, expiresAt: '2020-01-01T00:00:00Z', active: true },
];

const optNum = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Lee el cupón que regresa el servidor (`check_coupon` / `coupon_lookup`). Sin cupón o con datos raros: null. */
export function parseCoupon(raw: unknown): Coupon | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const type = o.type === 'percent' || o.type === 'fixed' ? o.type : null;
  const value = optNum(o.value);
  if (typeof o.code !== 'string' || !type || value === undefined) return null;
  return {
    code: o.code,
    description: typeof o.description === 'string' ? o.description : '',
    type,
    value,
    active: o.active === true,
    minSubtotal: optNum(o.minSubtotal),
    expiresAt: typeof o.expiresAt === 'string' ? o.expiresAt : undefined,
    maxUses: optNum(o.maxUses),
    maxUsesPerUser: optNum(o.maxUsesPerUser),
    usedTotal: optNum(o.usedTotal),
    usedByUser: optNum(o.usedByUser),
  };
}
