import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatMXN } from '@/core/money';
import { isActive, orderStatusText, type Order } from '@/core/orders';
import { useOrders } from '@/state/orders';
import { useSession } from '@/state/session';
import { GuestGate } from '@/ui/GuestGate';
import { Icon, IconLabel } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function OrdersScreenInner() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { orders } = useOrders();

  const open = (o: Order) => router.push({ pathname: '/order/[id]', params: { id: o.id } });
  const active = orders.filter(isActive);
  const past = orders.filter((o) => !isActive(o));

  const Row = ({ order }: { order: Order }) => {
    const count = order.lines.reduce((n, l) => n + l.quantity, 0);
    return (
      <Pressable onPress={() => open(order)} accessibilityRole="button" style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>
            {order.number} · {order.mode === 'delivery' ? 'A domicilio' : 'Recoger'}
          </Text>
          <Text style={styles.rowSub}>
            {when(order.createdAt)} · {count} {count === 1 ? 'producto' : 'productos'} · {formatMXN(order.total)}
          </Text>
          <Text style={[styles.badge, isActive(order) ? styles.badgeActive : styles.badgeDone]}>
            {orderStatusText(order)}
          </Text>
          {order.status === 'delivered' && !order.reviewed ? <IconLabel icon="star" textStyle={styles.rate}>Califícanos en Google</IconLabel> : null}
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
    );
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.lg, paddingBottom: space.xxl }}>
      <Text style={styles.title}>Mis pedidos</Text>

      {orders.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="orders" size={48} color={ink.tan} strokeWidth={1.5} />
          <Text style={styles.emptyTitle}>Aún no tienes pedidos</Text>
          <Text style={styles.emptySub}>Cuando hagas uno, aquí verás cómo va.</Text>
        </View>
      ) : (
        <View>
          {active.length > 0 ? <Text style={styles.section}>En curso</Text> : null}
          {active.map((o) => (
            <Row key={o.id} order={o} />
          ))}
          {past.length > 0 ? <Text style={[styles.section, active.length > 0 && { marginTop: space.xl }]}>Anteriores</Text> : null}
          {past.map((o) => (
            <Row key={o.id} order={o} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginBottom: space.lg },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginBottom: space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    padding: space.lg,
    marginBottom: space.md,
  },
  rowTitle: { fontSize: font.body, fontWeight: '800', color: colors.text },
  rowSub: { fontSize: font.small, color: colors.textSoft, marginTop: 2 },
  badge: {
    alignSelf: 'flex-start',
    marginTop: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    fontSize: font.small,
    fontWeight: '800',
    overflow: 'hidden',
  },
  badgeActive: { backgroundColor: colors.honey, color: colors.onHoney },
  badgeDone: { backgroundColor: colors.cream, color: colors.textSoft },
  rate: { fontSize: font.small, fontWeight: '700', color: colors.brownMid, marginTop: space.sm },
  chevron: { fontSize: 32, color: colors.tan, marginLeft: space.md },
  empty: { alignItems: 'center', paddingVertical: space.xxl },
  emptyTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginTop: space.md },
  emptySub: { fontSize: font.body - 1, color: colors.textSoft, marginTop: space.xs },
});

export default function OrdersScreen() {
  const { user } = useSession();
  if (!user) return <GuestGate icon="orders" title="Tus pedidos" text="Crea tu cuenta o inicia sesión para hacer pedidos y seguirlos aquí." />;
  return <OrdersScreenInner />;
}
