import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { closureMessage, isClosedAt, parseClosure } from './closure';
import { BRANCHES } from './config';
import { FEATURED } from './featured';
import { PRODUCTS, PRODUCTS_BY_ID } from './menu-data';
import { cartShortage, piecesOf, soldOutByStock } from './piece-stock';

const s = BRANCHES[0].schedule;
const nochebuena = Date.parse('2026-12-25T02:00:00Z'); // jueves 24 dic, 8:00 pm
const medianoche = '2026-12-25T06:00:00+00:00';

describe('cerrar la tienda', () => {
  it('solo hoy: cerrada hasta la medianoche y luego abre sola', () => {
    const c = parseClosure({ closed: true, closed_until: medianoche }, nochebuena)!;
    expect(closureMessage(c, nochebuena, s)).toBe('Hoy no abrimos. Te esperamos mañana a las 3:00 pm.');
    expect(isClosedAt(c, Date.parse('2026-12-25T22:00:00Z'))).toBe(false);
    expect(parseClosure({ closed: true, closed_until: medianoche }, Date.parse(medianoche))).toBeNull();
  });
  it('se salta el día de descanso (lunes)', () => {
    const domingo = Date.parse('2026-12-27T22:00:00Z');
    expect(closureMessage({ until: Date.parse('2026-12-28T06:00:00Z') }, domingo, s)).toContain('el martes');
  });
  it('sin fecha: cerrada hasta que la abran; abierta = null', () => {
    expect(isClosedAt(parseClosure({ closed: true, closed_until: null }, nochebuena), nochebuena + 9e9)).toBe(true);
    expect(parseClosure({ closed: false, closed_until: null }, nochebuena)).toBeNull();
  });
});

describe('inventario por piezas', () => {
  const p = PRODUCTS_BY_ID['alitas-boneless'];
  const get = (id: string) => PRODUCTS_BY_ID[id];
  const line = (tipo: string, tamano: string, quantity = 1) => ({ id: tipo + tamano, productId: p.id, selection: { tipo: [tipo], tamano: [tamano] }, quantity });
  it('cuenta piezas y avisa cuando el carrito pide más de lo que hay', () => {
    expect(piecesOf(p, line('alitas', 'p12').selection)).toEqual({ kind: 'alitas', pieces: 12 });
    const cart = [line('alitas', 'p12', 2), line('boneless', 'p6')];
    expect(cartShortage(cart, get, { alitas: 24 })).toBeNull();
    expect(cartShortage(cart, get, { alitas: 20 })).toContain('Solo quedan 20 piezas de alitas');
    expect(cartShortage(cart, get, {})).toBeNull();
  });
  it('se agota solo cuando no alcanza para la orden más chica', () => {
    expect(soldOutByStock({ alitas: 6 }, PRODUCTS)).toEqual([]);
    expect(soldOutByStock({ alitas: 5 }, PRODUCTS)).toEqual(['tipo:alitas']);
    expect(soldOutByStock({ alitas: 0, boneless: 3 }, PRODUCTS)).toContain('alitas-boneless');
  });
});

it('las tarjetas del Inicio tienen producto y foto', () => {
  for (const f of FEATURED) {
    if (f.productId !== 'smash-doble') expect(PRODUCTS_BY_ID[f.productId], f.productId).toBeDefined();
    expect(existsSync(`assets/products/${f.id}.jpg`), f.id).toBe(true);
  }
});
