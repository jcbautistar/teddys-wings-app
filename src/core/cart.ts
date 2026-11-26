import { normalizeSelection, unitPrice } from './options';
import type { CartLine, Product, Selection } from './types';

type ProductLookup = (productId: string) => Product | undefined;

/** Dos líneas son "iguales" si tienen el mismo producto, opciones y nota. */
export function lineKey(productId: string, selection: Selection, note?: string): string {
  const parts = Object.keys(selection)
    .sort()
    .map((g) => `${g}=${[...selection[g]].sort().join('+')}`);
  return `${productId}|${parts.join(';')}|${(note ?? '').trim().toLowerCase()}`;
}

export function addLine(lines: CartLine[], product: Product, selection: Selection, quantity: number, note?: string): CartLine[] {
  const clean = normalizeSelection(product, selection);
  const cleanNote = note?.trim() || undefined;
  const key = lineKey(product.id, clean, cleanNote);
  const existing = lines.find((l) => lineKey(l.productId, l.selection, l.note) === key);
  if (existing) {
    return lines.map((l) => (l.id === existing.id ? { ...l, quantity: l.quantity + quantity } : l));
  }
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  return [...lines, { id, productId: product.id, selection: clean, quantity, note: cleanNote }];
}

export function setQuantity(lines: CartLine[], lineId: string, quantity: number): CartLine[] {
  if (quantity <= 0) return lines.filter((l) => l.id !== lineId);
  return lines.map((l) => (l.id === lineId ? { ...l, quantity } : l));
}

export function lineTotal(line: CartLine, getProduct: ProductLookup): number {
  const product = getProduct(line.productId);
  return product ? unitPrice(product, line.selection) * line.quantity : 0;
}

export function cartSubtotal(lines: CartLine[], getProduct: ProductLookup): number {
  return lines.reduce((sum, l) => sum + lineTotal(l, getProduct), 0);
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity, 0);
}
