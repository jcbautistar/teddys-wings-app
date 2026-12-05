import { describe, expect, it } from 'vitest';

import { addLine, cartCount, cartSubtotal, lineKey, setQuantity } from './cart';
import { checkDelivery, distanceKm } from './delivery';
import { PRODUCTS, PRODUCTS_BY_ID, getProduct } from './menu-data';
import { formatMXN } from './money';
import {
  describeSelection,
  normalizeSelection,
  pieceSplit,
  splitHasRemainder,
  splitPieces,
  startingPrice,
  unitPrice,
  validateSelection,
} from './options';
import { REWARD_CATALOG, canRedeem, formatPoints, pointsBalance, pointsForSubtotal, redeem } from './rewards';
import type { CartLine, LedgerEntry } from './types';
import { isMxPhone, normalizePhone } from './validation';

const teddy = PRODUCTS_BY_ID['teddy-burger'];
const alitas = PRODUCTS_BY_ID['alitas-boneless'];

describe('menú', () => {
  it('tiene ids únicos y precios enteros positivos', () => {
    const ids = PRODUCTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PRODUCTS) {
      expect(Number.isInteger(p.basePrice)).toBe(true);
      for (const g of p.optionGroups) {
        const choiceIds = g.choices.map((c) => c.id);
        expect(new Set(choiceIds).size).toBe(choiceIds.length);
        for (const c of g.choices) expect(Number.isInteger(c.price)).toBe(true);
      }
    }
  });

  it('las bebidas del combo existen como productos', () => {
    const drinks = teddy.optionGroups.find((g) => g.id === 'bebida')!.choices;
    expect(drinks.length).toBe(12);
    for (const d of drinks) expect(getProduct(d.id)).toBeDefined();
  });

  it('precios de referencia del menú', () => {
    expect(startingPrice(teddy)).toBe(79);
    expect(startingPrice(alitas)).toBe(99);
    expect(startingPrice(PRODUCTS_BY_ID['papas-francesa'])).toBe(55);
    expect(startingPrice(PRODUCTS_BY_ID['wagyu-cross'])).toBe(299);
  });
});

describe('opciones y precio', () => {
  it('hamburguesa con doble carne y combo', () => {
    const sel = { carne: ['doble'], combo: ['combo'], bebida: ['soda-sprite'] };
    expect(validateSelection(teddy, sel)).toEqual([]);
    expect(unitPrice(teddy, sel)).toBe(79 + 39 + 79);
  });

  it('el aderezo extra solo se ofrece en snacks y alitas, no en hamburguesas ni gourmet', () => {
    const offers = (id: string) => PRODUCTS_BY_ID[id].optionGroups.some((g) => g.id === 'aderezo');
    expect(offers('teddy-burger')).toBe(false);
    expect(offers('golden-burger')).toBe(false);
    expect(offers('sirloin')).toBe(false);
    expect(offers('alitas-boneless')).toBe(true);
    expect(offers('snack-box')).toBe(true);
    expect(offers('papas-francesa')).toBe(true);
  });

  it('la bebida del combo nunca es una malteada', () => {
    const drinks = teddy.optionGroups.find((g) => g.id === 'bebida')!.choices;
    expect(drinks.every((d) => d.id.startsWith('soda-') || d.id.startsWith('fresh-'))).toBe(true);
  });

  it('el combo exige elegir bebida; sin combo la bebida no cuenta', () => {
    expect(validateSelection(teddy, { combo: ['combo'] })).toEqual(['En "Bebida del combo" elige 1.']);
    expect(unitPrice(teddy, { bebida: ['soda-sprite'] })).toBe(79);
    expect(normalizeSelection(teddy, { bebida: ['soda-sprite'] })).toEqual({});
  });

  it('alitas: 6 piezas = 1 salsa; de 12 en adelante se puede elegir desde 1 hasta el máximo', () => {
    const p6 = { tipo: ['alitas'], tamano: ['p6'] };
    expect(validateSelection(alitas, p6)).toEqual(['En "Salsas" elige 1.']);
    expect(validateSelection(alitas, { ...p6, salsas: ['diablo'] })).toEqual([]);

    const p12 = { tipo: ['alitas'], tamano: ['p12'] };
    expect(validateSelection(alitas, p12)).toEqual(['En "Salsas" elige al menos 1.']);
    // 12 piezas de una sola salsa: válido
    expect(validateSelection(alitas, { ...p12, salsas: ['diablo'] })).toEqual([]);
    expect(validateSelection(alitas, { ...p12, salsas: ['diablo', 'bbq'] })).toEqual([]);
    expect(unitPrice(alitas, { ...p12, salsas: ['diablo'] })).toBe(179);
    expect(unitPrice(alitas, { ...p12, salsas: ['diablo', 'bbq'] })).toBe(179);
    // pero no más de 2
    expect(normalizeSelection(alitas, { ...p12, salsas: ['diablo', 'bbq', 'cajun'] }).salsas).toEqual(['diablo', 'bbq']);

    const p32 = { tipo: ['boneless'], tamano: ['p32'] };
    for (const n of [1, 2, 3, 4]) {
      expect(validateSelection(alitas, { ...p32, salsas: ['diablo', 'bbq', 'cajun', 'bufalo'].slice(0, n) })).toEqual([]);
    }
  });

  it('alitas: 24 piezas aceptan 1, 2 o 3 salsas y 32 piezas 1 a 4 (nunca más)', () => {
    const salsas = ['diablo', 'bbq', 'cajun', 'bufalo', 'mezcal'];
    for (const [tamano, max, price] of [['p24', 3, 299], ['p32', 4, 389]] as const) {
      const base = { tipo: ['alitas'], tamano: [tamano] };
      expect(validateSelection(alitas, base)).toEqual(['En "Salsas" elige al menos 1.']);
      for (let n = 1; n <= max; n++) {
        const sel = { ...base, salsas: salsas.slice(0, n) };
        expect(validateSelection(alitas, sel), `${tamano} con ${n}`).toEqual([]);
        expect(unitPrice(alitas, sel)).toBe(price);
      }
      expect(normalizeSelection(alitas, { ...base, salsas }).salsas).toHaveLength(max);
    }
  });

  it('alitas: reparte las piezas en partes iguales entre las salsas (las sobrantes, a las primeras)', () => {
    expect(splitPieces(12, 2)).toEqual([6, 6]);
    expect(splitPieces(24, 3)).toEqual([8, 8, 8]);
    expect(splitPieces(32, 3)).toEqual([11, 11, 10]);
    expect(splitPieces(32, 4)).toEqual([8, 8, 8, 8]);
    expect(splitPieces(12, 1)).toEqual([12]);
    expect(splitPieces(0, 2)).toEqual([]);

    const group = alitas.optionGroups.find((g) => g.id === 'salsas')!;
    const sel = { tipo: ['alitas'], tamano: ['p32'], salsas: ['diablo', 'bbq', 'cajun'] };
    expect(pieceSplit(alitas, sel, group)).toEqual([
      { id: 'diablo', pieces: 11 },
      { id: 'bbq', pieces: 11 },
      { id: 'cajun', pieces: 10 },
    ]);
    expect(pieceSplit(alitas, { tipo: ['alitas'], tamano: ['p32'] }, group)).toBeNull();
    expect(splitHasRemainder(alitas, { tamano: ['p32'] }, group)).toBe(true); // 32 entre 3
    expect(splitHasRemainder(alitas, { tamano: ['p24'] }, group)).toBe(false); // 24 entre 2, 3: exacto
    expect(splitHasRemainder(alitas, { tamano: ['p12'] }, group)).toBe(false);
  });

  it('alitas: el carrito anota las piezas por salsa solo cuando hay 2 o más', () => {
    const base = { tipo: ['boneless'], tamano: ['p24'] };
    expect(describeSelection(alitas, { ...base, salsas: ['diablo'] })).toContain('Salsas: Diablo');
    expect(describeSelection(alitas, { ...base, salsas: ['diablo', 'bbq', 'cajun'] })).toContain(
      'Salsas: Diablo (8 pzas), BBQ (8 pzas), Cajún (8 pzas)',
    );
    const p32 = { tipo: ['alitas'], tamano: ['p32'], salsas: ['diablo', 'bbq', 'cajun'] };
    expect(describeSelection(alitas, p32)).toContain('Salsas: Diablo (11 pzas), BBQ (11 pzas), Cajún (10 pzas)');
  });

  it('alitas: sin tamaño pide primero el tamaño', () => {
    const errors = validateSelection(alitas, { tipo: ['boneless'] });
    expect(errors).toContain('En "Tamaño" elige 1.');
    expect(errors).toContain('Primero elige "Tamaño".');
  });

  it('alitas: al cambiar a un tamaño menor se recortan las salsas sobrantes', () => {
    const sel = { tipo: ['alitas'], tamano: ['p6'], salsas: ['diablo', 'bbq', 'cajun'] };
    expect(normalizeSelection(alitas, sel).salsas).toEqual(['diablo']);
  });

  it('alitas combo 24 piezas con dos aderezos', () => {
    const sel = {
      tipo: ['boneless'],
      tamano: ['p24'],
      salsas: ['diablo', 'bbq', 'cajun'],
      combo: ['combo'],
      bebida: ['fresh-lichi'],
      aderezo: ['ranch', 'cheddar'],
    };
    expect(validateSelection(alitas, sel)).toEqual([]);
    expect(unitPrice(alitas, sel)).toBe(299 + 79 + 30);
    expect(describeSelection(alitas, sel)).toContain('Tamaño: 24 piezas');
    expect(describeSelection(alitas, sel)).toContain('Hazla combo: papas 200 g + bebida');
    expect(describeSelection(alitas, sel)).toContain('Aderezo extra: Ranch, Cheddar');
  });

  it('ignora opciones inexistentes', () => {
    const snack = PRODUCTS_BY_ID['snack-box'];
    expect(normalizeSelection(snack, { aderezo: ['no-existe', 'ranch'] })).toEqual({ aderezo: ['ranch'] });
    // aderezo no existe en hamburguesas: se descarta
    expect(normalizeSelection(teddy, { aderezo: ['ranch'] })).toEqual({});
  });
});

describe('carrito', () => {
  it('junta líneas idénticas y separa las distintas', () => {
    let lines: CartLine[] = [];
    lines = addLine(lines, teddy, {}, 1);
    lines = addLine(lines, teddy, {}, 2);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(3);
    lines = addLine(lines, teddy, { carne: ['doble'] }, 1);
    lines = addLine(lines, teddy, {}, 1, 'sin cebolla');
    expect(lines).toHaveLength(3);
    expect(cartCount(lines)).toBe(5);
  });

  it('calcula el subtotal y quita al llegar a 0', () => {
    let lines: CartLine[] = [];
    lines = addLine(lines, teddy, {}, 2); // 158
    lines = addLine(lines, PRODUCTS_BY_ID['tiramisu'], {}, 1); // 69
    expect(cartSubtotal(lines, getProduct)).toBe(227);
    lines = setQuantity(lines, lines[0].id, 0);
    expect(lines).toHaveLength(1);
  });

  it('lineKey no depende del orden de las opciones', () => {
    expect(lineKey('x', { b: ['2', '1'], a: ['9'] })).toBe(lineKey('x', { a: ['9'], b: ['1', '2'] }));
  });
});

describe('zona de entrega', () => {
  const center = { lat: 19.1793996, lng: -99.600025 };
  it('el centro está a 0 km', () => {
    expect(distanceKm(center, center)).toBe(0);
  });
  it('~1 km al norte: delivery gratis', () => {
    const r = checkDelivery({ lat: center.lat + 0.009, lng: center.lng }, center, 2);
    expect(r.mode).toBe('free_delivery');
    expect(r.distanceKm).toBeGreaterThan(0.95);
    expect(r.distanceKm).toBeLessThan(1.05);
  });
  it('~3.3 km al norte: solo pickup', () => {
    expect(checkDelivery({ lat: center.lat + 0.03, lng: center.lng }, center, 2).mode).toBe('pickup_only');
  });
  it('justo en el borde (2 km) cuenta como dentro', () => {
    const edge = { lat: center.lat + 2 / 111.19493, lng: center.lng };
    expect(checkDelivery(edge, center, 2.01).mode).toBe('free_delivery');
  });
});

describe('puntos', () => {
  it('10 puntos por cada $10 (1 por peso)', () => {
    expect(pointsForSubtotal(79)).toBe(79);
    expect(pointsForSubtotal(100)).toBe(100);
    expect(pointsForSubtotal(9)).toBe(9);
    expect(pointsForSubtotal(0)).toBe(0);
    expect(pointsForSubtotal(79.9)).toBe(79); // sin fracciones
  });

  it('las recompensas valen ~6% de lo que se gasta, igual que antes de pasar a miles', () => {
    for (const r of REWARD_CATALOG) {
      const back = r.value / r.points; // pesos regalados por punto
      expect(back).toBeGreaterThan(0.05);
      expect(back).toBeLessThan(0.07);
    }
  });

  it('los puntos se escriben con comas', () => {
    expect(formatPoints(0)).toBe('0');
    expect(formatPoints(999)).toBe('999');
    expect(formatPoints(1300)).toBe('1,300');
    expect(formatPoints(1234567)).toBe('1,234,567');
    expect(formatPoints(-600)).toBe('-600');
  });

  it('canje: descuenta puntos y bloquea si no alcanza', () => {
    const earned: LedgerEntry = { id: '1', at: '2026-11-26T00:00:00Z', delta: 1000, reason: 'purchase' };
    const reward = REWARD_CATALOG.find((r) => r.id === 'refresco')!; // 600
    expect(canRedeem(1000, reward)).toBe(true);
    const after = redeem([earned], reward, new Date('2026-11-27T00:00:00Z'));
    expect(pointsBalance(after)).toBe(400);
    expect(() => redeem(after, reward)).toThrow('Puntos insuficientes');
  });
});

describe('formato', () => {
  it('formatMXN', () => {
    expect(formatMXN(79)).toBe('$79');
    expect(formatMXN(1234)).toBe('$1,234');
    expect(formatMXN(0)).toBe('$0');
  });
});

describe('validación de cuenta', () => {
  it('normaliza celulares mexicanos', () => {
    expect(normalizePhone('+52 722 123 4567')).toBe('7221234567');
    expect(normalizePhone('(722) 123-4567')).toBe('7221234567');
    expect(normalizePhone('5217221234567')).toBe('7221234567');
    expect(isMxPhone('722123456')).toBe(false);
  });
});

describe('sin salsa', () => {
  const alitas = PRODUCTS_BY_ID['alitas-boneless'];
  const base = { tipo: ['alitas'], tamano: ['p12'] };
  it('es una selección válida y no reparte piezas', () => {
    const sel = { ...base, salsas: ['sin-salsa'] };
    expect(validateSelection(alitas, sel)).toEqual([]);
    expect(describeSelection(alitas, sel)).toContain('Salsas: Sin salsa');
  });
  it('si viene junto con salsas, gana "sin salsa"', () => {
    const sel = normalizeSelection(alitas, { ...base, salsas: ['diablo', 'sin-salsa'] });
    expect(sel.salsas).toEqual(['sin-salsa']);
  });
  it('sigue pidiendo al menos una opción', () => {
    expect(validateSelection(alitas, base).length).toBeGreaterThan(0);
  });
  it('el precio no cambia', () => {
    expect(unitPrice(alitas, { ...base, salsas: ['sin-salsa'] })).toBe(179);
  });
});
