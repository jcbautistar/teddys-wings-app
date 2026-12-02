import { describe, expect, it } from 'vitest';

import { applyCoupon, parseCoupon } from './coupons';
import {
  base64ToBytes,
  couponFromRow,
  couponSummary,
  couponToForm,
  endOfDayMx,
  newRewardId,
  parseChoices,
  pointsExample,
  rewardToForm,
  validateCouponForm,
  validatePointsPer10,
  validateRewardForm,
  type CouponForm,
} from './owner-admin';
import { pointsForSubtotal, rewardFromRow, rewardImageUrl } from './rewards';

const rewardForm = { name: 'Combo VIP', points: '1,200', value: '150', choiceLabel: '', choicesText: '' };
const couponForm: CouponForm = { code: ' bienvenida 10 ', description: '10% a nuevos', type: 'percent', value: '10', minSubtotal: '', expires: '', maxUses: '', maxUsesPerUser: '' };

describe('recompensas del dueño', () => {
  it('acepta una recompensa buena (puntos con comas, valor opcional)', () => {
    const r = validateRewardForm(rewardForm);
    expect(r).toEqual({ ok: true, fields: { name: 'Combo VIP', points: 1200, value: 150, choiceLabel: null, choices: null } });
    expect(validateRewardForm({ ...rewardForm, value: '' })).toMatchObject({ ok: true, fields: { value: 0 } });
  });

  it('rechaza nombre corto, puntos en cero o con letras', () => {
    expect(validateRewardForm({ ...rewardForm, name: 'A' })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    expect(validateRewardForm({ ...rewardForm, points: '0' })).toMatchObject({ ok: false, errors: { points: expect.any(String) } });
    expect(validateRewardForm({ ...rewardForm, points: 'mil' })).toMatchObject({ ok: false, errors: { points: expect.any(String) } });
    expect(validateRewardForm({ ...rewardForm, points: '2000000' })).toMatchObject({ ok: false });
    expect(validateRewardForm({ ...rewardForm, value: '-5' })).toMatchObject({ ok: false, errors: { value: expect.any(String) } });
  });

  it('las opciones se separan por renglón o coma, sin repetidos, y ponen etiqueta por omisión', () => {
    expect(parseChoices('Ranch, BBQ\nCheddar;  Ranch ,')).toEqual(['Ranch', 'BBQ', 'Cheddar']);
    const r = validateRewardForm({ ...rewardForm, choicesText: 'Ranch\nBBQ' });
    expect(r).toMatchObject({ ok: true, fields: { choiceLabel: 'Elige una opción', choices: ['Ranch', 'BBQ'] } });
    const sin = validateRewardForm({ ...rewardForm, choiceLabel: 'Elige', choicesText: '' });
    expect(sin).toMatchObject({ ok: true, fields: { choiceLabel: null, choices: null } });
  });

  it('el id sale del nombre y no se repite', () => {
    expect(newRewardId('Combo VIP ¡Nuevo!', [])).toBe('combo-vip-nuevo');
    expect(newRewardId('Tiramisú', ['tiramisu'])).toBe('tiramisu-2');
    expect(newRewardId('Tiramisú', ['tiramisu', 'tiramisu-2'])).toBe('tiramisu-3');
    expect(newRewardId('🎁🎁', [])).toBe('recompensa');
    expect(newRewardId('x'.repeat(80), []).length).toBeLessThanOrEqual(36);
  });

  it('el formulario de edición regresa lo que había', () => {
    const f = rewardToForm({ id: 'a', name: 'Aderezo', points: 250, value: 15, choiceLabel: 'Elige', choices: ['Ranch', 'BBQ'] });
    expect(f).toEqual({ name: 'Aderezo', points: '250', value: '15', choiceLabel: 'Elige', choicesText: 'Ranch\nBBQ' });
  });

  it('lee la fila del servidor y arma la dirección de la foto', () => {
    const row = { id: 'refresco', name: 'Refresco', points: 600, value: 38, choice_label: 'Elige', choices: ['Coca-Cola', '', 3, 'Sprite'], image_path: 'refresco 1.jpg' };
    const r = rewardFromRow(row, 'https://abc.supabase.co/');
    expect(r.choices).toEqual(['Coca-Cola', 'Sprite']);
    expect(r.imageUrl).toBe('https://abc.supabase.co/storage/v1/object/public/reward-images/refresco%201.jpg');
    expect(rewardImageUrl('https://x.co', 'a.jpg')).toBe('https://x.co/storage/v1/object/public/reward-images/a.jpg');
    const plain = rewardFromRow({ ...row, choices: null, image_path: null }, 'https://abc.supabase.co');
    expect(plain).toEqual({ id: 'refresco', name: 'Refresco', points: 600, value: 38 });
  });
});

describe('puntos por cada $10', () => {
  it('se calcula con enteros (sin errores de decimales)', () => {
    expect(pointsForSubtotal(179, 10)).toBe(179);
    expect(pointsForSubtotal(179, 15)).toBe(268);
    expect(pointsForSubtotal(100, 3)).toBe(30);
    expect(pointsForSubtotal(29, 1)).toBe(2);
    expect(pointsForSubtotal(0, 10)).toBe(0);
    expect(pointsForSubtotal(100, 0)).toBe(0);
  });

  it('valida lo que escribe el dueño y da un ejemplo', () => {
    expect(validatePointsPer10('10')).toEqual({ ok: true, value: 10 });
    expect(validatePointsPer10('1,000')).toEqual({ ok: true, value: 1000 });
    expect(validatePointsPer10('0')).toMatchObject({ ok: false });
    expect(validatePointsPer10('1001')).toMatchObject({ ok: false });
    expect(validatePointsPer10('abc')).toMatchObject({ ok: false });
    expect(pointsExample(10)).toBe('Un pedido de $179 da 179 puntos.');
    expect(pointsExample(15, 100)).toBe('Un pedido de $100 da 150 puntos.');
  });
});

describe('cupones del dueño', () => {
  it('limpia el código y acepta lo básico', () => {
    const r = validateCouponForm(couponForm);
    expect(r).toEqual({
      ok: true,
      fields: { code: 'BIENVENIDA10', description: '10% a nuevos', type: 'percent', value: 10, min_subtotal: null, expires_at: null, max_uses: null, max_uses_per_user: null },
    });
  });

  it('guarda mínimo, vencimiento y límites', () => {
    const r = validateCouponForm({ ...couponForm, type: 'fixed', value: '30', minSubtotal: '150', expires: '2026-12-31', maxUses: '100', maxUsesPerUser: '1' });
    expect(r).toMatchObject({
      ok: true,
      fields: { type: 'fixed', value: 30, min_subtotal: 150, expires_at: '2026-12-31T23:59:59-06:00', max_uses: 100, max_uses_per_user: 1 },
    });
  });

  it('rechaza códigos raros, porcentajes de más y números inválidos', () => {
    expect(validateCouponForm({ ...couponForm, code: 'ab' })).toMatchObject({ ok: false, errors: { code: expect.any(String) } });
    expect(validateCouponForm({ ...couponForm, code: 'ÑANDÚ' })).toMatchObject({ ok: false, errors: { code: expect.any(String) } });
    expect(validateCouponForm({ ...couponForm, value: '150' })).toMatchObject({ ok: false, errors: { value: expect.any(String) } });
    expect(validateCouponForm({ ...couponForm, value: '0' })).toMatchObject({ ok: false });
    expect(validateCouponForm({ ...couponForm, type: 'fixed', value: '150' })).toMatchObject({ ok: true });
    expect(validateCouponForm({ ...couponForm, minSubtotal: '-1' })).toMatchObject({ ok: false, errors: { minSubtotal: expect.any(String) } });
    expect(validateCouponForm({ ...couponForm, maxUses: 'muchos' })).toMatchObject({ ok: false, errors: { maxUses: expect.any(String) } });
    expect(validateCouponForm({ ...couponForm, expires: '31/12/2026' })).toMatchObject({ ok: false, errors: { expires: expect.any(String) } });
    expect(validateCouponForm({ ...couponForm, description: 'x'.repeat(121) })).toMatchObject({ ok: false });
  });

  it('la fecha de vencimiento vale hasta las 11:59 pm de México y revisa que exista', () => {
    expect(endOfDayMx('2026-02-28')).toBe('2026-02-28T23:59:59-06:00');
    expect(endOfDayMx('2026-02-30')).toBeNull();
    expect(endOfDayMx('hoy')).toBeNull();
    // el último día todavía sirve en la noche del centro de México (05:00 UTC del día siguiente)
    const c = couponFromRow({ code: 'X1X', description: '', type: 'percent', value: 10, min_subtotal: null, expires_at: endOfDayMx('2026-12-31'), max_uses: null, max_uses_per_user: null, active: true });
    expect(applyCoupon('X1X', 100, [c], new Date('2027-01-01T05:00:00Z')).ok).toBe(true);
    expect(applyCoupon('X1X', 100, [c], new Date('2027-01-01T06:00:01Z')).ok).toBe(false);
  });

  it('pasa de fila a formulario y de vuelta, y se resume en una línea', () => {
    const c = couponFromRow({
      code: 'TEDDY20',
      description: '$20',
      type: 'fixed',
      value: 20,
      min_subtotal: 120,
      expires_at: '2026-12-31T23:59:59-06:00',
      max_uses: 50,
      max_uses_per_user: 1,
      active: true,
    });
    expect(couponToForm(c)).toMatchObject({ code: 'TEDDY20', type: 'fixed', value: '20', minSubtotal: '120', expires: '2026-12-31', maxUses: '50', maxUsesPerUser: '1' });
    expect(couponSummary(c, new Date('2026-12-01T12:00:00Z'))).toBe('$20 de descuento · desde $120 · hasta 2026-12-31 · 50 usos en total · 1 por cliente');
    expect(couponSummary({ ...c, expiresAt: '2020-01-01T00:00:00Z' }, new Date('2026-12-01T12:00:00Z'))).toContain('vencido');
  });

  it('lee el cupón que manda el servidor (con nulos) y descarta basura', () => {
    const raw = { code: 'HOLA10', description: 'x', type: 'percent', value: 10, minSubtotal: null, expiresAt: null, active: true, maxUses: 5, maxUsesPerUser: null, usedTotal: 5, usedByUser: 0 };
    const c = parseCoupon(raw);
    expect(c).toMatchObject({ code: 'HOLA10', maxUses: 5, usedTotal: 5, minSubtotal: undefined, expiresAt: undefined });
    expect(applyCoupon('hola10', 100, [c!])).toEqual({ ok: false, reason: 'Ese cupón ya se agotó.' });
    expect(parseCoupon(null)).toBeNull();
    expect(parseCoupon({ code: 'X', type: 'otro', value: 1 })).toBeNull();
    expect(parseCoupon({ code: 'X', type: 'fixed' })).toBeNull();
  });
});

describe('foto desde el teléfono', () => {
  it('decodifica base64 con y sin relleno, y con prefijo data:', () => {
    expect([...base64ToBytes('SG9sYQ==')]).toEqual([72, 111, 108, 97]); // "Hola"
    expect([...base64ToBytes('SG9sYQ')]).toEqual([72, 111, 108, 97]);
    expect([...base64ToBytes('data:image/jpeg;base64,SG9sYQ==')]).toEqual([72, 111, 108, 97]);
    expect([...base64ToBytes('QUJD')]).toEqual([65, 66, 67]); // "ABC"
    expect(base64ToBytes('').length).toBe(0);
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect([...base64ToBytes(Buffer.from(bytes).toString('base64'))]).toEqual([...bytes]);
  });
});
