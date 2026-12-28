/**
 * Tarjeta digital Teddy's Wings. El QR del cliente contiene un enlace con su código corto (ej. TW7K4M2Q).
 * Si el equipo lo escanea con la cámara del celular se abre la pantalla para sumar puntos; también se puede teclear el código.
 */
export const MEMBER_BASE_URL = 'https://teddys-wings-app.netlify.app';

const CODE = /TW[2-9A-HJKMNP-Z]{6}/;

/** Saca el código de lo que el equipo escaneó o escribió (el enlace completo o solo el código). Null si no hay uno válido. */
export function parseMemberCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const m = input.toUpperCase().replace(/[\s-]/g, '').match(CODE);
  return m ? m[0] : null;
}

/** Enlace que va dentro del QR. */
export const memberUrl = (code: string) => `${MEMBER_BASE_URL}/escanear?c=${encodeURIComponent(code)}`;

/** Se muestra a la gente en partes para leerlo mejor: TW7K 4M2Q. */
export const formatMemberCode = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`;

/** Recibo de Loyverse: caja-consecutivo. El servidor aplica la misma regla. */
const TICKET = /^\d{1,3}-\d{1,9}$/;

export type VisitInput = { amount: string; ticket: string };

/** Valida lo que captura el equipo. Devuelve el primer error o null. */
export function validateVisit({ amount, ticket }: VisitInput): string | null {
  const n = Number(amount.replace(/\D/g, ''));
  if (!amount.trim() || !Number.isInteger(n) || n < 1) return 'Escribe el total del ticket (solo números).';
  if (n > 20000) return 'Ese total es demasiado alto. Revísalo.';
  if (!ticket.trim()) return 'Escribe el número del ticket para no sumar dos veces la misma compra.';
  if (!TICKET.test(ticket.replace(/[\s#]/g, '').replace(/[–—]/g, '-'))) return 'Escribe el número de recibo completo, como sale en el ticket de Loyverse. Ej.: 1-1024.';
  return null;
}

export const VISIT_RESULT_TEXT: Record<string, string> = {
  denied: 'Solo el dueño o el encargado pueden sumar puntos.',
  not_found: 'No encontramos esa tarjeta. Revisa el código.',
  invalid: 'Revisa el total y el número de ticket.',
  duplicate: 'Ese ticket ya tiene puntos sumados.',
  own_card: 'No puedes sumarte puntos a tu propia tarjeta.',
};
