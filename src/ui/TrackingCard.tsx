import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { MAP_TILES_ENV, getBranch } from '@/core/config';
import { driverTitle, VEHICLE_LABEL } from '@/core/drivers';
import { mapTiles } from '@/core/maps';
import { formatMXN } from '@/core/money';
import { ORDER_FLOW, statusLabel, type Order } from '@/core/orders';
import { distanceKm } from '@/core/delivery';
import { clockLabel, estimateDelivery, routeCurve, stepTimes } from '@/core/tracking';
import { useDemand } from '@/state/demand';
import { useNow } from '@/state/use-now';
import { AnimatedFill, SpringIn } from '@/ui/motion';
import { DriverAvatar } from '@/ui/DriverAvatar';
import TrackMap from '@/ui/dom/TrackMap';
import { Icon, type IconName } from '@/ui/Icon';
import { Odometer } from '@/ui/Odometer';
import { colors, font, radius, space } from '@/ui/theme';

const TILES = mapTiles(MAP_TILES_ENV);
const STEP_ICON: Record<string, IconName> = { received: 'bag', preparing: 'chef', ready: 'check', on_the_way: 'bike', delivered: 'pin' };

/** Seguimiento de un pedido a domicilio: tiempo grande, mapa con la ruta, pasos con hora, repartidor y detalle. */
export function TrackingCard({ order }: { order: Order }) {
  const now = useNow(10_000);
  const branch = getBranch(order.branchId);
  const demand = useDemand(order.branchId, order.status !== 'delivered');
  // La distancia del camino se mide desde el local real (el servidor guardó la de antes, medida desde el centro de la zona).
  const routed = order.delivery
    ? { ...order, delivery: { ...order.delivery, distanceKm: distanceKm(branch.location, order.delivery.point) } }
    : order;
  const est = estimateDelivery(routed, now, demand.level === 'high' ? demand.extraMinutes : 0);
  const curve = useMemo(
    () => (order.delivery ? routeCurve(branch.location, order.delivery.point) : []),
    [branch.location, order.delivery],
  );
  const [open, setOpen] = useState(false);
  const flow = ORDER_FLOW.delivery;
  const current = flow.indexOf(order.status);
  const times = stepTimes(order, flow);
  const offset = branch.schedule.utcOffsetHours;
  const delivered = order.status === 'delivered';
  if (!est || curve.length < 2) return null;

  return (
    <View style={styles.wrap}>
      <SpringIn>
        <View style={styles.etaBox}>
          {delivered ? (
            <>
              <Text style={styles.etaSmall}>Entregado</Text>
              <Text style={styles.etaDone}>{order.deliveredAt ? `a las ${clockLabel(order.deliveredAt, offset)}` : '¡Buen provecho!'}</Text>
            </>
          ) : order.driverArrivedAt ? (
            <>
              <Text style={styles.etaSmall}>Sal a recibirlo y dile tu código</Text>
              <Text style={styles.etaDone}>¡Ya llegó tu pedido!</Text>
            </>
          ) : (
            <>
              <Text style={styles.etaSmall}>{est.phase === 'on_the_way' ? 'Tu pedido llega en' : 'Llega aproximadamente en'}</Text>
              <View style={styles.etaRow}>
                <Odometer text={String(est.minutesLeft)} size={64} color={colors.brown} />
                <Text style={styles.etaUnit}>min</Text>
              </View>
              <Text style={styles.etaSmall}>Hora estimada: {clockLabel(est.arrivalAt, offset)}</Text>
              <View style={{ marginTop: space.sm }}>
                <AnimatedFill pct={Math.round((Math.max(current, 0) / (flow.length - 1)) * 100 + (est.phase === 'on_the_way' ? est.routeT * 33 : 0))} height={8} color={colors.honey} track={colors.cream} />
              </View>
            </>
          )}
        </View>
      </SpringIn>

      <View style={styles.map} accessibilityLabel="Mapa con la ruta de tu pedido">
        <TrackMap
          curve={curve}
          t={est.routeT}
          showCourier={est.phase === 'on_the_way'}
          tileUrl={TILES.url}
          attribution={TILES.attribution}
          dom={{ style: { width: '100%', height: 230 }, scrollEnabled: false, bounces: false, overScrollMode: 'never' }}
        />
      </View>
      {est.phase === 'on_the_way' && !order.driverArrivedAt ? <Text style={styles.note}>Posición aproximada del repartidor según el tiempo de camino.</Text> : null}

      <View style={styles.timeline}>
        {times.map((s, i) => {
          const done = i <= current;
          const isCurrent = i === current && !delivered;
          return (
            <View key={s.status} style={styles.step}>
              <View style={[styles.dot, done && styles.dotDone, isCurrent && styles.dotNow]}>
                <Icon name={STEP_ICON[s.status] ?? 'check'} size={18} color={done ? colors.white : colors.textSoft} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepLabel, done && { color: colors.brown, fontWeight: '800' }]}>{statusLabel(s.status, 'delivery')}</Text>
              </View>
              <Text style={styles.stepTime}>{s.at ? clockLabel(s.at, offset) : '—'}</Text>
            </View>
          );
        })}
      </View>

      {order.driver ? (
        <View style={styles.driver}>
          <DriverAvatar photoPath={order.driver.photoPath} size={60} />
          <View style={{ flex: 1 }}>
            <Text style={styles.driverKicker}>{driverTitle(order.driver.gender)}</Text>
            <Text style={styles.driverName}>{order.driver.name}</Text>
            <View style={styles.driverMeta}>
              <Icon name="star" size={15} color={colors.tan} filled />
              <Text style={styles.driverSub}>
                {order.driver.rating ? order.driver.rating.toFixed(1) : 'Nuevo'} · {VEHICLE_LABEL[order.driver.vehicle]}
                {order.driver.plate ? ` · ${order.driver.plate}` : ''}
              </Text>
            </View>
          </View>
          {order.driver.phone && !delivered ? (
            <View style={styles.contact}>
              <Pressable
                onPress={() => void Linking.openURL(`tel:+52${order.driver!.phone}`)}
                accessibilityRole="button"
                accessibilityLabel={`Llamar a ${order.driver.name}`}
                style={styles.circle}
              >
                <Icon name="phone" size={22} color={colors.white} />
              </Pressable>
              <Pressable
                onPress={() => void Linking.openURL(`https://wa.me/52${order.driver!.phone}`)}
                accessibilityRole="button"
                accessibilityLabel={`WhatsApp con ${order.driver.name}`}
                style={[styles.circle, { backgroundColor: colors.success }]}
              >
                <Icon name="message" size={22} color={colors.white} />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.accHead}>
        <Text style={styles.accTitle}>Detalle del pedido</Text>
        <Text style={styles.accTotal}>{formatMXN(order.total)}  {open ? '▲' : '▼'}</Text>
      </Pressable>
      {open ? (
        <View style={styles.accBody}>
          {order.lines.map((l, i) => (
            <View key={`${l.name}-${i}`} style={{ marginBottom: space.sm }}>
              <Text style={styles.lineName}>
                {l.quantity}× {l.name}
              </Text>
              {l.details.map((d) => (
                <Text key={d} style={styles.lineDetail}>
                  · {d}
                </Text>
              ))}
            </View>
          ))}
          {order.deliveryFee ? <Text style={styles.lineDetail}>Envío: {formatMXN(order.deliveryFee)}</Text> : null}
          {order.tip ? <Text style={styles.lineDetail}>Propina: {formatMXN(order.tip)}</Text> : null}
          {order.discount ? <Text style={styles.lineDetail}>Descuento: −{formatMXN(order.discount)}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: space.lg },
  etaBox: { backgroundColor: colors.white, borderRadius: radius.lg, padding: space.lg, alignItems: 'center', borderWidth: 1, borderColor: colors.greige },
  etaSmall: { fontSize: font.small, color: colors.textSoft, fontWeight: '600' },
  etaRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, marginVertical: space.xs },
  etaUnit: { fontSize: font.h2, fontWeight: '800', color: colors.brown, marginBottom: 10 },
  etaDone: { fontSize: font.h1, fontWeight: '900', color: colors.brown, marginTop: space.xs },
  map: { marginTop: space.md, height: 230, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.greige },
  note: { fontSize: 12, color: colors.textSoft, marginTop: space.xs, textAlign: 'center' },
  timeline: { marginTop: space.lg, gap: space.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dot: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.brown },
  dotNow: { borderWidth: 3, borderColor: colors.honey },
  stepLabel: { fontSize: font.body, color: colors.textSoft },
  stepTime: { fontSize: font.small, color: colors.textSoft, fontWeight: '700' },
  driver: { marginTop: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.white, borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: colors.greige },
  driverKicker: { fontSize: 13, color: colors.textSoft, fontWeight: '600' },
  driverName: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  driverMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  driverSub: { fontSize: font.small, color: colors.textSoft },
  contact: { flexDirection: 'row', gap: space.sm },
  circle: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.brown, alignItems: 'center', justifyContent: 'center' },
  accHead: { marginTop: space.lg, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.white, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: colors.greige, minHeight: 52 },
  accTitle: { fontSize: font.body, fontWeight: '800', color: colors.brown },
  accTotal: { fontSize: font.body, fontWeight: '700', color: colors.brown },
  accBody: { backgroundColor: colors.white, borderRadius: radius.md, padding: space.md, marginTop: space.xs, borderWidth: 1, borderColor: colors.greige },
  lineName: { fontSize: font.body, fontWeight: '700', color: colors.text },
  lineDetail: { fontSize: font.small, color: colors.textSoft },
});
