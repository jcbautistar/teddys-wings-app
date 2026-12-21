import { CATEGORIES, PRODUCTS, PRODUCTS_BY_ID, productsByCategory } from './menu-data';
import type { OptionGroup, Product, Selection } from './types';
import { normalizeSelection, visibleGroups } from './options';

/**
 * Productos y opciones agotados.
 *
 * Cada cosa que se puede agotar tiene una "llave" de texto:
 *  - un producto: su id (ej. "teddy-burger", "soda-sprite")
 *  - una opción: "grupo:opción" (ej. "salsas:diablo", "aderezo:ranch", "carne:doble", "combo:combo")
 * Las bebidas del combo y los refrescos extra usan la llave del producto de esa bebida, así que
 * marcar "Sprite" agotado la quita también del combo y de los cortes premium.
 */
export type SoldOut = ReadonlySet<string> | readonly string[];

const has = (soldOut: SoldOut, key: string) => (Array.isArray(soldOut) ? soldOut.includes(key) : (soldOut as ReadonlySet<string>).has(key));

export function choiceKey(group: Pick<OptionGroup, 'id'>, choiceId: string): string {
  return PRODUCTS_BY_ID[choiceId] ? choiceId : `${group.id}:${choiceId}`;
}

export const isProductSoldOut = (soldOut: SoldOut, productId: string) => has(soldOut, productId);

export const isChoiceSoldOut = (soldOut: SoldOut, group: Pick<OptionGroup, 'id'>, choiceId: string) =>
  has(soldOut, choiceKey(group, choiceId));

/** Nombres de lo que ya se agotó en esta selección (producto u opciones elegidas). Vacío = todo disponible. */
export function soldOutInSelection(product: Product, selection: Selection, soldOut: SoldOut): string[] {
  if (isProductSoldOut(soldOut, product.id)) return [product.name];
  const clean = normalizeSelection(product, selection);
  const names: string[] = [];
  for (const group of visibleGroups(product, clean)) {
    for (const id of clean[group.id] ?? []) {
      if (isChoiceSoldOut(soldOut, group, id)) {
        names.push(group.choices.find((c) => c.id === id)?.name ?? id);
      }
    }
  }
  return names;
}

export type StockItem = { key: string; name: string };
export type StockSection = { id: string; title: string; items: StockItem[] };

/** Grupos de opciones que el equipo puede marcar como agotados. */
const OPTION_SECTIONS: { id: string; title: string; groupId: string }[] = [
  { id: 'opt-tipo', title: 'Alitas o boneless', groupId: 'tipo' },
  { id: 'opt-salsas', title: 'Salsas de alitas y boneless', groupId: 'salsas' },
  { id: 'opt-aderezo', title: 'Aderezos extra', groupId: 'aderezo' },
  { id: 'opt-carne', title: 'Doble carne', groupId: 'carne' },
  { id: 'opt-combo', title: 'Combo (papas + bebida)', groupId: 'combo' },
];

/** Cómo cambia el menú de una sucursal (solo lo que importa para agotados): qué productos no se venden allá y cómo se llaman. */
export type BranchStockView = { hidden: ReadonlySet<string>; names: ReadonlyMap<string, string> };

/** Lista completa para la pantalla del equipo: productos por categoría y luego opciones. Con `view`, la del menú de esa sucursal. */
export function stockSections(view?: BranchStockView): StockSection[] {
  const sections: StockSection[] = CATEGORIES.map((c) => ({
    id: c.id,
    title: c.name,
    items: productsByCategory(c.id)
      .filter((p) => !view?.hidden.has(p.id))
      .map((p) => ({ key: p.id, name: (view?.names.get(p.id) ?? p.name).replace(/ /g, ' ') })),
  })).filter((s) => s.items.length > 0);
  for (const opt of OPTION_SECTIONS) {
    const seen = new Map<string, StockItem>();
    for (const p of PRODUCTS) {
      const group = p.optionGroups.find((g) => g.id === opt.groupId);
      if (!group) continue;
      for (const c of group.choices) {
        if (c.id === group.noneChoiceId) continue; // "Sin salsa" nunca se agota
        const key = choiceKey(group, c.id);
        if (!seen.has(key)) seen.set(key, { key, name: c.summary ?? c.name });
      }
    }
    if (seen.size > 0) sections.push({ id: opt.id, title: opt.title, items: [...seen.values()] });
  }
  return sections;
}

/** Quita o agrega una llave sin repetir. */
export function toggleKey(list: readonly string[], key: string): string[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}
