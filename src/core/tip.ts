/** Propina para el repartidor (opcional, solo en pedidos a domicilio). El 100% es para el equipo. */
export const TIP_OPTIONS = [0, 10, 20, 30] as const;
export const MAX_TIP = 500;

export const TIP_NOTE = '¡Gracias! El 100% de la propina es para nuestro equipo de repartidores.';

/** Propina válida (pesos enteros, 0–MAX_TIP). Devuelve null si el valor no sirve. */
export function cleanTip(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return 0;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_TIP ? v : null;
}

/** Texto escrito por el cliente ("Otro monto") → pesos enteros, o null si no es válido. */
export function parseTipInput(text: string): number | null {
  const t = text.replace(/[^\d]/g, '');
  if (t === '') return 0;
  const n = Number(t);
  return n <= MAX_TIP ? n : null;
}
