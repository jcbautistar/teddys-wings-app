import { describe, expect, it } from 'vitest';

import { stockSections } from './availability';
import { parseDemand } from './demand';
import { buildOrder } from './place-order';

describe('agotados por sucursal', () => {
  it('oculta lo que la sucursal no vende y usa sus nombres', () => {
    const all = stockSections().flatMap((s) => s.items.map((i) => i.key));
    const first = all.find((k) => k === 'teddy-burger')!;
    const view = { hidden: new Set([first]), names: new Map([['smash-teddy', 'Smash SFR']]) };
    const keys = stockSections(view).flatMap((s) => s.items);
    expect(keys.some((i) => i.key === first)).toBe(false);
    expect(keys.find((i) => i.key === 'smash-teddy')?.name).toBe('Smash SFR');
  });
});

describe('pausar domicilio', () => {
  it('el servidor responde si está pausado', () => {
    expect(parseDemand({ level: 'normal', extraMinutes: 0, deliveryPaused: true }).deliveryPaused).toBe(true);
    expect(parseDemand({ level: 'high', extraMinutes: 20 }).deliveryPaused).toBeUndefined();
    expect(typeof buildOrder).toBe('function');
  });
});
