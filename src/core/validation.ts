export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());

/** Deja solo los 10 dígitos del celular mexicano (quita +52, 52, 521, espacios y guiones). */
export function normalizePhone(s: string): string {
  let d = s.replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('521')) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('52')) d = d.slice(2);
  return d;
}

export const isMxPhone = (s: string) => normalizePhone(s).length === 10;
