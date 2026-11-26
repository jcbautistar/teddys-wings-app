export const MIN_PASSWORD = 6;

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());

/** Deja solo los 10 dígitos del celular mexicano (quita +52, 52, 521, espacios y guiones). */
export function normalizePhone(s: string): string {
  let d = s.replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('521')) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('52')) d = d.slice(2);
  return d;
}

export const isMxPhone = (s: string) => normalizePhone(s).length === 10;

export type RegistrationInput = { name: string; email: string; phone: string; password: string };
export type FieldErrors = Partial<Record<keyof RegistrationInput | 'contact', string>>;

/** Registro: nombre, contraseña y al menos un medio de contacto (correo o celular). */
export function validateRegistration(input: RegistrationInput): FieldErrors {
  const errors: FieldErrors = {};
  const email = input.email.trim();
  const phone = input.phone.trim();
  if (input.name.trim().length < 2) errors.name = 'Escribe tu nombre.';
  if (!email && !phone) errors.contact = 'Escribe tu correo o tu celular.';
  if (email && !isEmail(email)) errors.email = 'Revisa tu correo, parece incompleto.';
  if (phone && !isMxPhone(phone)) errors.phone = 'El celular debe tener 10 dígitos.';
  if (input.password.length < MIN_PASSWORD) errors.password = `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`;
  return errors;
}

export type Identifier = { kind: 'email'; value: string } | { kind: 'phone'; value: string };

/** Para iniciar sesión: acepta correo o celular en el mismo campo. */
export function parseIdentifier(raw: string): Identifier | null {
  const s = raw.trim();
  if (!s) return null;
  if (s.includes('@')) return isEmail(s) ? { kind: 'email', value: s.toLowerCase() } : null;
  return isMxPhone(s) ? { kind: 'phone', value: normalizePhone(s) } : null;
}
