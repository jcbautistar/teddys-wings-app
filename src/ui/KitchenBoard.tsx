import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';

import { describeCar, formatEta } from '@/core/curbside';
import { getBranch } from '@/core/config';
import { scheduledLabel } from '@/core/scheduled';
import { ageLevel, ageMinutes, formatAge, kitchenActionLabel, kitchenBoard, waitingDriver, type AgeLevel } from '@/core/kitchen';
import { isKitchenOrder, statusLabel, type Order } from '@/core/orders';
import { isCash } from '@/core/payment';
import { useOrderAlerts } from '@/state/order-alerts';
import { useOrders } from '@/state/orders';
import { useSession } from '@/state/session';
import { useNow } from '@/state/use-now';
import { CancelOrder } from '@/ui/CancelOrder';
import { DriverPicker } from '@/ui/DriverPicker';
import { PushHealth } from '@/ui/PushHealth';
import { ReportMissing } from '@/ui/ReportMissing';
import { Button, Chip } from '@/ui/components';
import { colors, font, ink, radius, space, StyleSheet, surface } from '@/ui/theme';

const AWAKE_TAG = 'tw-kitchen';

/** Mientras esta pantalla está abierta, la tablet no apaga la pantalla (en navegadores sin soporte, simplemente no pasa nada). */
function useScreenAwake(): boolean {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    let alive = true;
    activateKeepAwakeAsync(AWAKE_TAG)
      .then(() => alive && setAwake(true))
      .catch(() => alive && setAwake(false));
    return () => {
      alive = false;
      deactivateKeepAwake(AWAKE_TAG).catch(() => {});
    };
  }, []);
  return awake;
}

const ageStyle = (level: AgeLevel): { bg: string; fg: string } =>
  level === 'ok'
    ? { bg: surface.okSoft, fg: ink.success }
    : level === 'warn'
      ? { bg: surface.warnSoft, fg: ink.warn }
      : { bg: surface.dangerSoft, fg: ink.danger };

const ADVANCE_TEXT = {
  invalid: 'Ese pedido ya cambió de paso. Se actualizó la pantalla.',
  denied: 'No tienes permiso para avanzar pedidos de esta sucursal.',
  no_driver: 'Primero asigna un repartidor para poder mandarlo en camino.',
} as const;

function KitchenCard({ order, now, canAdvance }: { order: Order; now: number; canAdvance: boolean }) {
  const { advance, kitchenReady } = useOrders();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fresh = order.status === 'received';
  const minutes = ageMinutes(order.createdAt, now);
  const age = ageStyle(ageLevel(minutes));
  const action = canAdvance ? kitchenActionLabel(order) : null;

  const waiting = waitingDriver(order);
  const step = async (left = false) => {
    if (busy) return;
    setBusy(true);
    // A domicilio la cocina solo avisa "listo"; quien lo marca en camino es el repartidor.
    if (!left && order.mode === 'delivery' && order.status === 'preparing') {
      const ok = await kitchenReady(order.id);
      setBusy(false);
      setMsg(ok ? null : 'No se pudo avisar. Revisa tu internet e inténtalo de nuevo.');
      return;
    }
    const r = await advance(order.id);
    setBusy(false);
    setMsg(r === 'ok' ? null : ADVANCE_TEXT[r]);
  };

  return (
    <View style={[styles.card, fresh && styles.cardFresh]} testID={`kitchen-card-${order.number}`}>
      {fresh ? (
        <View style={styles.newBand}>
          <Text style={styles.newBandText}>🔔 PEDIDO NUEVO</Text>
        </View>
      ) : null}
      {waiting ? (
        <View style={styles.arrivedBand}>
          <Text style={styles.arrivedText}>✅ LISTO · {order.driver ? `lo recoge ${order.driver.name}` : 'esperando repartidor'}</Text>
        </View>
      ) : null}
      {order.parentNumber ? (
        <View style={styles.newBand}>
          <Text style={styles.newBandText}>➕ ADICIÓN al pedido {order.parentNumber}: va junto con ese pedido</Text>
        </View>
      ) : null}
      {order.curbside?.arrivedAt ? (
        <View style={styles.arrivedBand}>
          <Text style={styles.arrivedText}>🚗 YA LLEGÓ · llévale su pedido</Text>
        </View>
      ) : null}
      <View style={styles.cardBody}>
        {order.scheduledFor ? (
          <View style={styles.schedBox}>
            <Text style={styles.schedText}>🕒 PROGRAMADO para {scheduledLabel(order.scheduledFor, new Date(now), getBranch(order.branchId).schedule)}</Text>
          </View>
        ) : null}
        <View style={styles.headRow}>
          <Text style={styles.number}>{order.number}</Text>
          <View style={[styles.agePill, { backgroundColor: age.bg }]}>
            <Text style={[styles.ageText, { color: age.fg }]}>⏱ {formatAge(minutes)}</Text>
          </View>
        </View>
        <Text style={styles.meta}>
          {order.mode === 'delivery' ? '🏍️ A domicilio' : '🛍️ Recoger en sucursal'} · {isCash(order) ? '💵 Efectivo' : '💳 Pagado'}
        </Text>
        <Text style={styles.customer}>{order.contact.name}</Text>
        {order.contact.phone ? (
          <Pressable
            onPress={() => void Linking.openURL(`tel:+52${order.contact.phone}`)}
            accessibilityRole="link"
            accessibilityLabel={`Llamar a ${order.contact.name}`}
            hitSlop={8}
          >
            <Text style={styles.phone}>📞 {formatPhone(order.contact.phone)} · toca para llamar</Text>
          </Pressable>
        ) : null}
        {order.curbside ? (
          <Text style={styles.meta}>
            🚗 Pick up en auto: {describeCar(order.curbside)} · llega {formatEta(order.curbside.etaAt, getBranch(order.branchId).schedule.utcOffsetHours)}
          </Text>
        ) : null}
        {order.tip ? <Text style={styles.meta}>🙌 Propina para el repartidor: ${order.tip}</Text> : null}

        <View style={styles.items}>
          {order.lines.map((l, i) => (
            <View key={`${l.name}-${i}`} style={i > 0 ? { marginTop: space.md } : undefined}>
              <Text style={styles.itemName}>
                {l.quantity}× {l.name}
                {l.isReward ? ' 🎁' : ''}
              </Text>
              {l.details.map((d) => (
                <Text key={d} style={styles.itemDetail}>
                  · {d}
                </Text>
              ))}
              {l.note ? (
                <View style={styles.noteBox}>
                  <Text style={styles.noteText}>📝 {l.note}</Text>
                </View>
              ) : null}
            </View>
          ))}
        </View>

        {canAdvance ? <DriverPicker order={order} /> : null}

        {action ? (
          <View style={{ marginTop: space.lg }}>
            <Button label={action} variant={fresh ? 'primary' : 'honey'} onPress={() => void step()} disabled={busy} />
          </View>
        ) : null}
        {canAdvance && waiting ? (
          <View style={{ marginTop: space.lg }}>
            <Text style={styles.waitHint}>El repartidor lo marca desde su teléfono cuando sale. Úsalo solo si él no puede.</Text>
            <Button label="Marcar que ya salió" variant="ghost" onPress={() => void step(true)} disabled={busy} />
          </View>
        ) : null}
        {msg ? <Text style={styles.error}>{msg}</Text> : null}
        {canAdvance ? <ReportMissing order={order} /> : null}
        <CancelOrder order={order} />
      </View>
    </View>
  );
}

/** Barra del sonido, siempre a la vista en la pantalla de cocina (solo con cuenta de equipo que escucha avisos). */
function SoundBar() {
  const { available, enabled, setEnabled, repeat, setRepeat, test } = useOrderAlerts();
  // En navegador, el audio se permite hasta que alguien toca la pantalla; en la app instalada no hace falta.
  const [armed, setArmed] = useState(Platform.OS !== 'web');
  if (!available) return null;
  return (
    <View style={styles.soundBar}>
      {!armed && enabled ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setArmed(true);
            test();
          }}
          style={styles.arm}
        >
          <Text style={styles.armText}>🔔 Toca aquí una vez para activar el sonido en esta tablet</Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <Chip label={enabled ? '🔔 Sonido activado' : '🔕 Sonido apagado'} selected={enabled} onPress={() => setEnabled(!enabled)} />
        <Chip label="🔁 Repetir hasta aceptar" selected={repeat} onPress={() => setRepeat(!repeat)} />
        <Chip
          label="▶ Probar"
          onPress={() => {
            setArmed(true);
            test();
          }}
        />
      </View>
    </View>
  );
}

/**
 * COCINA: pantalla grande para la tablet. Pedidos nuevos arriba (con aviso sonoro que se repite hasta aceptarlos),
 * los que se están preparando después, y abajo un recordatorio de los que ya salieron. La pantalla no se apaga.
 */
const formatPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p);

export function KitchenBoard() {
  const { staffOrders, server } = useOrders();
  const { staff } = useSession();
  const now = useNow(30_000);
  const awake = useScreenAwake();
  const board = kitchenBoard(staffOrders.filter(isKitchenOrder));
  const canAdvance = !server || staff?.role === 'owner' || staff?.role === 'manager' || staff?.role === 'kitchen';
  const empty = board.fresh.length === 0 && board.cooking.length === 0;

  return (
    <View>
      <PushHealth />
      <SoundBar />

      <View style={styles.summary}>
        <Text style={styles.summaryText}>
          Nuevos: <Text style={{ color: board.fresh.length > 0 ? ink.danger : ink.text }}>{board.fresh.length}</Text> · Preparando: {board.cooking.length}
        </Text>
        <Text style={styles.status}>
          {server ? '● En vivo' : ''}
          {server && awake ? '  ' : ''}
          {awake ? '☀️ Pantalla siempre encendida' : ''}
        </Text>
      </View>

      {empty ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Sin pedidos por preparar</Text>
          <Text style={styles.emptyText}>Cuando entre uno nuevo aparece aquí solo y suena el aviso. Si el equipo está bloqueado o en otra app, llega como notificación.</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {[...board.fresh, ...board.cooking.filter((o) => !waitingDriver(o)), ...board.cooking.filter(waitingDriver)].map((o) => (
            <KitchenCard key={o.id} order={o} now={now} canAdvance={canAdvance} />
          ))}
        </View>
      )}

      {board.out.length > 0 ? (
        <View style={styles.outBox}>
          <Text style={styles.outTitle}>Ya salieron de cocina</Text>
          {board.out.map((o) => (
            <View key={o.id} style={styles.outRow}>
              <Text style={styles.outLine}>
                {o.number} · {o.contact.name} · {statusLabel(o.status, o.mode)}
              </Text>
              <CancelOrder order={o} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  arrivedBand: { backgroundColor: colors.success, paddingVertical: space.sm, paddingHorizontal: space.md },
  arrivedText: { color: colors.white, fontSize: font.body, fontWeight: '800', textAlign: 'center' },
  schedBox: { backgroundColor: '#FFF1CC', borderRadius: radius.md, padding: space.sm, marginBottom: space.sm },
  schedText: { color: '#8A5A00', fontSize: font.small + 1, fontWeight: '800' },
  soundBar: { marginBottom: space.md },
  arm: { backgroundColor: colors.honey, borderRadius: radius.md, padding: space.lg, marginBottom: space.md },
  armText: { fontSize: font.body, fontWeight: '800', color: colors.onHoney, textAlign: 'center' },
  summary: { marginBottom: space.md },
  summaryText: { fontSize: font.h2, fontWeight: '800', color: colors.text },
  status: { fontSize: font.small + 1, color: colors.success, fontWeight: '700', marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  card: {
    flexGrow: 1,
    flexBasis: 300,
    maxWidth: 560,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.cream,
    overflow: 'hidden',
  },
  cardFresh: { borderColor: colors.honey, borderWidth: 3 },
  newBand: { backgroundColor: colors.honey, paddingVertical: space.sm, alignItems: 'center' },
  newBandText: { fontSize: font.h3, fontWeight: '900', color: colors.onHoney, letterSpacing: 1 },
  cardBody: { padding: space.lg },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  number: { fontSize: 34, fontWeight: '900', color: colors.text },
  agePill: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  ageText: { fontSize: font.body, fontWeight: '800' },
  meta: { fontSize: font.body, fontWeight: '700', color: colors.brown, marginTop: space.xs },
  phone: { fontSize: font.body, fontWeight: '800', color: colors.brown, marginTop: 2, textDecorationLine: 'underline' },
  customer: { fontSize: font.body, color: colors.textSoft, marginTop: 2 },
  items: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.cream },
  itemName: { fontSize: 22, fontWeight: '800', color: colors.text },
  itemDetail: { fontSize: font.body, color: colors.textSoft, marginLeft: space.sm, lineHeight: 24 },
  noteBox: { backgroundColor: '#FFF6E0', borderRadius: radius.sm, padding: space.sm, marginTop: space.xs },
  noteText: { fontSize: font.body, fontWeight: '700', color: colors.brown },
  waitHint: { fontSize: font.small, color: colors.textSoft, marginBottom: space.sm, lineHeight: 19 },
  error: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginTop: space.sm },
  empty: { alignItems: 'center', paddingVertical: space.xxl * 2 },
  emptyTitle: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  emptyText: { fontSize: font.body, color: colors.textSoft, marginTop: space.sm, textAlign: 'center' },
  outBox: { backgroundColor: colors.paper, borderRadius: radius.md, borderWidth: 1, borderColor: colors.cream, padding: space.lg, marginTop: space.xl },
  outTitle: { fontSize: font.small + 1, fontWeight: '800', color: colors.textSoft, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: space.xs },
  outRow: { marginTop: space.xs },
  outLine: { fontSize: font.body, color: colors.text },
});
