/**
 * Cancelar un pedido desde Modo equipo.
 *
 * Regla del dueño: el equipo NO puede cancelar pedidos "porque sí" (por ejemplo, alguien que manda pedidos en efectivo y
 * no los recoge, o un empleado que quiere mover puntos). Para cancelar tiene que pedirle al dueño un código; el dueño lo
 * genera para ESE pedido, sirve una sola vez y vence en 15 minutos. Solo el dueño cancela sin código.
 * La regla vive en la base de datos (`cancel_order`); esto solo traduce respuestas y textos.
 */

export const CANCEL_CODE_LENGTH = 6;
export const CANCEL_CODE_MINUTES = 15;

/** Motivos de cancelación (se guardan con el pedido, para saber después qué pasó). */
export const CANCEL_REASONS = [
  'El cliente no recogió su pedido',
  'El cliente no contesta',
  'El cliente pidió cancelar',
  'Producto agotado o sin ingrediente',
  'Pedido repetido o de prueba',
  'Otro motivo',
] as const;

export type CancelResult = 'ok' | 'wrong' | 'expired' | 'locked' | 'no_code' | 'bad_reason' | 'closed' | 'denied';

/** Respuestas de `cancel_order`. Cualquier cosa rara se trata como "sin permiso". */
export function cancelFromRpc(value: unknown): CancelResult {
  switch (value) {
    case 'ok':
    case 'wrong':
    case 'expired':
    case 'locked':
    case 'no_code':
    case 'bad_reason':
    case 'closed':
      return value;
    default:
      return 'denied';
  }
}

export const CANCEL_TEXT: Record<Exclude<CancelResult, 'ok'>, string> = {
  wrong: 'Ese código no coincide. Pídeselo de nuevo al dueño.',
  expired: 'Ese código ya venció. Pídele al dueño uno nuevo.',
  locked: 'Demasiados intentos con un código equivocado. Espera 10 minutos o pídele al dueño que genere uno nuevo.',
  no_code: 'El dueño todavía no generó un código para este pedido. Pídeselo y dile el número del pedido.',
  bad_reason: 'Elige el motivo de la cancelación.',
  closed: 'Este pedido ya está cerrado.',
  denied: 'No tienes permiso para cancelar pedidos de esta sucursal.',
};

/** Solo el dueño cancela sin código (en "Probar sin cuenta" quien prueba actúa como dueño). */
export const cancelNeedsCode = (role: string | undefined) => role !== 'owner';

/** Deja solo los dígitos del código, máximo 6. */
export const cleanCancelCode = (raw: string) => raw.replace(/\D/g, '').slice(0, CANCEL_CODE_LENGTH);

export type CancelCode = { code: string; expiresAt: string; cardPaid: boolean };

/** Respuesta de `owner_create_cancel_code` → el código que el dueño le dicta al equipo. */
export function cancelCodeFromRpc(value: unknown): ({ ok: true } & CancelCode) | { ok: false; error: string } {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  if (v.status === 'ok' && typeof v.code === 'string' && /^\d{6}$/.test(v.code) && typeof v.expires_at === 'string') {
    return { ok: true, code: v.code, expiresAt: v.expires_at, cardPaid: v.card_paid === true };
  }
  if (v.status === 'closed') return { ok: false, error: 'Ese pedido ya está cerrado.' };
  if (v.status === 'not_found') return { ok: false, error: 'No encontramos ese pedido.' };
  return { ok: false, error: 'Solo la cuenta de dueño puede generar códigos de cancelación.' };
}

/** Minutos que le quedan al código (0 = ya venció). */
export function codeMinutesLeft(expiresAt: string, now: number = Date.now()): number {
  const ms = new Date(expiresAt).getTime() - now;
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 60_000) : 0;
}
