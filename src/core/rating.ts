import type { Order } from './orders';

export type ItemVote = { name: string; up: boolean };
export type FeedbackInput = {
  orderRating: number;
  /** Solo pedidos a domicilio. */
  driverRating?: number;
  comment?: string;
  items: ItemVote[];
  /** Etiquetas rápidas para el repartidor. */
  driverTags?: string[];
};

export const MAX_COMMENT = 500;

export const DRIVER_TAGS = [
  { id: 'fast', label: 'Llegó rápido' },
  { id: 'kind', label: 'Muy amable' },
  { id: 'intact', label: 'Pedido intacto' },
  { id: 'communication', label: 'Buena comunicación' },
] as const;

/** Con 4 o 5 estrellas al pedido se invita a calificar en Google; con menos, no. */
export const asksGoogleReview = (orderRating: number) => orderRating >= 4;
export const STAR_LABELS = ['', 'Muy mal', 'Mal', 'Regular', 'Bien', '¡Excelente!'] as const;

const star = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5;

/** Productos que se pueden calificar: los que se pagaron (no la recompensa gratis), sin repetir nombres. */
export function ratableItems(order: Pick<Order, 'lines'>): string[] {
  const seen = new Set<string>();
  for (const l of order.lines) if (!l.isReward) seen.add(l.name);
  return [...seen];
}

/** Mensaje de error (en español) o null si se puede enviar. */
export function validateFeedback(input: FeedbackInput, mode: Order['mode']): string | null {
  if (!star(input.orderRating)) return 'Elige de 1 a 5 estrellas para tu pedido.';
  if (mode === 'delivery' && input.driverRating !== undefined && !star(input.driverRating)) return 'Revisa la calificación del repartidor.';
  if ((input.comment ?? '').length > MAX_COMMENT) return `Tu comentario es muy largo (máximo ${MAX_COMMENT} caracteres).`;
  return null;
}

/** Lo que se manda al servidor, ya limpio. */
export function cleanFeedback(input: FeedbackInput, mode: Order['mode']) {
  return {
    p_order_rating: input.orderRating,
    p_driver_rating: mode === 'delivery' && star(input.driverRating) ? input.driverRating : null,
    p_comment: (input.comment ?? '').trim().slice(0, MAX_COMMENT) || null,
    p_items: input.items.slice(0, 30).map((i) => ({ name: i.name.slice(0, 80), up: i.up === true })),
    p_driver_tags: mode === 'delivery' && star(input.driverRating) ? (input.driverTags ?? []).filter((t) => DRIVER_TAGS.some((d) => d.id === t)).slice(0, 4) : [],
  };
}

export const FEEDBACK_RESULT_TEXT: Record<string, string> = {
  ok: '¡Gracias por tu opinión! 🧡',
  already: 'Ya habías calificado este pedido. ¡Gracias!',
  not_delivered: 'Podrás calificar cuando recibas tu pedido.',
  not_found: 'No encontramos ese pedido.',
  invalid: 'Revisa tu calificación e inténtalo de nuevo.',
};

/** Promedio con un decimal; null si no hay calificaciones. */
export function average(values: Array<number | null | undefined>): number | null {
  const v = values.filter((x): x is number => typeof x === 'number');
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}
