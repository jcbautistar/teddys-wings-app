import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { ACCESS_METHODS, accessMethodLabel, cleanAccess, validateAccess } from './access';
import { isChoiceSoldOut, isProductSoldOut, soldOutInSelection, stockSections, toggleKey } from './availability';
import { BRANCH, getBranch, reviewLink } from './config';
import { PRODUCTS, PRODUCTS_BY_ID, noteHintFor } from './menu-data';
import { unitPrice, validateSelection } from './options';
import {
  makeHandoffCode,
  rewardLine,
  statusEmoji,
  statusMotion,
  verifyHandoff,
  ORDER_FLOW,
  type OrderStatus,
} from './orders';
import { REWARD_CATALOG, getReward, isRewardReady, pointsBalance, redeem } from './rewards';
import type { LedgerEntry } from './types';

describe('menú: comentarios del dueño', () => {
  it('la doble carne cuesta +$39, y en la Chicken Teddy +$49', () => {
    const base = (id: string) => PRODUCTS_BY_ID[id].basePrice;
    expect(unitPrice(PRODUCTS_BY_ID['teddy-burger'], { carne: ['doble'] })).toBe(base('teddy-burger') + 39);
    expect(unitPrice(PRODUCTS_BY_ID['chicken-teddy'], { carne: ['doble'] })).toBe(base('chicken-teddy') + 49);
  });

  it('las burgers gourmet (Golden y Marina) se pueden hacer combo (+$79) con bebida obligatoria', () => {
    for (const id of ['golden-burger', 'marina-burger']) {
      const p = PRODUCTS_BY_ID[id];
      expect(unitPrice(p, { combo: ['combo'], bebida: ['soda-sprite'] })).toBe(p.basePrice + 79);
      expect(validateSelection(p, { combo: ['combo'] }).length).toBeGreaterThan(0);
      expect(validateSelection(p, {})).toEqual([]);
    }
  });

  it('los cortes premium no llevan combo; solo aceptan un refresco opcional al precio del menú', () => {
    for (const id of ['sirloin', 'picana', 'rib-eye', 'wagyu-cross']) {
      const p = Object.values(PRODUCTS_BY_ID).find((x) => x.id.startsWith(id))!;
      expect(p, id).toBeDefined();
      expect(p.optionGroups.map((g) => g.id)).toEqual(['refresco-extra']);
      expect(validateSelection(p, {})).toEqual([]);
      expect(unitPrice(p, { 'refresco-extra': ['soda-sprite'] })).toBe(p.basePrice + PRODUCTS_BY_ID['soda-sprite'].basePrice);
      // solo refrescos: ni malteadas ni bebidas fresh
      const ids = p.optionGroups[0].choices.map((c) => c.id);
      expect(ids.every((c) => c.startsWith('soda-'))).toBe(true);
    }
  });

  it('las burgers con verdura dicen "lechuga y tomate" y ninguna sugiere cebolla', () => {
    for (const id of ['teddy-burger', 'aloha-burger', 'grill-burger', 'cowboy-burger', 'marina-burger', 'porky-burger', 'chicken-teddy']) {
      expect(PRODUCTS_BY_ID[id].description).toContain('lechuga y tomate');
    }
    for (const p of PRODUCTS) expect(noteHintFor(p).toLowerCase()).not.toContain('cebolla');
  });

  it('el aderezo extra solo existe en alitas/boneless y snacks', () => {
    for (const p of PRODUCTS) {
      const has = p.optionGroups.some((g) => g.id === 'aderezo');
      expect(has).toBe(p.categoryId === 'alitas' || p.categoryId === 'snacks');
    }
  });
});

describe('reseña de Google por sucursal', () => {
  it('sin enlace configurado abre la ficha de la sucursal en Google Maps', () => {
    const url = reviewLink({ ...BRANCH, googlePlaceId: undefined, googleReviewUrl: undefined });
    expect(url.startsWith('https://www.google.com/maps/search/?api=1&query=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('Calimaya');
  });

  it('Calimaya ya tiene su Place ID y abre directo la ventana de reseña', () => {
    expect(BRANCH.googlePlaceId).toBeTruthy();
    expect(reviewLink(BRANCH)).toBe(`https://search.google.com/local/writereview?placeid=${BRANCH.googlePlaceId}`);
  });

  it('con Place ID abre directo la ventana para escribir la reseña', () => {
    expect(reviewLink({ ...BRANCH, googlePlaceId: 'ChIJabc' })).toBe('https://search.google.com/local/writereview?placeid=ChIJabc');
  });

  it('el enlace corto de reseñas tiene prioridad', () => {
    expect(reviewLink({ ...BRANCH, googlePlaceId: 'ChIJabc', googleReviewUrl: 'https://g.page/r/xyz/review' })).toBe('https://g.page/r/xyz/review');
  });

  it('una sucursal desconocida cae en la principal', () => {
    expect(getBranch('no-existe').id).toBe(BRANCH.id);
    expect(getBranch(undefined).id).toBe(BRANCH.id);
  });
});

describe('estado del pedido: emojis y movimiento', () => {
  it('cada paso tiene su emoji', () => {
    expect(statusEmoji('received', 'delivery')).toBe('☑️');
    expect(statusEmoji('preparing', 'pickup')).toBe('🧑‍🍳🍔');
    expect(statusEmoji('on_the_way', 'delivery')).toBe('🏍️🔥');
    expect(statusEmoji('ready', 'pickup')).toBe('🛍️🔥');
    expect(statusEmoji('delivered', 'delivery')).toBe('✅');
  });

  it('todos los pasos del flujo tienen emoji y movimiento', () => {
    for (const mode of ['pickup', 'delivery'] as const) {
      for (const step of ORDER_FLOW[mode] as OrderStatus[]) {
        expect(statusEmoji(step, mode).length).toBeGreaterThan(0);
        expect(statusMotion(step, mode)).not.toBe('none');
      }
    }
  });
});

describe('código de entrega', () => {
  it('siempre tiene 4 dígitos, con ceros a la izquierda', () => {
    expect(makeHandoffCode(() => 0)).toBe('0000');
    expect(makeHandoffCode(() => 0.0042)).toBe('0042');
    expect(makeHandoffCode(() => 0.99999)).toBe('9999');
    for (let i = 0; i < 200; i++) expect(makeHandoffCode()).toMatch(/^\d{4}$/);
  });
});

describe('acceso a fraccionamientos', () => {
  it('pide el nombre del fraccionamiento', () => {
    expect(validateAccess({ community: ' ' }).community).toBeDefined();
    expect(validateAccess({ community: 'Rancho San Diego' })).toEqual({});
    expect(validateAccess(null)).toEqual({});
  });

  it('ofrece los 3 métodos y los nombra', () => {
    expect(ACCESS_METHODS.map((m) => m.id)).toEqual(['meet_at_gate', 'qr_pass', 'guard_calls']);
    expect(accessMethodLabel('guard_calls')).toContain('caseta');
  });

  it('solo conserva la captura del pase si el método es QR', () => {
    const base = { community: '  Los Pinos ', passUri: 'file://pase.png', notes: '  casa 3  ' };
    expect(cleanAccess({ ...base, method: 'qr_pass' })).toEqual({ community: 'Los Pinos', method: 'qr_pass', passUri: 'file://pase.png', notes: 'casa 3' });
    expect(cleanAccess({ ...base, method: 'meet_at_gate' }).passUri).toBeUndefined();
    expect(cleanAccess({ community: 'X1', method: 'guard_calls', notes: '   ' }).notes).toBeUndefined();
  });
});

describe('canje de recompensas', () => {
  const ledger = (n: number): LedgerEntry[] => [{ id: 'a', at: '2026-11-27T00:00:00Z', delta: n, reason: 'purchase' }];
  const aderezo = getReward('aderezo')!;

  it('las recompensas con opciones piden elegir una', () => {
    expect(isRewardReady(aderezo)).toBe(false);
    expect(isRewardReady(aderezo, 'Ranch')).toBe(true);
    expect(isRewardReady(aderezo, 'Mayonesa')).toBe(false);
    expect(isRewardReady(getReward('tiramisu')!)).toBe(true);
  });

  it('canjear descuenta los puntos y guarda a qué pedido pertenece', () => {
    const after = redeem(ledger(1000), aderezo, new Date('2026-11-27T01:00:00Z'), 'o123');
    expect(pointsBalance(after)).toBe(1000 - aderezo.points);
    expect(after[0]).toMatchObject({ reason: 'redeem', orderId: 'o123', delta: -aderezo.points });
  });

  it('no deja canjear sin puntos suficientes', () => {
    expect(() => redeem(ledger(aderezo.points - 1), aderezo)).toThrow();
  });

  it('la línea del pedido por canje es gratis', () => {
    const line = rewardLine(aderezo, 'BBQ');
    expect(line).toMatchObject({ unitPrice: 0, quantity: 1, isReward: true });
    expect(line.details).toEqual(['BBQ', 'Canje de puntos']);
  });

  it('las opciones del catálogo coinciden con productos reales del menú', () => {
    const fresh = REWARD_CATALOG.find((r) => r.id === 'fresh')!;
    const names = PRODUCTS.filter((p) => p.categoryId === 'bebidas').map((p) => p.name);
    for (const c of fresh.choices!) expect(names).toContain(c);
  });
});

describe('fotos del menú', () => {
  const imagesModule = readFileSync('src/ui/product-images.ts', 'utf8');

  it('todos los productos tienen foto (Wagyu Cross usa la genérica de corte premium)', () => {
    for (const p of PRODUCTS) {
      const shared = p.id.startsWith('wagyu-cross');
      const file = shared ? 'corte-premium' : p.id;
      expect(existsSync(`assets/products/${file}.jpg`), `falta la foto de ${p.id}`).toBe(true);
      if (!shared) expect(imagesModule, `product-images.ts no incluye ${p.id}`).toContain(`'${p.id}': require(`);
    }
  });

  it('no hay fotos sin usar en product-images.ts', () => {
    const keys = [...imagesModule.matchAll(/'([a-z0-9-]+)': require/g)].map((m) => m[1]);
    // Productos que solo viven en la base de datos (no en el menú de respaldo del código).
    const soloEnBaseDeDatos = ['malteada-snickers'];
    for (const k of keys) if (!soloEnBaseDeDatos.includes(k)) expect(PRODUCTS_BY_ID[k], `${k} no existe en el menú`).toBeDefined();
  });
});

describe('productos agotados', () => {
  const teddy = PRODUCTS_BY_ID['teddy-burger'];
  const alitas = PRODUCTS_BY_ID['alitas-boneless'];
  const rib = Object.values(PRODUCTS_BY_ID).find((p) => p.id.startsWith('rib-eye'))!;

  it('un producto agotado se detecta por su id', () => {
    expect(isProductSoldOut(['teddy-burger'], 'teddy-burger')).toBe(true);
    expect(isProductSoldOut(['teddy-burger'], 'smash-teddy')).toBe(false);
    expect(soldOutInSelection(teddy, {}, ['teddy-burger'])).toEqual([teddy.name]);
  });

  it('una salsa agotada solo afecta a quien la eligió', () => {
    const sel = { tipo: ['alitas'], tamano: ['p12'], salsas: ['diablo', 'bbq'] };
    expect(soldOutInSelection(alitas, sel, ['salsas:diablo'])).toEqual(['Diablo']);
    expect(soldOutInSelection(alitas, sel, ['salsas:cajun'])).toEqual([]);
    // la salsa BBQ y el aderezo BBQ son cosas distintas
    expect(isChoiceSoldOut(['aderezo:bbq'], alitas.optionGroups.find((g) => g.id === 'salsas')!, 'bbq')).toBe(false);
  });

  it('agotar un refresco lo quita del producto, del combo y de los cortes premium', () => {
    const combo = { combo: ['combo'], bebida: ['soda-sprite'] };
    expect(soldOutInSelection(teddy, combo, ['soda-sprite']).length).toBe(1);
    expect(soldOutInSelection(rib, { 'refresco-extra': ['soda-sprite'] }, ['soda-sprite']).length).toBe(1);
    expect(isProductSoldOut(['soda-sprite'], 'soda-sprite')).toBe(true);
    expect(soldOutInSelection(teddy, combo, ['soda-coca-cola'])).toEqual([]);
  });

  it('agotar el combo o la doble carne', () => {
    expect(soldOutInSelection(teddy, { combo: ['combo'], bebida: ['soda-sprite'] }, ['combo:combo']).length).toBe(1);
    expect(soldOutInSelection(teddy, { carne: ['doble'] }, ['carne:doble']).length).toBe(1);
    expect(soldOutInSelection(teddy, {}, ['carne:doble'])).toEqual([]);
  });

  it('la lista del equipo cubre todos los productos, salsas y aderezos, sin llaves repetidas', () => {
    const sections = stockSections();
    const keys = sections.flatMap((s) => s.items.map((i) => i.key));
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of PRODUCTS) expect(keys, p.id).toContain(p.id);
    expect(keys).toContain('salsas:diablo');
    expect(keys).toContain('aderezo:ranch');
    expect(keys).toContain('carne:doble');
    expect(keys).toContain('combo:combo');
    expect(keys.filter((k) => k.startsWith('salsas:')).length).toBe(22);
  });

  it('toggleKey agrega y quita sin repetir', () => {
    expect(toggleKey([], 'a')).toEqual(['a']);
    expect(toggleKey(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('confirmar entrega con el código', () => {
  const order = (status: 'received' | 'preparing' | 'ready' | 'on_the_way' | 'delivered') => ({ status, handoffCode: '0472' });

  it('solo entrega cuando está listo o en camino y el código coincide', () => {
    expect(verifyHandoff(order('on_the_way'), '0472')).toBe('ok');
    expect(verifyHandoff(order('ready'), '0 4 7 2')).toBe('ok');
    expect(verifyHandoff(order('on_the_way'), '0473')).toBe('wrong');
    expect(verifyHandoff(order('on_the_way'), '')).toBe('wrong');
  });

  it('antes de salir no se puede entregar, aunque el código sea correcto', () => {
    expect(verifyHandoff(order('received'), '0472')).toBe('not_ready');
    expect(verifyHandoff(order('preparing'), '0472')).toBe('not_ready');
  });

  it('un pedido ya entregado no se vuelve a cerrar', () => {
    expect(verifyHandoff(order('delivered'), '0472')).toBe('closed');
  });
});
