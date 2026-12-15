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
export function activeMenu(categories: CategoryRow[], products: ProductRow[], supabaseUrl: string): { categories: Category[]; products: Product[] } {
  const cats = categories.filter((c) => c.active).sort((a, b) => a.sort - b.sort);
  const ids = new Set(cats.map((c) => c.id));
  const prods = products.filter((p) => p.active && ids.has(p.category_id)).sort((a, b) => a.sort - b.sort);
  return { categories: cats.map(categoryFromRow), products: prods.map((p) => productFromRow(p, supabaseUrl)) };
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
