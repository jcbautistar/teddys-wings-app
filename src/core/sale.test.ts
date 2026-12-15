import { describe, expect, it } from 'vitest';

import { parseSaleOptions, parseSaleQuote, saleErrorText, saleSummaryLines } from './sale';

describe('venta en mesa', () => {
  it('lee las opciones del servidor', () => {
    expect(parseSaleOptions({ status: 'denied' })).toBeNull();
    const o = parseSaleOptions({ status: 'ok', name: 'Ana', balance: 500, rewards: [{ id: 'papas', name: 'Papas', points: 900, choiceLabel: null, choices: null }] });
    expect(o?.balance).toBe(500);
    expect(o?.rewards).toHaveLength(1);
  });
  it('lee el cálculo y arma el resumen', () => {
    const q = parseSaleQuote({ status: 'ok', committed: false, name: 'Ana', subtotal: 300, discount: 60, couponDescription: '20%', toPay: 240, rewardName: 'Refresco', pointsSpent: 600, pointsEarned: 240, balance: 1000 });
    expect(q?.toPay).toBe(240);
    const lines = saleSummaryLines(q!, 'Sprite');
    expect(lines[0]).toContain('240');
    expect(lines.join(' ')).toContain('Sprite');
    expect(lines.join(' ')).toContain('240');
  });
  it('explica los errores en español', () => {
    expect(saleErrorText('coupon_expired')).toMatch(/venci/);
    expect(saleErrorText('coupon_min', { min: 200 })).toMatch(/200/);
    expect(saleErrorText('not_enough_points', { needed: 600, balance: 100 })).toMatch(/600/);
    expect(saleErrorText('algo_raro')).toMatch(/Inténtalo/);
  });
});
