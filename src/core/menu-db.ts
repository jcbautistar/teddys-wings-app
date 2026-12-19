import { slug } from './menu-data';
import type { Category, OptionGroup, Product } from './types';

export const MENU_IMAGES_BUCKET = 'menu-images';

export type CategoryRow = { id: string; name: string; subtitle: string | null; sort: number; active: boolean };
export type ProductRow = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  base_price: number;
  option_groups: unknown;
  image_path: string | null;
  active: boolean;
  sort: number;
};

/** Diferencias de una sucursal sobre el menú base. Los campos en null significan "igual que el base". */
export type OverrideRow = {
  branch_id: string;
  product_id: string;
  active: boolean | null;
  base_price: number | null;
  option_groups: unknown | null;
  name: string | null;
  description: string | null;
};

/** Aplica las diferencias de una sucursal al menú base. Sin sucursal o sin diferencias queda igual que el base. */
export function applyOverrides(products: ProductRow[], overrides: OverrideRow[] | undefined, branchId: string | undefined): ProductRow[] {
  if (!branchId || !overrides || overrides.length === 0) return products;
  const byProduct = new Map(overrides.filter((o) => o.branch_id === branchId).map((o) => [o.product_id, o]));
  if (byProduct.size === 0) return products;
  return products.map((p) => {
    const o = byProduct.get(p.id);
    if (!o) return p;
    return {
      ...p,
      active: o.active ?? p.active,
      base_price: o.base_price ?? p.base_price,
      option_groups: o.option_groups ?? p.option_groups,
      name: o.name ?? p.name,
      description: o.description ?? p.description,
    };
  });
}

/** Enlace público de una foto del menú. */
export const menuImageUrl = (supabaseUrl: string, path: string) =>
  `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${MENU_IMAGES_BUCKET}/${encodeURIComponent(path)}`;

export const categoryFromRow = (r: CategoryRow): Category => ({ id: r.id, name: r.name, ...(r.subtitle ? { subtitle: r.subtitle } : {}) });

/** Las opciones vienen del servidor como JSON: si algo viene raro, el producto se muestra sin opciones y no se rompe la app. */
function groupsFrom(raw: unknown): OptionGroup[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (g): g is OptionGroup =>
      typeof g === 'object' && g !== null && typeof (g as OptionGroup).id === 'string' && Array.isArray((g as OptionGroup).choices),
  );
}

export function productFromRow(r: ProductRow, supabaseUrl: string): Product {
  return {
    id: r.id,
    categoryId: r.category_id,
    name: r.name,
    ...(r.description ? { description: r.description } : {}),
    basePrice: r.base_price,
    optionGroups: groupsFrom(r.option_groups),
    ...(r.image_path ? { imageUrl: menuImageUrl(supabaseUrl, r.image_path) } : {}),
  };
}

/** Solo productos activos, y solo de categorías activas, en el orden que puso el dueño. */
export function activeMenu(
  categories: CategoryRow[],
  products: ProductRow[],
  supabaseUrl: string,
  overrides?: OverrideRow[],
  branchId?: string,
): { categories: Category[]; products: Product[] } {
  const activeCats = categories.filter((c) => c.active);
  const ids = new Set(activeCats.map((c) => c.id));
  const prods = applyOverrides(products, overrides, branchId)
    .filter((p) => p.active && ids.has(p.category_id))
    .sort((a, b) => a.sort - b.sort);
  // Una categoría sin productos en esta sucursal no se muestra.
  const used = new Set(prods.map((p) => p.category_id));
  const cats = activeCats.filter((c) => used.has(c.id)).sort((a, b) => a.sort - b.sort);
  return { categories: cats.map(categoryFromRow), products: prods.map((p) => productFromRow(p, supabaseUrl)) };
}

// ───────── Diferencias por sucursal (pantalla del dueño)

export type PricedChoice = { key: string; group: string; label: string; price: number };

/** Opciones que cuestan algo (tamaños, combo, doble carne, aderezo extra…): son las que el dueño puede cambiar por sucursal. */
export function pricedChoices(groupsRaw: unknown): PricedChoice[] {
  return groupsFrom(groupsRaw).flatMap((g) =>
    g.choices.filter((c) => c.price > 0).map((c) => ({ key: `${g.id}/${c.id}`, group: g.name, label: c.name, price: c.price })),
  );
}

export type OverrideInput = { active: boolean; price: number; name: string; description: string; choicePrices: Record<string, number> };
export type OverridePatch = Pick<OverrideRow, 'active' | 'base_price' | 'option_groups' | 'name' | 'description'>;

/** Lo que se guarda como "diferencia" de la sucursal: solo lo que cambia respecto al menú base. Todo igual → todo null. */
export function buildOverridePatch(base: ProductRow, input: OverrideInput): OverridePatch {
  const baseGroups = groupsFrom(base.option_groups);
  let changed = false;
  const groups = baseGroups.map((g) => ({
    ...g,
    choices: g.choices.map((c) => {
      const next = input.choicePrices[`${g.id}/${c.id}`];
      if (typeof next === 'number' && next !== c.price) {
        changed = true;
        return { ...c, price: next };
      }
      return c;
    }),
  }));
  const name = input.name.trim();
  const description = input.description.trim();
  return {
    active: input.active === base.active ? null : input.active,
    base_price: input.price === base.base_price ? null : input.price,
    option_groups: changed ? groups : null,
    name: name && name !== base.name ? name : null,
    description: description && description !== (base.description ?? '') ? description : null,
  };
}

export const isEmptyPatch = (p: OverridePatch) =>
  p.active === null && p.base_price === null && p.option_groups === null && p.name === null && p.description === null;

/** Revisa los precios que escribió el dueño. Devuelve el mensaje de error o null si todo está bien. */
export function validateOverrideInput(price: string, choicePrices: Record<string, string>, opts: { allowZero: boolean }): string | null {
  const ok = (v: string, min: number) => {
    const n = Number(v.replace(/\D/g, ''));
    return v.trim() !== '' && Number.isInteger(n) && n >= min && n <= 10000;
  };
  if (!ok(price, opts.allowZero ? 0 : 1)) return 'Escribe el precio en pesos (solo números, hasta 10,000).';
  for (const v of Object.values(choicePrices)) if (!ok(v, 1)) return 'Revisa los precios de las opciones: solo números, mayores a 0.';
  return null;
}

// ───────── Formulario del dueño

export type ProductForm = { name: string; description: string; price: string; categoryId: string };
export type ProductErrors = Partial<Record<keyof ProductForm, string>>;

/** `allowZero`: productos cuyo precio sale de sus opciones (por ejemplo, el tamaño de las alitas). */
export function validateProductForm(f: ProductForm, opts: { allowZero?: boolean } = {}): ProductErrors {
  const e: ProductErrors = {};
  const name = f.name.trim();
  if (name.length < 2) e.name = 'Escribe el nombre del producto.';
  else if (name.length > 60) e.name = 'El nombre es muy largo (máximo 60 letras).';
  const price = Number(f.price.replace(/\D/g, ''));
  if (!f.price.trim() || !Number.isInteger(price) || price < (opts.allowZero ? 0 : 1)) e.price = 'Escribe el precio en pesos (solo números).';
  else if (price > 10000) e.price = 'Ese precio es demasiado alto. Revísalo.';
  if (f.description.trim().length > 300) e.description = 'La descripción es muy larga (máximo 300 letras).';
  if (!f.categoryId) e.categoryId = 'Elige una categoría.';
  return e;
}

export const productToForm = (p: { name: string; description?: string | null; basePrice: number; categoryId: string }): ProductForm => ({
  name: p.name,
  description: p.description ?? '',
  price: String(p.basePrice),
  categoryId: p.categoryId,
});

/** Id nuevo a partir del nombre ("Alitas BBQ" → "alitas-bbq"); si ya existe agrega un número. */
export function newProductId(name: string, taken: string[]): string {
  const base = slug(name).slice(0, 50) || 'producto';
  let id = base.length >= 2 ? base : `${base}-1`;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

export const newCategoryId = (name: string, taken: string[]) => newProductId(name, taken);

export function validateCategoryName(name: string): string | null {
  const n = name.trim();
  if (n.length < 2) return 'Escribe el nombre de la categoría.';
  if (n.length > 40) return 'El nombre es muy largo (máximo 40 letras).';
  return null;
}
