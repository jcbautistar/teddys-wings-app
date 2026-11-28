import { isEmail, isMxPhone } from './validation';

/** Largo del código que llega por correo (configurado así en Supabase). */
export const OTP_LENGTH = 6;
/** Segundos que se espera antes de pedir otro código (Supabase permite 1 por minuto). */
export const RESEND_SECONDS = 60;

export type StaffRole = 'owner' | 'manager' | 'kitchen' | 'driver';

export const ROLE_LABEL: Record<StaffRole, string> = {
  owner: 'Dueño',
  manager: 'Encargado',
  kitchen: 'Cocina',
  driver: 'Repartidor',
};

export const isStaffRole = (v: unknown): v is StaffRole => typeof v === 'string' && v in ROLE_LABEL;

export const cleanEmail = (s: string) => s.trim().toLowerCase();

/** Solo dígitos, máximo OTP_LENGTH (el teclado de iPhone a veces pega espacios o guiones). */
export const cleanOtp = (s: string) => s.replace(/\D/g, '').slice(0, OTP_LENGTH);

export const isOtpComplete = (s: string) => cleanOtp(s).length === OTP_LENGTH;

export type ProfileErrors = Partial<Record<'name' | 'phone', string>>;

/** Nombre y celular que pedimos después de la primera vez que entra con su correo. */
export function validateProfile(name: string, phone: string): ProfileErrors {
  const errors: ProfileErrors = {};
  if (name.trim().length < 2) errors.name = 'Escribe tu nombre.';
  if (!isMxPhone(phone)) errors.phone = 'El celular debe tener 10 dígitos.';
  return errors;
}

/** ¿Todavía falta pedirle nombre o celular? */
export function needsProfile(user: { name?: string; phone?: string } | null): boolean {
  if (!user) return false;
  return Object.keys(validateProfile(user.name ?? '', user.phone ?? '')).length > 0;
}

export function validateEmailInput(raw: string): string | null {
  return isEmail(cleanEmail(raw)) ? null : 'Revisa tu correo, parece incompleto.';
}

type AuthErrorLike = { code?: string; status?: number; message?: string; name?: string };

/** Mensajes en español para los errores de Supabase Auth. */
export function authErrorMessage(err: AuthErrorLike): string {
  const code = err.code ?? '';
  const text = err.message ?? '';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || err.status === 429) {
    return 'Pediste varios códigos seguidos. Espera un minuto e inténtalo de nuevo.';
  }
  if (code === 'otp_expired' || /expired|invalid/i.test(text)) {
    return 'El código no es correcto o ya venció. Revisa los 6 dígitos o pide uno nuevo.';
  }
  if (code === 'validation_failed' || code === 'email_address_invalid') {
    return 'Revisa tu correo, parece incompleto.';
  }
  if (code === 'email_address_not_authorized') {
    return 'Todavía no podemos enviar códigos a ese correo. Estamos terminando de configurar el envío de correos.';
  }
  if (err.name === 'AuthRetryableFetchError' || err.status === 0 || /network|fetch|failed to/i.test(text)) {
    return 'No hay conexión con el servidor. Revisa tu internet e inténtalo otra vez.';
  }
  return 'No pudimos completar eso. Inténtalo de nuevo en un momento.';
}
