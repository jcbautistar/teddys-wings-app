import { isEmail, isMxPhone } from './validation';

/** Largo del código que llega por correo (configurado así en Supabase). */
export const OTP_LENGTH = 6;
/** Segundos que se espera antes de pedir otro código (Supabase permite 1 por minuto). */
export const RESEND_SECONDS = 60;
/** Largo mínimo de la contraseña (también se configura igual en Supabase). */
export const MIN_PASSWORD = 8;
/** Supabase (bcrypt) solo usa los primeros 72 caracteres. */
export const MAX_PASSWORD = 72;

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

export type RegistrationInput = { name: string; phone: string; email: string; password: string };
export type RegistrationErrors = Partial<Record<keyof RegistrationInput, string>>;

export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`;
  if (password.length > MAX_PASSWORD) return `La contraseña puede tener máximo ${MAX_PASSWORD} caracteres.`;
  if (password.trim().length === 0) return 'La contraseña no puede ser solo espacios.';
  return null;
}

/** Crear cuenta: nombre, celular, correo y contraseña. Lista vacía de errores = todo bien. */
export function validateRegistration(input: RegistrationInput): RegistrationErrors {
  const errors: RegistrationErrors = {};
  if (input.name.trim().length < 2) errors.name = 'Escribe tu nombre.';
  if (!isMxPhone(input.phone)) errors.phone = 'El celular debe tener 10 dígitos.';
  const emailProblem = validateEmailInput(input.email);
  if (emailProblem) errors.email = emailProblem;
  const passwordProblem = validatePassword(input.password);
  if (passwordProblem) errors.password = passwordProblem;
  return errors;
}

/** Nombre y celular: se piden al crear la cuenta (y aquí por si a una cuenta le faltan). */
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

export const RATE_LIMIT_MESSAGE = 'Hiciste varios intentos seguidos. Espera un minuto e inténtalo de nuevo.';

type AuthErrorLike = { code?: string; status?: number; message?: string; name?: string };

/** Mensajes en español para los errores de Supabase Auth. */
export function authErrorMessage(err: AuthErrorLike): string {
  const code = err.code ?? '';
  const text = err.message ?? '';
  // Primero lo más específico: "Invalid login credentials" también contiene "invalid".
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(text)) {
    return 'Correo o contraseña incorrectos. Revísalos e inténtalo de nuevo.';
  }
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(text)) {
    return 'Todavía no confirmas tu correo. Te mandamos un código para confirmarlo.';
  }
  if (code === 'user_already_exists' || code === 'email_exists') {
    return 'Ese correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.';
  }
  if (code === 'weak_password') {
    return `Esa contraseña es muy fácil de adivinar. Usa al menos ${MIN_PASSWORD} caracteres, mejor con letras y números.`;
  }
  if (code === 'same_password') {
    return 'Elige una contraseña distinta a la que tenías.';
  }
  if (code === 'signup_disabled' || code === 'email_provider_disabled') {
    return 'Crear cuentas con correo no está disponible por ahora. Escríbenos por WhatsApp.';
  }
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || err.status === 429) {
    return RATE_LIMIT_MESSAGE;
  }
  if (code === 'otp_expired' || /expired|invalid/i.test(text)) {
    return 'El código no es correcto o ya venció. Revisa los 6 dígitos o pide uno nuevo.';
  }
  if (code === 'validation_failed' || code === 'email_address_invalid') {
    return 'Revisa tu correo, parece incompleto.';
  }
  if (code === 'email_address_not_authorized') {
    return 'Todavía no podemos enviar correos a esa dirección. Estamos terminando de configurar el envío de correos.';
  }
  if (err.name === 'AuthRetryableFetchError' || err.status === 0 || /network|fetch|failed to/i.test(text)) {
    return 'No hay conexión con el servidor. Revisa tu internet e inténtalo otra vez.';
  }
  return 'No pudimos completar eso. Inténtalo de nuevo en un momento.';
}

/** ¿El error es "el correo no está confirmado"? (para llevar a la persona a escribir su código) */
export function isUnconfirmedError(err: AuthErrorLike): boolean {
  return err.code === 'email_not_confirmed' || /email not confirmed/i.test(err.message ?? '');
}
