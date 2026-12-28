import { formatMXN } from './money';

/** Recompensa que el cliente puede canjear en mesa (la manda el servidor). */
export type SaleReward = { id: string; name: string; points: number; choiceLabel: string | null; choices: string[] | null };

export type SaleOptions = { name: string; balance: number; rewards: SaleReward[] };

/** Resultado de calcular o registrar una venta en mesa. */
export type SaleQuote = {
  committed: boolean;
  name: string;
  subtotal: number;
  discount: number;
  couponDescription: string | null;
  toPay: number;
  rewardName: string | null;
  pointsSpent: number;
  pointsEarned: number;
  balance: number;
};

export const SALE_RESULT_TEXT: Record<string, string> = {
  denied: 'Solo el dueño o el encargado pueden registrar ventas en mesa.',
  not_found: 'No encontramos esa tarjeta. Revisa el código.',
  invalid: 'Revisa el total y el número de ticket.',
  duplicate: 'Ese ticket ya está registrado.',
  bad_ticket: 'Escribe el número de recibo completo, como sale en el ticket de Loyverse. Ej.: 1-1024.',
  own_card: 'No puedes usar tu propia tarjeta.',
  team_card: 'Esa tarjeta es de alguien del equipo. En mesa solo se suman puntos a clientes.',
  daily_limit: 'Esta tarjeta ya sumó 2 compras hoy. Si hay otra, que la registre el dueño.',
  owner_amount: 'Las cuentas de más de $3,000 las registra el dueño.',
  coupon_not_found: 'Ese cupón no existe o ya no está disponible.',
  coupon_expired: 'Ese cupón ya venció.',
  coupon_used_up: 'Ese cupón ya se agotó.',
  coupon_user_limit: 'Este cliente ya usó ese cupón el máximo de veces.',
  coupon_no_effect: 'Ese cupón no aplica a esta cuenta.',
  reward_not_found: 'Esa recompensa ya no está disponible.',
  reward_choice: 'Elige la opción de la recompensa (por ejemplo, el sabor).',
  not_enough_points: 'El cliente no tiene puntos suficientes para esa recompensa.',
};

export function saleErrorText(status: string, extra?: { min?: number; balance?: number; needed?: number }): string {
  if (status === 'coupon_min' && extra?.min) return `Ese cupón pide una cuenta de al menos ${formatMXN(extra.min)}.`;
  if (status === 'not_enough_points' && extra?.needed !== undefined && extra.balance !== undefined) {
    return `Para esa recompensa necesita ${extra.needed} puntos y tiene ${extra.balance}.`;
  }
  return SALE_RESULT_TEXT[status] ?? 'No pudimos registrar la venta. Inténtalo de nuevo.';
}

const int = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function parseSaleOptions(data: unknown): SaleOptions | null {
  const d = data as { status?: string; name?: unknown; balance?: unknown; rewards?: unknown } | null;
  if (!d || d.status !== 'ok') return null;
  const rewards = Array.isArray(d.rewards) ? (d.rewards as SaleReward[]) : [];
  return { name: typeof d.name === 'string' ? d.name : '', balance: int(d.balance), rewards };
}

export function parseSaleQuote(data: unknown): SaleQuote | null {
  const d = data as Record<string, unknown> | null;
  if (!d || d.status !== 'ok') return null;
  return {
    committed: d.committed === true,
    name: typeof d.name === 'string' ? d.name : '',
    subtotal: int(d.subtotal),
    discount: int(d.discount),
    couponDescription: typeof d.couponDescription === 'string' && d.couponDescription ? d.couponDescription : null,
    toPay: int(d.toPay),
    rewardName: typeof d.rewardName === 'string' && d.rewardName ? d.rewardName : null,
    pointsSpent: int(d.pointsSpent),
    pointsEarned: int(d.pointsEarned),
    balance: int(d.balance),
  };
}

/** Resumen para el equipo: qué cobrar y qué entregar. */
export function saleSummaryLines(q: SaleQuote, choice?: string | null): string[] {
  const lines = [`Cobrar: ${formatMXN(q.toPay)}`];
  if (q.discount > 0) lines.push(`Descuento por cupón: -${formatMXN(q.discount)}${q.couponDescription ? ` (${q.couponDescription})` : ''}`);
  if (q.rewardName) lines.push(`Entregar sin costo: ${q.rewardName}${choice ? ` (${choice})` : ''} · usa ${q.pointsSpent} puntos`);
  if (q.pointsEarned > 0) lines.push(`Puntos que gana: ${q.pointsEarned}`);
  return lines;
}
