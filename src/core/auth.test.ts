import { describe, expect, it } from 'vitest';

import {
  OTP_LENGTH,
  ROLE_LABEL,
  authErrorMessage,
  cleanEmail,
  cleanOtp,
  isOtpComplete,
  isStaffRole,
  needsProfile,
  validateEmailInput,
  validateProfile,
} from './auth';

describe('inicio de sesión con correo y código', () => {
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

  it('después de entrar se pide nombre y celular una sola vez', () => {
    expect(validateProfile('Ana', '722 123 4567')).toEqual({});
    expect(validateProfile(' ', '722 123 4567').name).toBeDefined();
    expect(validateProfile('Ana', '722123').phone).toBeDefined();
    expect(needsProfile(null)).toBe(false);
    expect(needsProfile({ name: '', phone: undefined })).toBe(true);
    expect(needsProfile({ name: 'Ana', phone: '7221234567' })).toBe(false);
    expect(needsProfile({ name: 'Ana' })).toBe(true);
  });

  it('traduce los errores de Supabase a mensajes claros', () => {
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
