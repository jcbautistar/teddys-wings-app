import { describe, expect, it } from 'vitest';

import {
  MAX_PASSWORD,
  MIN_PASSWORD,
  OTP_LENGTH,
  ROLE_LABEL,
  authErrorMessage,
  cleanEmail,
  cleanOtp,
  isOtpComplete,
  isStaffRole,
  isUnconfirmedError,
  needsProfile,
  validateEmailInput,
  validatePassword,
  validateProfile,
  validateRegistration,
} from './auth';

describe('crear cuenta con correo y contraseña', () => {
  const ok = { name: 'Ana López', phone: '722 123 4567', email: ' Ana@Correo.com ', password: 'abcd1234' };

  it('acepta un registro completo', () => {
    expect(validateRegistration(ok)).toEqual({});
  });

  it('pide nombre, celular de 10 dígitos, correo válido y contraseña', () => {
    const e = validateRegistration({ name: ' ', phone: '123', email: 'ana@', password: '123' });
    expect(Object.keys(e).sort()).toEqual(['email', 'name', 'password', 'phone']);
    expect(validateRegistration({ ...ok, phone: '+52 722 123 4567' })).toEqual({});
    expect(validateRegistration({ ...ok, name: 'A' }).name).toBeDefined();
  });

  it('la contraseña pide mínimo 8 caracteres y no solo espacios', () => {
    expect(MIN_PASSWORD).toBe(8);
    expect(validatePassword('1234567')).toMatch(/al menos 8/);
    expect(validatePassword('12345678')).toBeNull();
    expect(validatePassword('        ')).toMatch(/espacios/);
    expect(validatePassword('con espacios dentro')).toBeNull();
    expect(validatePassword('x'.repeat(MAX_PASSWORD + 1))).toMatch(/máximo/);
  });

  it('entiende que "correo sin confirmar" es distinto a "contraseña mala"', () => {
    expect(isUnconfirmedError({ code: 'email_not_confirmed' })).toBe(true);
    expect(isUnconfirmedError({ message: 'Email not confirmed' })).toBe(true);
    expect(isUnconfirmedError({ code: 'invalid_credentials' })).toBe(false);
  });
});

describe('códigos del correo y mensajes de error', () => {
  it('limpia el correo y valida que parezca correo', () => {
    expect(cleanEmail('  Ana@Correo.COM ')).toBe('ana@correo.com');
    expect(validateEmailInput(' ana@correo.com ')).toBeNull();
    expect(validateEmailInput('ana@')).not.toBeNull();
    expect(validateEmailInput('')).not.toBeNull();
  });

  it('el código son solo 6 dígitos aunque se pegue con espacios o guiones', () => {
    expect(OTP_LENGTH).toBe(6);
    expect(cleanOtp('123 456')).toBe('123456');
    expect(cleanOtp('12-34-56')).toBe('123456');
    expect(cleanOtp('1234567890')).toBe('123456');
    expect(cleanOtp('abc')).toBe('');
    expect(isOtpComplete('123456')).toBe(true);
    expect(isOtpComplete('12345')).toBe(false);
  });

  it('si a una cuenta le faltan nombre o celular, se piden una sola vez', () => {
    expect(validateProfile('Ana', '722 123 4567')).toEqual({});
    expect(validateProfile(' ', '722 123 4567').name).toBeDefined();
    expect(validateProfile('Ana', '722123').phone).toBeDefined();
    expect(needsProfile(null)).toBe(false);
    expect(needsProfile({ name: '', phone: undefined })).toBe(true);
    expect(needsProfile({ name: 'Ana', phone: '7221234567' })).toBe(false);
    expect(needsProfile({ name: 'Ana' })).toBe(true);
  });

  it('traduce los errores de Supabase a mensajes claros', () => {
    expect(authErrorMessage({ code: 'invalid_credentials', status: 400 })).toMatch(/Correo o contraseña incorrectos/);
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toMatch(/Correo o contraseña incorrectos/);
    expect(authErrorMessage({ code: 'email_not_confirmed' })).toMatch(/no confirmas tu correo/);
    expect(authErrorMessage({ code: 'user_already_exists' })).toMatch(/ya tiene una cuenta/);
    expect(authErrorMessage({ code: 'email_exists' })).toMatch(/ya tiene una cuenta/);
    expect(authErrorMessage({ code: 'weak_password' })).toMatch(/muy fácil de adivinar/);
    expect(authErrorMessage({ code: 'same_password' })).toMatch(/distinta/);
    expect(authErrorMessage({ code: 'over_email_send_rate_limit', status: 429 })).toMatch(/Espera un minuto/);
    expect(authErrorMessage({ status: 429 })).toMatch(/Espera un minuto/);
    expect(authErrorMessage({ code: 'otp_expired', status: 403 })).toMatch(/no es correcto o ya venció/);
    expect(authErrorMessage({ message: 'Token has expired or is invalid' })).toMatch(/no es correcto o ya venció/);
    expect(authErrorMessage({ code: 'email_address_invalid' })).toMatch(/Revisa tu correo/);
    expect(authErrorMessage({ code: 'email_address_not_authorized' })).toMatch(/configurar el envío/);
    expect(authErrorMessage({ name: 'AuthRetryableFetchError', status: 0 })).toMatch(/conexión/);
    expect(authErrorMessage({ message: 'algo raro' })).toMatch(/Inténtalo de nuevo/);
  });

  it('reconoce los roles del equipo', () => {
    expect(isStaffRole('manager')).toBe(true);
    expect(isStaffRole('admin')).toBe(false);
    expect(isStaffRole(undefined)).toBe(false);
    expect(ROLE_LABEL.manager).toBe('Encargado');
  });
});
