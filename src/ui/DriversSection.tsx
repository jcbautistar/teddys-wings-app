import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getBranch } from '@/core/config';
import {
  EMPTY_DRIVER_FORM,
  VEHICLES,
  VEHICLE_LABEL,
  driverToForm,
  driverNoun,
  validateDriverForm,
  type Driver,
  type DriverErrors,
  type DriverForm,
} from '@/core/drivers';
import { giveDriverAccess, pickAndUploadDriverPhoto, saveDriver, setDriverActive, useDrivers } from '@/state/drivers';
import { useWorkBranch } from '@/state/work-branch';
import { Button, Card, Chip, Notice, TextField } from '@/ui/components';
import { DriverAvatar } from '@/ui/DriverAvatar';
import { colors, font, space } from '@/ui/theme';

/** Dueño → Repartidores: catálogo de los repartidores propios de la sucursal que estás viendo. */
export function DriversSection() {
  const { branchId } = useWorkBranch();
  const { drivers, failed, reload } = useDrivers(branchId);
  const [editing, setEditing] = useState<{ id?: string; form: DriverForm } | null>(null);
  const [errors, setErrors] = useState<DriverErrors>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!editing || busy) return;
    const e = validateDriverForm(editing.form);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const r = await saveDriver(branchId, editing.form, editing.id);
    if (!r.ok) {
      setBusy(false);
      return setMsg(r.error);
    }
    setMsg(await giveDriverAccess(editing.form.email, branchId));
    setBusy(false);
    setEditing(null);
    void reload();
  };

  const upload = async (d: Driver) => {
    if (busy) return;
    setBusy(true);
    const r = await pickAndUploadDriverPhoto(d);
    setBusy(false);
    if (!r.ok) setMsg(r.error);
    else if (!r.cancelled) {
      setMsg(null);
      void reload();
    }
  };

  const toggle = async (d: Driver) => {
    const r = await setDriverActive(d.id, !d.active);
    if (!r.ok) setMsg(r.error);
    else void reload();
  };

  const set = (patch: Partial<DriverForm>) => editing && setEditing({ ...editing, form: { ...editing.form, ...patch } });

  return (
    <View>
      <Text style={styles.help}>
        Repartidores de <Text style={styles.bold}>{getBranch(branchId).name}</Text>. Cada sucursal tiene los suyos. Al guardar con su correo, esa persona ya puede entrar a
        Modo equipo: ve las entregas a domicilio, las toma y las entrega desde su teléfono.
      </Text>
      {msg ? <Notice>{msg}</Notice> : null}

      {editing ? (
        <Card>
          <Text style={styles.cardTitle}>{editing.id ? 'Editar repartidor' : 'Nuevo repartidor'}</Text>
          <TextField label="Nombre" value={editing.form.name} onChangeText={(v) => set({ name: v })} error={errors.name} />
          <Text style={styles.label}>¿Repartidor o repartidora?</Text>
          <View style={styles.row}>
            <Chip label="Repartidor" selected={editing.form.gender === 'male'} onPress={() => set({ gender: 'male' })} />
            <Chip label="Repartidora" selected={editing.form.gender === 'female'} onPress={() => set({ gender: 'female' })} />
          </View>
          <TextField
            label="Celular (10 dígitos)"
            value={editing.form.phone}
            onChangeText={(v) => set({ phone: v.replace(/\D/g, '').slice(0, 10) })}
            keyboardType="number-pad"
            error={errors.phone}
          />
          <Text style={styles.label}>Vehículo</Text>
          <View style={styles.row}>
            {VEHICLES.map((v) => (
              <Chip key={v} label={VEHICLE_LABEL[v]} selected={editing.form.vehicle === v} onPress={() => set({ vehicle: v })} />
            ))}
          </View>
          <TextField label="Placas (opcional)" value={editing.form.plate} onChangeText={(v) => set({ plate: v.toUpperCase() })} error={errors.plate} />
          <TextField
            label="Correo con el que entra al modo equipo (opcional)"
            value={editing.form.email}
            onChangeText={(v) => set({ email: v })}
            keyboardType="email-address"
            autoCapitalize="none"
            error={errors.email}
          />
          <Text style={styles.small}>Es el correo de su cuenta en la app. Con él entra a Modo equipo y ve solo las entregas a domicilio.</Text>
          <View style={{ height: space.md }} />
          <Button label={busy ? 'Guardando…' : 'Guardar'} onPress={save} disabled={busy} />
          <View style={{ height: space.sm }} />
          <Button label="Cancelar" variant="ghost" onPress={() => { setEditing(null); setErrors({}); }} disabled={busy} />
        </Card>
      ) : (
        <Button label="Agregar repartidor" onPress={() => { setEditing({ form: EMPTY_DRIVER_FORM }); setErrors({}); }} />
      )}

      <View style={{ height: space.md }} />
      {drivers === null && !failed ? <Text style={styles.small}>Cargando…</Text> : null}
      {failed ? (
        <View>
          <Text style={styles.small}>No pudimos cargar la lista de repartidores. Revisa tu internet.</Text>
          <Button label="Intentar de nuevo" variant="ghost" onPress={() => void reload()} />
        </View>
      ) : null}
      {drivers?.length === 0 ? <Text style={styles.small}>Todavía no hay repartidores en esta sucursal.</Text> : null}
      {drivers?.map((d) => (
        <Card key={d.id}>
          <View style={styles.head}>
            <DriverAvatar photoPath={d.photoPath} size={56} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>
                {d.name}
                {d.active ? '' : ' · inactivo'}
              </Text>
              <Text style={styles.small}>
                {driverNoun(d.gender)} · {VEHICLE_LABEL[d.vehicle]}
                {d.plate ? ` · ${d.plate}` : ''} · {d.phone}
              </Text>
              <Text style={styles.small}>
                {d.rating ? `★ ${d.rating.toFixed(1)} (${d.ratingCount})` : 'Sin calificaciones todavía'} · {d.deliveries} entregas
              </Text>
              {d.email ? <Text style={styles.small}>{d.email}</Text> : null}
            </View>
          </View>
          <View style={[styles.row, { marginTop: space.md }]}>
            <Chip label={d.photoPath ? 'Cambiar foto' : 'Subir foto'} onPress={() => void upload(d)} />
            <Chip label="Editar" onPress={() => { setEditing({ id: d.id, form: driverToForm(d) }); setErrors({}); }} />
            <Chip label={d.active ? 'Desactivar' : 'Activar'} onPress={() => void toggle(d)} />
          </View>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: font.small, color: colors.textSoft, marginBottom: space.md, lineHeight: 20 },
  bold: { fontWeight: '800', color: colors.brown },
  cardTitle: { fontSize: font.body, fontWeight: '800', color: colors.brown, marginBottom: space.xs },
  label: { fontSize: font.small, fontWeight: '700', color: colors.brown, marginTop: space.md, marginBottom: space.xs },
  small: { fontSize: font.small, color: colors.textSoft, marginTop: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  head: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
});
