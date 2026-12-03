import { describe, expect, it } from 'vitest';

import {
  CANCEL_CODE_LENGTH,
  CANCEL_REASONS,
  CANCEL_TEXT,
  cancelCodeFromRpc,
  cancelFromRpc,
  cancelNeedsCode,
  cleanCancelCode,
  codeMinutesLeft,
} from './cancel';

describe('cancelar pedidos con código del dueño', () => {
  it('solo el dueño cancela sin código; todo el equipo lo necesita', () => {
    expect(cancelNeedsCode('owner')).toBe(false);
    for (const role of ['manager', 'kitchen', 'driver', undefined, 'otro']) expect(cancelNeedsCode(role)).toBe(true);
  });

  it('traduce las respuestas del servidor; lo desconocido es "sin permiso"', () => {
    for (const r of ['ok', 'wrong', 'expired', 'locked', 'no_code', 'bad_reason', 'closed'] as const) expect(cancelFromRpc(r)).toBe(r);
    expect(cancelFromRpc('algo raro')).toBe('denied');
    expect(cancelFromRpc(null)).toBe('denied');
    expect(cancelFromRpc(undefined)).toBe('denied');
  });

  it('cada resultado distinto de "ok" tiene un texto en español', () => {
    for (const r of ['wrong', 'expired', 'locked', 'no_code', 'bad_reason', 'closed', 'denied'] as const) {
      expect(CANCEL_TEXT[r].length).toBeGreaterThan(10);
    }
  });

  it('el código se limpia a 6 dígitos', () => {
    expect(CANCEL_CODE_LENGTH).toBe(6);
    expect(cleanCancelCode('48 39-21')).toBe('483921');
    expect(cleanCancelCode('12345678')).toBe('123456');
    expect(cleanCancelCode('abc')).toBe('');
  });

  it('lee el código que genera el dueño', () => {
    expect(cancelCodeFromRpc({ status: 'ok', code: '483921', expires_at: '2026-12-02T20:00:00Z', card_paid: true })).toEqual({
      ok: true,
      code: '483921',
      expiresAt: '2026-12-02T20:00:00Z',
      cardPaid: true,
    });
    expect(cancelCodeFromRpc({ status: 'ok', code: '483921', expires_at: '2026-12-02T20:00:00Z' })).toMatchObject({ ok: true, cardPaid: false });
    expect(cancelCodeFromRpc({ status: 'closed' })).toMatchObject({ ok: false });
    expect(cancelCodeFromRpc({ status: 'not_found' })).toMatchObject({ ok: false });
    expect(cancelCodeFromRpc({ status: 'denied' })).toMatchObject({ ok: false });
    expect(cancelCodeFromRpc({ status: 'ok', code: '12', expires_at: 'x' })).toMatchObject({ ok: false });
    expect(cancelCodeFromRpc(null)).toMatchObject({ ok: false });
  });

  it('cuenta los minutos que le quedan al código', () => {
    const now = new Date('2026-12-02T19:00:00Z').getTime();
    expect(codeMinutesLeft('2026-12-02T19:15:00Z', now)).toBe(15);
    expect(codeMinutesLeft('2026-12-02T19:00:30Z', now)).toBe(1);
    expect(codeMinutesLeft('2026-12-02T18:59:00Z', now)).toBe(0);
    expect(codeMinutesLeft('basura', now)).toBe(0);
  });

  it('hay motivos para elegir y ninguno repetido', () => {
    expect(CANCEL_REASONS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(CANCEL_REASONS).size).toBe(CANCEL_REASONS.length);
    for (const r of CANCEL_REASONS) expect(r.length).toBeGreaterThanOrEqual(3);
    for (const r of CANCEL_REASONS) expect(r.length).toBeLessThanOrEqual(120);
  });
});
