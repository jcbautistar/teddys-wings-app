import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { base64ToBytes } from '@/core/owner-admin';
import { MENU_IMAGES_BUCKET, isEmptyPatch, type CategoryRow, type OverridePatch, type OverrideRow, type ProductRow } from '@/core/menu-db';
import type { OptionGroup } from '@/core/types';

import { supabase } from './supabase';

/**
 * Lo que solo el dueño puede hacer con el menú: agregar, cambiar, ocultar y borrar productos y categorías, y subir fotos.
 * La seguridad NO está aquí: la base de datos solo deja escribir a la cuenta de dueño (RLS).
 */
export type MenuResult = { ok: true } | { ok: false; error: string };

const fail = (error: unknown, fallback = 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'): MenuResult => {
  const e = error as { code?: string; message?: string } | null;
  if (e?.code === '23505') return { ok: false, error: 'Ya existe uno con ese nombre.' };
  if (e?.code === '23503') return { ok: false, error: 'Esa categoría todavía tiene productos. Bórralos o muévelos primero.' };
  if (e?.code === '42501' || /row-level security|permission denied/i.test(e?.message ?? '')) {
    return { ok: false, error: 'Solo la cuenta de dueño puede hacer este cambio.' };
  }
  return { ok: false, error: fallback };
};

export type AdminCategory = CategoryRow;
export type AdminProduct = ProductRow;

export async function loadMenuAdmin(): Promise<{ ok: true; categories: AdminCategory[]; products: AdminProduct[] } | { ok: false; error: string }> {
  const [cats, prods] = await Promise.all([
    supabase.from('menu_categories').select('id, name, subtitle, sort, active').order('sort'),
    supabase.from('menu_products').select('id, category_id, name, description, base_price, option_groups, image_path, active, sort').order('sort'),
  ]);
  if (cats.error || prods.error || !cats.data || !prods.data) return { ok: false, error: 'No pudimos cargar el menú. Revisa tu internet.' };
  return { ok: true, categories: cats.data as AdminCategory[], products: prods.data as AdminProduct[] };
}

export type ProductFields = { name: string; description: string; price: number; categoryId: string };

export async function createProduct(id: string, f: ProductFields, optionGroups: OptionGroup[], sort: number): Promise<MenuResult> {
  const { error } = await supabase.from('menu_products').insert({
    id,
    category_id: f.categoryId,
    name: f.name.trim(),
    description: f.description.trim() || null,
    base_price: f.price,
    option_groups: optionGroups,
    sort,
  });
  return error ? fail(error) : { ok: true };
}

export async function updateProduct(id: string, f: ProductFields): Promise<MenuResult> {
  const { error } = await supabase
    .from('menu_products')
    .update({ name: f.name.trim(), description: f.description.trim() || null, base_price: f.price, category_id: f.categoryId })
    .eq('id', id);
  return error ? fail(error) : { ok: true };
}

export async function setProductActive(id: string, active: boolean): Promise<MenuResult> {
  const { error } = await supabase.from('menu_products').update({ active }).eq('id', id);
  return error ? fail(error) : { ok: true };
}

/** Cambia el orden de dos productos (se intercambian sus posiciones). */
export async function swapProductOrder(a: { id: string; sort: number }, b: { id: string; sort: number }): Promise<MenuResult> {
  const first = await supabase.from('menu_products').update({ sort: b.sort }).eq('id', a.id);
  if (first.error) return fail(first.error);
  const second = await supabase.from('menu_products').update({ sort: a.sort }).eq('id', b.id);
  return second.error ? fail(second.error) : { ok: true };
}

export async function deleteProduct(id: string, imagePath: string | null): Promise<MenuResult> {
  const { error } = await supabase.from('menu_products').delete().eq('id', id);
  if (error) return fail(error);
  if (imagePath) await supabase.storage.from(MENU_IMAGES_BUCKET).remove([imagePath]);
  return { ok: true };
}

/** Abre la galería, achica la foto (800 px, JPEG) y la sube. Cada foto tiene nombre propio, así nunca se ve una vieja en caché. */
export async function pickAndUploadProductImage(productId: string, oldPath: string | null): Promise<MenuResult & { cancelled?: boolean }> {
  let picked: ImagePicker.ImagePickerResult;
  try {
    picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  } catch {
    return { ok: false, error: 'No pudimos abrir tus fotos. Revisa el permiso de fotos en los ajustes.' };
  }
  if (picked.canceled || !picked.assets[0]) return { ok: true, cancelled: true };
  try {
    const resized = await ImageManipulator.manipulate(picked.assets[0].uri).resize({ width: 800 }).renderAsync();
    const small = await resized.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
    if (!small.base64) return { ok: false, error: 'No pudimos preparar la foto. Prueba con otra.' };
    const path = `${productId}-${Date.now().toString(36)}.jpg`;
    const up = await supabase.storage.from(MENU_IMAGES_BUCKET).upload(path, base64ToBytes(small.base64), { contentType: 'image/jpeg' });
    if (up.error) return fail(up.error, 'No se pudo subir la foto. Inténtalo de nuevo.');
    const { error } = await supabase.from('menu_products').update({ image_path: path }).eq('id', productId);
    if (error) {
      await supabase.storage.from(MENU_IMAGES_BUCKET).remove([path]);
      return fail(error);
    }
    if (oldPath) await supabase.storage.from(MENU_IMAGES_BUCKET).remove([oldPath]);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No pudimos preparar la foto. Prueba con otra.' };
  }
}

export async function removeProductImage(productId: string, path: string): Promise<MenuResult> {
  const { error } = await supabase.from('menu_products').update({ image_path: null }).eq('id', productId);
  if (error) return fail(error);
  await supabase.storage.from(MENU_IMAGES_BUCKET).remove([path]);
  return { ok: true };
}

// ───────── Categorías

export async function createCategory(id: string, name: string, sort: number): Promise<MenuResult> {
  const { error } = await supabase.from('menu_categories').insert({ id, name: name.trim(), sort });
  return error ? fail(error) : { ok: true };
}

export async function renameCategory(id: string, name: string): Promise<MenuResult> {
  const { error } = await supabase.from('menu_categories').update({ name: name.trim() }).eq('id', id);
  return error ? fail(error) : { ok: true };
}

export async function setCategoryActive(id: string, active: boolean): Promise<MenuResult> {
  const { error } = await supabase.from('menu_categories').update({ active }).eq('id', id);
  return error ? fail(error) : { ok: true };
}

export async function deleteCategory(id: string): Promise<MenuResult> {
  const { error } = await supabase.from('menu_categories').delete().eq('id', id);
  return error ? fail(error) : { ok: true };
}

// ───────── Menú por sucursal (diferencias sobre el menú base)

export async function loadOverrides(branchId: string): Promise<{ ok: true; rows: OverrideRow[] } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from('menu_branch_overrides')
    .select('branch_id, product_id, active, base_price, option_groups, name, description')
    .eq('branch_id', branchId);
  if (error || !data) return { ok: false, error: 'No pudimos cargar el menú de la sucursal. Revisa tu internet.' };
  return { ok: true, rows: data as OverrideRow[] };
}

/** Guarda las diferencias de un producto en una sucursal. Si ya no hay ninguna diferencia, borra la fila (queda igual que el base). */
export async function saveOverride(branchId: string, productId: string, patch: OverridePatch): Promise<MenuResult> {
  if (isEmptyPatch(patch)) {
    const { error } = await supabase.from('menu_branch_overrides').delete().eq('branch_id', branchId).eq('product_id', productId);
    return error ? fail(error) : { ok: true };
  }
  const { error } = await supabase
    .from('menu_branch_overrides')
    .upsert({ branch_id: branchId, product_id: productId, ...patch }, { onConflict: 'branch_id,product_id' });
  return error ? fail(error) : { ok: true };
}

export async function clearOverride(branchId: string, productId: string): Promise<MenuResult> {
  const { error } = await supabase.from('menu_branch_overrides').delete().eq('branch_id', branchId).eq('product_id', productId);
  return error ? fail(error) : { ok: true };
}
