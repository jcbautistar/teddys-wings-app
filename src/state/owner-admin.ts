import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { cancelCodeFromRpc, type CancelCode } from '@/core/cancel';
import { parseCoupon, type Coupon } from '@/core/coupons';
import { base64ToBytes, couponFromRow, type CouponFields, type CouponRow } from '@/core/owner-admin';
import { REWARD_IMAGES_BUCKET, rewardFromRow, type RewardRow } from '@/core/rewards';
import { SUPABASE } from '@/core/config';
import type { Reward } from '@/core/types';

import { supabase } from './supabase';

/**
 * Lo que solo el dueño puede hacer desde la app: recompensas, puntos por compra y cupones.
 * La seguridad NO está aquí: la base de datos solo deja escribir en estas tablas a la cuenta de dueño (RLS).
 */

export type OwnerReward = Reward & { active: boolean; sort: number; imagePath: string | null };
export type OwnerResult = { ok: true } | { ok: false; error: string };

const fail = (error: unknown, fallback = 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'): OwnerResult => {
  const e = error as { code?: string; message?: string } | null;
  if (e?.code === '23505') return { ok: false, error: 'Ya existe uno con ese código o nombre.' };
  if (e?.code === '42501' || /row-level security|permission denied/i.test(e?.message ?? '')) {
    return { ok: false, error: 'Solo la cuenta de dueño puede hacer este cambio.' };
  }
  return { ok: false, error: fallback };
};

const REWARD_COLS = 'id, name, points, value, choice_label, choices, image_path, active, sort';

export async function listRewards(): Promise<{ ok: true; rewards: OwnerReward[] } | { ok: false; error: string }> {
  const { data, error } = await supabase.from('rewards').select(REWARD_COLS).order('sort').order('points');
  if (error || !data) return { ok: false, error: 'No pudimos cargar las recompensas.' };
  return {
    ok: true,
    rewards: data.map((r) => {
      const row = r as RewardRow & { active: boolean; sort: number };
      return { ...rewardFromRow(row, SUPABASE.url), active: row.active, sort: row.sort, imagePath: row.image_path };
    }),
  };
}

type RewardFields = { name: string; points: number; value: number; choiceLabel: string | null; choices: string[] | null };

export async function createReward(id: string, f: RewardFields, sort: number): Promise<OwnerResult> {
  const { error } = await supabase
    .from('rewards')
    .insert({ id, name: f.name, points: f.points, value: f.value, choice_label: f.choiceLabel, choices: f.choices, sort });
  return error ? fail(error) : { ok: true };
}

export async function updateReward(id: string, f: RewardFields): Promise<OwnerResult> {
  const { error } = await supabase
    .from('rewards')
    .update({ name: f.name, points: f.points, value: f.value, choice_label: f.choiceLabel, choices: f.choices })
    .eq('id', id);
  return error ? fail(error) : { ok: true };
}

export async function setRewardActive(id: string, active: boolean): Promise<OwnerResult> {
  const { error } = await supabase.from('rewards').update({ active }).eq('id', id);
  return error ? fail(error) : { ok: true };
}

export async function deleteReward(id: string, imagePath: string | null): Promise<OwnerResult> {
  const { error } = await supabase.from('rewards').delete().eq('id', id);
  if (error) return fail(error);
  if (imagePath) await supabase.storage.from(REWARD_IMAGES_BUCKET).remove([imagePath]);
  return { ok: true };
}

/** Abre la galería, achica la foto (800 px, JPEG) y la sube. Cada foto tiene nombre propio, así nunca se ve una vieja en caché. */
export async function pickAndUploadRewardImage(rewardId: string, oldPath: string | null): Promise<OwnerResult & { cancelled?: boolean }> {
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
    const path = `${rewardId}-${Date.now().toString(36)}.jpg`;
    const up = await supabase.storage.from(REWARD_IMAGES_BUCKET).upload(path, base64ToBytes(small.base64), { contentType: 'image/jpeg' });
    if (up.error) return fail(up.error, 'No se pudo subir la foto. Inténtalo de nuevo.');
    const { error } = await supabase.from('rewards').update({ image_path: path }).eq('id', rewardId);
    if (error) {
      await supabase.storage.from(REWARD_IMAGES_BUCKET).remove([path]);
      return fail(error);
    }
    if (oldPath) await supabase.storage.from(REWARD_IMAGES_BUCKET).remove([oldPath]);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No pudimos preparar la foto. Prueba con otra.' };
  }
}

export async function removeRewardImage(rewardId: string, path: string): Promise<OwnerResult> {
  const { error } = await supabase.from('rewards').update({ image_path: null }).eq('id', rewardId);
  if (error) return fail(error);
  await supabase.storage.from(REWARD_IMAGES_BUCKET).remove([path]);
  return { ok: true };
}

export async function setPointsPer10(value: number): Promise<OwnerResult> {
  const { data, error } = await supabase.rpc('owner_set_points_per_10', { p_value: value });
  if (error) return fail(error);
  if (data === 'denied') return { ok: false, error: 'Solo la cuenta de dueño puede hacer este cambio.' };
  return data === 'ok' ? { ok: true } : { ok: false, error: 'Ese valor no es válido.' };
}

export type OwnerCoupon = Coupon & { usedTotal: number };

export async function listCoupons(): Promise<{ ok: true; coupons: OwnerCoupon[] } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from('coupons')
    .select('code, description, type, value, min_subtotal, expires_at, max_uses, max_uses_per_user, active')
    .order('created_at', { ascending: false });
  if (error || !data) return { ok: false, error: 'No pudimos cargar los cupones.' };
  const coupons = await Promise.all(
    data.map(async (row) => {
      const base = couponFromRow(row as CouponRow);
      // El servidor cuenta los usos (pedidos no cancelados ni sin pagar con ese código).
      const { data: info } = await supabase.rpc('check_coupon', { p_code: base.code });
      return { ...base, usedTotal: parseCoupon(info)?.usedTotal ?? 0 };
    }),
  );
  return { ok: true, coupons };
}

export async function createCoupon(f: CouponFields): Promise<OwnerResult> {
  const { error } = await supabase.from('coupons').insert({ ...f, active: true });
  return error ? fail(error) : { ok: true };
}

export async function updateCoupon(code: string, f: Omit<CouponFields, 'code'>): Promise<OwnerResult> {
  const { error } = await supabase.from('coupons').update(f).eq('code', code);
  return error ? fail(error) : { ok: true };
}

export async function setCouponActive(code: string, active: boolean): Promise<OwnerResult> {
  const { error } = await supabase.from('coupons').update({ active }).eq('code', code);
  return error ? fail(error) : { ok: true };
}

export async function deleteCoupon(code: string): Promise<OwnerResult> {
  const { error } = await supabase.from('coupons').delete().eq('code', code);
  return error ? fail(error) : { ok: true };
}

/** El dueño genera el código con el que su equipo puede cancelar UN pedido (6 dígitos, una sola vez, vence en 15 minutos). */
export async function createCancelCode(orderId: string): Promise<({ ok: true } & CancelCode) | { ok: false; error: string }> {
  const { data, error } = await supabase.rpc('owner_create_cancel_code', { p_order: orderId });
  if (error) return { ok: false, error: 'No pudimos generar el código. Revisa tu conexión e inténtalo de nuevo.' };
  return cancelCodeFromRpc(data);
}
