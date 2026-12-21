import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { VEHICLE_LABEL, activeLoad, driverNoun } from '@/core/drivers';
import { isKitchenOrder, type Order } from '@/core/orders';
import { assignDriver, useDrivers } from '@/state/drivers';
import { useOrders } from '@/state/orders';
import { Chip } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

/**
 * "Asignar repartidor" en los pedidos a domicilio: muestra los repartidores activos de esa sucursal
 * y cuántos pedidos lleva cada uno. Se puede cambiar mientras el pedido siga en curso.
 */
export function DriverPicker({ order }: { order: Order }) {
  const { staffOrders } = useOrders();
  const { drivers } = useDrivers(order.branchId, true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);

  if (order.mode !== 'delivery' || !isKitchenOrder(order)) return null;
  if (drivers === null) return null;
  if (drivers.length === 0) {
    return <Text style={styles.hint}>Aún no hay repartidores dados de alta en esta sucursal (Dueño → Repartidores).</Text>;
  }
  const load = activeLoad(staffOrders);
  const current = picked === undefined ? order.driver?.id : (picked ?? undefined);

  const choose = async (id: string | null) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    const err = await assignDriver(order.id, id);
    setBusy(false);
    if (err) setMsg(err);
    else setPicked(id);
  };

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Repartidor</Text>
      <View style={styles.row}>
        {drivers.map((d) => {
          const n = load[d.id] ?? 0;
          return (
            <Chip
              key={d.id}
              label={`${d.name} · ${n === 0 ? 'libre' : `${n} en curso`}`}
              selected={current === d.id}
              onPress={() => void choose(current === d.id ? null : d.id)}
            />
          );
        })}
      </View>
      <Text style={styles.hint}>
        {current
          ? `Asignado: ${drivers.find((d) => d.id === current)?.name ?? order.driver?.name ?? ''} (${VEHICLE_LABEL[drivers.find((d) => d.id === current)?.vehicle ?? 'moto']}). Toca otro para cambiarlo.`
          : `Elige quién llevará este pedido. Sin ${driverNoun('male')} no se puede mandar en camino.`}
      </Text>
      {msg ? <Text style={styles.error}>{msg}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: space.md, padding: space.md, backgroundColor: colors.paper, borderRadius: 12, borderWidth: 1, borderColor: colors.greige },
  title: { fontSize: font.body, fontWeight: '800', color: colors.brown },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  hint: { fontSize: font.small, color: colors.textSoft, marginTop: space.sm },
  error: { fontSize: font.small, color: colors.danger, marginTop: space.sm, fontWeight: '700' },
});
