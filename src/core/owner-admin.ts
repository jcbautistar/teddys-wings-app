import { normalizeCode, type Coupon } from './coupons';
import { formatMXN } from './money';
import { formatPoints } from './rewards';
import type { Reward } from './types';

/**
 * Validaciones del panel del dueño (recompensas, cupones, puntos). Son lógica pura: el servidor las vuelve a exigir
 * con las reglas de la base de datos (solo la cuenta de dueño puede escribir en esas tablas).
 */

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Id corto y único para una recompensa nueva a partir de su nombre. */
export function newRewardId(name: string, existing: readonly string[]): string {
  const base = (slug(name) || 'recompensa').slice(0, 36);
  let id = base;
  for (let n = 2; existing.includes(id); n++) id = `${base.slice(0, 36 - String(n).length - 1)}-${n}`;
  return id;
}

/** "Ranch, BBQ\nCheddar" → ['Ranch','BBQ','Cheddar'] (sin repetidos, máximo 40). */
export function parseChoices(text: string): string[] {
  const seen = new Set<string>();
  for (const part of text.split(/[\n,;]+/)) {
    const t = part.trim().slice(0, 60);
    if (t) seen.add(t);
  }
  return [...seen].slice(0, 40);
}

const toInt = (s: string): number | null => {
  const t = s.replace(/[\s,$]/g, '');
  return /^\d+$/.test(t) ? Number(t) : null;
};

export type RewardForm = { name: string; points: string; value: string; choiceLabel: string; choicesText: string };
export type RewardErrors = Partial<Record<'name' | 'points' | 'value', string>>;

export function validateRewardForm(
  f: RewardForm,
): { ok: true; fields: { name: string; points: number; value: number; choiceLabel: string | null; choices: string[] | null } } | { ok: false; errors: RewardErrors } {
  const errors: RewardErrors = {};
  const name = f.name.trim();
  if (name.length < 2 || name.length > 60) errors.name = 'Escribe el nombre (2 a 60 letras).';
  const points = toInt(f.points);
  if (points === null || points < 1 || points > 1_000_000) errors.points = 'Los puntos deben ser un número entre 1 y 1,000,000.';
  const value = f.value.trim() === '' ? 0 : toInt(f.value);
  if (value === null || value > 10_000) errors.value = 'El valor debe ser un monto en pesos (puede ir vacío).';
  if (Object.keys(errors).length > 0 || points === null || value === null) return { ok: false, errors };
  const choices = parseChoices(f.choicesText);
  return {
    ok: true,
    fields: {
      name,
      points,
      value,
      choiceLabel: choices.length > 0 ? f.choiceLabel.trim().slice(0, 60) || 'Elige una opción' : null,
      choices: choices.length > 0 ? choices : null,
    },
  };
}

export function rewardToForm(r: Reward): RewardForm {
  return { name: r.name, points: String(r.points), value: String(r.value), choiceLabel: r.choiceLabel ?? '', choicesText: (r.choices ?? []).join('\n') };
}

export type CouponForm = {
  code: string;
  description: string;
  type: 'percent' | 'fixed';
  value: string;
  minSubtotal: string;
  /** AAAA-MM-DD (último día en que sirve). Vacío = no vence. */
  expires: string;
  maxUses: string;
  maxUsesPerUser: string;
};
export type CouponErrors = Partial<Record<keyof CouponForm, string>>;

/** El último día sirve hasta las 11:59 pm hora del centro de México. */
export function endOfDayMx(date: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}T23:59:59-06:00`;
}

export type CouponFields = {
  code: string;
  description: string;
  type: 'percent' | 'fixed';
  value: number;
  min_subtotal: number | null;
  expires_at: string | null;
  max_uses: number | null;
  max_uses_per_user: number | null;
};

export function validateCouponForm(f: CouponForm): { ok: true; fields: CouponFields } | { ok: false; errors: CouponErrors } {
  const errors: CouponErrors = {};
  const code = normalizeCode(f.code);
  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) errors.code = 'El código lleva de 3 a 24 letras, números, guion o guion bajo (sin espacios ni acentos).';
  if (f.description.trim().length > 120) errors.description = 'La descripción es muy larga (máximo 120 letras).';
  const value = toInt(f.value);
  if (value === null || value < 1) errors.value = f.type === 'percent' ? 'Escribe el porcentaje, de 1 a 100.' : 'Escribe el descuento en pesos.';
  else if (f.type === 'percent' && value > 100) errors.value = 'El porcentaje no puede pasar de 100.';
  else if (value > 10_000) errors.value = 'El descuento es demasiado grande.';
  const opt = (s: string, key: keyof CouponForm, label: string): number | null => {
    if (s.trim() === '') return null;
    const n = toInt(s);
    if (n === null || n < 1) {
      errors[key] = `${label} debe ser un número mayor a 0 (o déjalo vacío).`;
      return null;
    }
    return n;
  };
  const min = opt(f.minSubtotal, 'minSubtotal', 'El pedido mínimo');
  const max = opt(f.maxUses, 'maxUses', 'El límite de usos');
  const per = opt(f.maxUsesPerUser, 'maxUsesPerUser', 'El límite por cliente');
  let expires: string | null = null;
  if (f.expires.trim() !== '') {
    expires = endOfDayMx(f.expires);
    if (!expires) errors.expires = 'Escribe la fecha como AAAA-MM-DD, por ejemplo 2026-12-31 (o déjala vacía).';
  }
  if (Object.keys(errors).length > 0 || value === null) return { ok: false, errors };
  return {
    ok: true,
    fields: { code, description: f.description.trim(), type: f.type, value, min_subtotal: min, expires_at: expires, max_uses: max, max_uses_per_user: per },
  };
}

/** Fila de la tabla `coupons` (la que ve el dueño). */
export type CouponRow = {
  code: string;
  description: string;
  type: 'percent' | 'fixed';
  value: number;
  min_subtotal: number | null;
  expires_at: string | null;
  max_uses: number | null;
  max_uses_per_user: number | null;
  active: boolean;
};

export function couponFromRow(r: CouponRow): Coupon {
  return {
    code: r.code,
    description: r.description,
    type: r.type,
    value: r.value,
    active: r.active,
    minSubtotal: r.min_subtotal ?? undefined,
    expiresAt: r.expires_at ?? undefined,
    maxUses: r.max_uses ?? undefined,
    maxUsesPerUser: r.max_uses_per_user ?? undefined,
  };
}

export function couponToForm(c: Coupon): CouponForm {
  return {
    code: c.code,
    description: c.description,
    type: c.type,
    value: String(c.value),
    minSubtotal: c.minSubtotal ? String(c.minSubtotal) : '',
    expires: c.expiresAt ? c.expiresAt.slice(0, 10) : '',
    maxUses: c.maxUses ? String(c.maxUses) : '',
    maxUsesPerUser: c.maxUsesPerUser ? String(c.maxUsesPerUser) : '',
  };
}

/** Una línea que resume el cupón para la lista del dueño. */
export function couponSummary(c: Coupon, now: Date = new Date()): string {
  const parts = [c.type === 'percent' ? `${c.value}% de descuento` : `${formatMXN(c.value)} de descuento`];
  if (c.minSubtotal) parts.push(`desde ${formatMXN(c.minSubtotal)}`);
  if (c.expiresAt) parts.push(now.getTime() > new Date(c.expiresAt).getTime() ? 'vencido' : `hasta ${c.expiresAt.slice(0, 10)}`);
  if (c.maxUses) parts.push(`${c.maxUses} usos en total`);
  if (c.maxUsesPerUser) parts.push(`${c.maxUsesPerUser} por cliente`);
  return parts.join(' · ');
}

/** Validación de "puntos por cada $10" del dueño. */
export function validatePointsPer10(text: string): { ok: true; value: number } | { ok: false; error: string } {
  const n = toInt(text);
  if (n === null || n < 1 || n > 1000) return { ok: false, error: 'Escribe un número entre 1 y 1,000.' };
  return { ok: true, value: n };
}

/** Ejemplo para que el dueño vea qué significa: "Un pedido de $179 da 179 puntos". */
export function pointsExample(pointsPer10: number, subtotal = 179): string {
  return `Un pedido de ${formatMXN(subtotal)} da ${formatPoints(Math.floor((subtotal * pointsPer10) / 10))} puntos.`;
}

/** Texto en base64 → bytes (para subir la foto desde el teléfono sin depender de `atob`). */
export function base64ToBytes(b64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = b64.replace(/^data:[^,]*,/, '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : -1;
    const d = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : -1;
    out[o++] = (a << 2) | (b >> 4);
    if (c >= 0) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[o++] = ((c & 3) << 6) | d;
  }
  return out.slice(0, o);
}
