import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';

import { ASSIGN_TEXT, DRIVER_PHOTOS_BUCKET, assignFromRpc, driverFromRow, type Driver, type DriverForm, type DriverRow } from '@/core/drivers';
import { base64ToBytes } from '@/core/owner-admin';
import { parseTeam, roleLabel } from '@/core/team';

import { supabase } from './supabase';

export type DriverResult = { ok: true } | { ok: false; error: string };

const fail = (error: unknown, fallback = 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'): DriverResult => {
  const e = error as { code?: string; message?: string } | null;
  if (e?.code === '42501' || /row-level security|permission denied/i.test(e?.message ?? '')) {
    return { ok: false, error: 'Solo la cuenta de dueño puede hacer este cambio.' };
  }
  return { ok: false, error: fallback };
};

/** Repartidores de una sucursal (el equipo ve los de la suya; el dueño, todos). */
export async function loadDrivers(branchId?: string): Promise<Driver[] | null> {
  try {
    let q = supabase.from('drivers').select('*').order('name');
    if (branchId) q = q.eq('branch_id', branchId);
    const { data, error } = await q;
    if (error || !data) return null;
    return (data as DriverRow[]).map(driverFromRow);
  } catch {
    return null;
  }
}

/** Lista de repartidores de una sucursal, con un `reload` para después de asignar o editar. */
export function useDrivers(branchId?: string, activeOnly = false) {
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const list = await loadDrivers(branchId);
    setFailed(!list);
    if (list) setDrivers(activeOnly ? list.filter((d) => d.active) : list);
  }, [branchId, activeOnly]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { drivers, failed, reload };
}

export async function saveDriver(branchId: string, form: DriverForm, id?: string): Promise<DriverResult> {
  const row = {
    name: form.name.trim(),
    gender: form.gender,
    phone: form.phone.replace(/\D/g, ''),
    vehicle: form.vehicle,
    plate: form.plate.trim() || null,
    email: form.email.trim().toLowerCase() || null,
  };
  try {
    const { error } = id
      ? await supabase.from('drivers').update(row).eq('id', id)
      : await supabase.from('drivers').insert({ ...row, branch_id: branchId });
    return error ? fail(error) : { ok: true };
  } catch {
    return fail(null);
  }
}

/**
 * Con su correo, el repartidor queda dado de alta también en el equipo (antes había que hacerlo dos veces).
 * Si esa persona ya está en el equipo, no se le cambia el rol. Regresa un aviso para el dueño, o null si no hay nada que decir.
 */
export async function giveDriverAccess(email: string, branchId: string): Promise<string | null> {
  const mail = email.trim().toLowerCase();
  if (!mail) return 'Guardado. Sin correo no podrá entrar al modo equipo; agrégalo cuando lo tengas.';
  const bad = 'Se guardó, pero no pudimos darle acceso al modo equipo. Dáselo en Dueño → Equipo con el rol Repartidor.';
  try {
    const list = await supabase.rpc('owner_list_staff');
    const team = list.error ? null : parseTeam(list.data);
    if (!team) return bad;
    const member = team.members.find((m) => m.email.toLowerCase() === mail);
    if (member && member.role !== 'driver') return `Guardado. Ese correo ya está en el equipo como ${roleLabel(member.role)}, así que no le cambiamos el rol.`;
    if (member && member.active && member.branchId === branchId) return null;
    const { data, error } = await supabase.rpc('owner_add_staff', { p_email: mail, p_role: 'driver', p_branch: branchId });
    if (error) return bad;
    if (data === 'ok') return 'Listo: ya puede abrir Modo equipo en su teléfono y ver las entregas.';
    if (data === 'invited') return 'Listo. En cuanto cree su cuenta en la app con ese correo, verá las entregas.';
    return bad;
  } catch {
    return bad;
  }
}

export async function setDriverActive(id: string, active: boolean): Promise<DriverResult> {
  try {
    const { error } = await supabase.from('drivers').update({ active }).eq('id', id);
    return error ? fail(error) : { ok: true };
  } catch {
    return fail(null);
  }
}

/** El dueño elige la foto desde su teléfono; se reduce y se sube. */
export async function pickAndUploadDriverPhoto(driver: Driver): Promise<DriverResult & { cancelled?: boolean }> {
  let picked: ImagePicker.ImagePickerResult;
  try {
    picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  } catch {
    return { ok: false, error: 'No pudimos abrir tus fotos. Revisa el permiso de fotos en los ajustes.' };
  }
  if (picked.canceled || !picked.assets[0]) return { ok: true, cancelled: true };
  try {
    const resized = await ImageManipulator.manipulate(picked.assets[0].uri).resize({ width: 600 }).renderAsync();
    const small = await resized.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
    if (!small.base64) return { ok: false, error: 'No pudimos preparar la foto. Prueba con otra.' };
    const path = `${driver.id}-${Date.now().toString(36)}.jpg`;
    const up = await supabase.storage.from(DRIVER_PHOTOS_BUCKET).upload(path, base64ToBytes(small.base64), { contentType: 'image/jpeg' });
    if (up.error) return fail(up.error, 'No se pudo subir la foto. Inténtalo de nuevo.');
    const { error } = await supabase.from('drivers').update({ photo_path: path }).eq('id', driver.id);
    if (error) {
      await supabase.storage.from(DRIVER_PHOTOS_BUCKET).remove([path]);
      return fail(error);
    }
    if (driver.photoPath) await supabase.storage.from(DRIVER_PHOTOS_BUCKET).remove([driver.photoPath]);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No pudimos preparar la foto. Prueba con otra.' };
  }
}

/** Asigna (o quita, con null) el repartidor de un pedido. Devuelve un texto de error o null si salió bien. */
export async function assignDriver(orderId: string, driverId: string | null): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc('assign_driver', { p_order: orderId, p_driver: driverId });
    if (error) return ASSIGN_TEXT.denied;
    const r = assignFromRpc(data);
    return r === 'ok' ? null : ASSIGN_TEXT[r];
  } catch {
    return 'No se pudo asignar. Revisa tu conexión e inténtalo de nuevo.';
  }
}
