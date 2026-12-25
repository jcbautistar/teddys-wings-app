/** Inventario de alitas y boneless por piezas. Sin número = no se está contando. Lógica pura (el servidor lo vuelve a revisar). */
import type { CartLine, Product, Selection } from './types';

export type PieceKind = 'alitas' | 'boneless';
export type PieceStock = Partial<Record<PieceKind, number>>;
export const PIECE_KINDS: { id: PieceKind; label: string }[] = [
  { id: 'alitas', label: 'Alitas' },
  { id: 'boneless', label: 'Boneless' },
];
const TYPE_GROUP = 'tipo';

const isKind = (id: string | undefined): id is PieceKind => id === 'alitas' || id === 'boneless';

export function parsePieceStock(rows: { kind?: unknown; pieces?: unknown }[]): PieceStock {
  const out: PieceStock = {};
  for (const r of rows) if (typeof r.kind === 'string' && isKind(r.kind) && typeof r.pieces === 'number') out[r.kind] = r.pieces;
  return out;
}

const sizeGroup = (p: Product) => p.optionGroups.find((g) => g.choices.some((c) => c.pieces));
const tracksPieces = (p: Product) => p.optionGroups.some((g) => g.id === TYPE_GROUP && g.choices.some((c) => isKind(c.id)));

/** Qué tipo y cuántas piezas lleva UNA orden con esta selección. */
export function piecesOf(product: Product, selection: Selection): { kind: PieceKind; pieces: number } | null {
  if (!tracksPieces(product)) return null;
  const kind = selection[TYPE_GROUP]?.[0];
  const size = sizeGroup(product);
  const pieces = size?.choices.find((c) => c.id === selection[size.id]?.[0])?.pieces;
  return isKind(kind) && pieces ? { kind, pieces } : null;
}

/** Llaves que quedan agotadas porque ya no alcanza ni para la orden más chica. Si no queda de ningún tipo, el producto completo. */
export function soldOutByStock(stock: PieceStock, products: Product[]): string[] {
  const keys = new Set<string>();
  for (const p of products) {
    if (!tracksPieces(p)) continue;
    const sizes = (sizeGroup(p)?.choices ?? []).map((c) => c.pieces ?? 0).filter((n) => n > 0);
    if (sizes.length === 0) continue;
    const min = Math.min(...sizes);
    const kinds = p.optionGroups.find((g) => g.id === TYPE_GROUP)!.choices.map((c) => c.id).filter(isKind);
    const out = kinds.filter((k) => stock[k] !== undefined && stock[k]! < min);
    for (const k of out) keys.add(`${TYPE_GROUP}:${k}`);
    if (out.length === kinds.length) keys.add(p.id);
  }
  return [...keys];
}

/** Piezas que ya van en el carrito, por tipo. */
export function piecesInCart(lines: CartLine[], getProduct: (id: string) => Product | undefined): Record<PieceKind, number> {
  const total = { alitas: 0, boneless: 0 };
  for (const l of lines) {
    const p = getProduct(l.productId);
    const n = p && piecesOf(p, l.selection);
    if (n) total[n.kind] += n.pieces * l.quantity;
  }
  return total;
}

export const leftMessage = (kind: PieceKind, left: number) =>
  left <= 0 ? `Ya no quedan más ${kind}.` : `Solo quedan ${left} piezas de ${kind}.`;

/** Primer problema del carrito contra lo que hay, o null si todo alcanza. */
export function cartShortage(lines: CartLine[], getProduct: (id: string) => Product | undefined, stock: PieceStock): string | null {
  const need = piecesInCart(lines, getProduct);
  for (const { id } of PIECE_KINDS) {
    const have = stock[id];
    if (have !== undefined && need[id] > have) return `${leftMessage(id, have)} Tu pedido lleva ${need[id]}: baja la cantidad para continuar.`;
  }
  return null;
}
