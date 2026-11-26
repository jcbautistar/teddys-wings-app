import { useLocalSearchParams, useRouter } from 'expo-router';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRANCH, TEST_MODE, phoneDisplay } from '@/core/config';
import { formatMXN } from '@/core/money';
import { nextStatus, ORDER_FLOW, statusLabel } from '@/core/orders';
import { useOrders } from '@/state/orders';
import { Button, Card } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { orders, advance } = useOrders();
  const order = orders.find((o) => o.id === id);

  if (!order) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>No encontramos ese pedido.</Text>
        <View style={{ height: space.lg }} />
        <Button label="Ir al menú" onPress={() => router.dismissAll()} />
      </View>
    );
  }

  const flow = ORDER_FLOW[order.mode];
  const current = flow.indexOf(order.status);
  const cancelled = order.status === 'cancelled';
  const next = nextStatus(order.mode, order.status);
  const whatsapp = () =>
    Linking.openURL(`https://wa.me/52${BRANCH.phone}?text=${encodeURIComponent(`Hola, tengo una duda sobre mi pedido ${order.number}`)}`);
  const call = () => Linking.openURL(`tel:+52${BRANCH.phone}`);

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}>
      <Text style={styles.number}>Pedido {order.number}</Text>
      <Text style={styles.status}>{statusLabel(order.status, order.mode)}</Text>

      {!cancelled ? (
        <View style={styles.timeline}>
          {flow.map((step, i) => {
            const done = i <= current;
            return (
              <View key={step} style={styles.step}>
                <View style={[styles.dot, done && styles.dotOn]}>{done ? <Text style={styles.dotCheck}>✓</Text> : null}</View>
                <Text style={[styles.stepLabel, done && { color: colors.brown, fontWeight: '800' }]}>
                  {statusLabel(step, order.mode)}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      <Card>
        {order.mode === 'delivery' && order.delivery ? (
          <View>
            <Text style={styles.cardTitle}>Entrega a domicilio</Text>
            <Text style={styles.line}>
              {order.delivery.street}, {order.delivery.colonia}
            </Text>
            {order.delivery.references ? <Text style={styles.line}>Referencias: {order.delivery.references}</Text> : null}
            <Text style={[styles.line, { marginTop: space.sm }]}>
              Tu repartidor te llamará al {phoneDisplay(order.contact.phone)} cuando llegue.
            </Text>
          </View>
        ) : (
          <View>
            <Text style={styles.cardTitle}>Recoger en sucursal</Text>
            <Text style={styles.line}>{BRANCH.address}</Text>
            {BRANCH.hours ? <Text style={styles.line}>Horario: {BRANCH.hours}</Text> : null}
            <Text style={[styles.line, { marginTop: space.sm }]}>A nombre de {order.contact.name}.</Text>
          </View>
        )}
      </Card>

      <Text style={styles.section}>Tu pedido</Text>
      <Card>
        {order.lines.map((l, i) => (
          <View key={`${l.name}-${i}`} style={[styles.item, i > 0 && styles.itemBorder]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemName}>
                {l.quantity} × {l.name}
              </Text>
              {l.details.map((d) => (
                <Text key={d} style={styles.detail}>
                  {d}
                </Text>
              ))}
              {l.note ? <Text style={[styles.detail, { fontStyle: 'italic' }]}>“{l.note}”</Text> : null}
            </View>
            <Text style={styles.itemPrice}>{formatMXN(l.unitPrice * l.quantity)}</Text>
          </View>
        ))}
        <View style={styles.totals}>
          <View style={styles.sumRow}>
            <Text style={styles.detail}>Subtotal</Text>
            <Text style={styles.detail}>{formatMXN(order.subtotal)}</Text>
          </View>
          {order.discount > 0 ? (
            <View style={styles.sumRow}>
              <Text style={styles.detail}>Cupón {order.couponCode}</Text>
              <Text style={[styles.detail, { color: colors.success }]}>−{formatMXN(order.discount)}</Text>
            </View>
          ) : null}
          <View style={styles.sumRow}>
            <Text style={styles.detail}>Envío</Text>
            <Text style={styles.detail}>{order.mode === 'delivery' ? 'Gratis' : '—'}</Text>
          </View>
          <View style={[styles.sumRow, { marginTop: space.xs }]}>
            <Text style={styles.itemName}>Total</Text>
            <Text style={styles.total}>{formatMXN(order.total)}</Text>
          </View>
        </View>
      </Card>
      {order.pointsEarned > 0 ? <Text style={styles.points}>⭐ Ganaste {order.pointsEarned} puntos con este pedido</Text> : null}

      <View style={{ height: space.xl }} />
      <Button label="¿Dudas? Escríbenos por WhatsApp" variant="honey" onPress={whatsapp} />
      <View style={{ height: space.md }} />
      <Button label="Llamar a la sucursal" variant="ghost" onPress={call} />

      {TEST_MODE && next ? (
        <View style={{ marginTop: space.xl }}>
          <Button label={`Avanzar a "${statusLabel(next, order.mode)}" (solo pruebas)`} variant="ghost" onPress={() => advance(order.id)} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  number: { fontSize: font.body, fontWeight: '700', color: colors.textSoft },
  status: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginBottom: space.lg },
  timeline: { marginBottom: space.xl },
  step: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.greige,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.md,
  },
  dotOn: { backgroundColor: colors.brown, borderColor: colors.brown },
  dotCheck: { color: colors.white, fontWeight: '800', fontSize: 15, lineHeight: 18 },
  stepLabel: { fontSize: font.body, color: colors.textSoft },
  cardTitle: { fontSize: font.h3, fontWeight: '800', color: colors.text, marginBottom: space.xs },
  line: { fontSize: font.body - 1, color: colors.textSoft, lineHeight: 22 },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginTop: space.xl, marginBottom: space.md },
  item: { flexDirection: 'row', paddingVertical: space.md },
  itemBorder: { borderTopWidth: 1, borderTopColor: colors.cream },
  itemName: { fontSize: font.body, fontWeight: '700', color: colors.text },
  itemPrice: { fontSize: font.body, fontWeight: '700', color: colors.brownMid, marginLeft: space.md },
  detail: { fontSize: font.small, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  totals: { borderTopWidth: 1, borderTopColor: colors.cream, paddingTop: space.md },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  total: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  points: { fontSize: font.small + 1, color: colors.brownMid, fontWeight: '700', marginTop: space.md, textAlign: 'center' },
});
