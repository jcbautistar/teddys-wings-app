import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRANCH, TEST_MODE } from '@/core/config';
import { getProduct } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { computeTotals, rewardLine, toOrderLines } from '@/core/orders';
import { useCart } from '@/state/cart';
import { useCheckout } from '@/state/checkout';
import { useOrders } from '@/state/orders';
import { useRewards } from '@/state/rewards';
import { Button, Card, Notice } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

/**
 * Pantalla de pago. HOY ES SIMULADA: aquí se conectará el pago con tarjeta de
 * Mercado Pago. El resto del flujo (crear pedido, puntos, limpiar carrito) ya es el real.
 */
export default function PaymentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { lines, subtotal, clear } = useCart();
  const { draft, setDraft } = useCheckout();
  const { place } = useOrders();
  const { earnFromOrder, activeReward, redeemActive } = useRewards();
  const [declined, setDeclined] = useState(false);
  const busy = useRef(false);

  if (!draft || lines.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>No hay nada que pagar</Text>
        <View style={{ height: space.lg }} />
        <Button label="Volver al menú" onPress={() => router.dismissAll()} />
      </View>
    );
  }

  const { total, pointsEarned } = computeTotals(subtotal, draft.discount, 0);

  const approve = () => {
    if (busy.current) return; // evita crear el pedido dos veces con doble toque
    busy.current = true;
    const reward = activeReward; // se fija aquí: el canje se descuenta solo con el pago aprobado
    const order = place({
      mode: draft.mode,
      lines: [
        ...toOrderLines(lines, getProduct),
        ...(reward ? [rewardLine(reward.reward, reward.choice)] : []),
      ],
      reward: reward ? { id: reward.reward.id, name: reward.reward.name, points: reward.reward.points } : undefined,
      subtotal,
      discount: draft.discount,
      couponCode: draft.couponCode,
      deliveryFee: 0,
      total,
      pointsEarned,
      contact: draft.contact,
      delivery: draft.delivery,
      paymentRef: `SIM-${Date.now().toString(36).toUpperCase()}`,
    });
    redeemActive(order.id);
    earnFromOrder(subtotal - draft.discount, order.id);
    clear();
    setDraft(null);
    router.dismissAll();
    router.push({ pathname: '/order/[id]', params: { id: order.id } });
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 200 }}>
        <Card>
          <Text style={styles.small}>{draft.mode === 'delivery' ? 'A domicilio' : 'Recoger en sucursal'}</Text>
          <Text style={styles.total}>{formatMXN(total)}</Text>
          <Text style={styles.small}>
            {draft.mode === 'delivery' && draft.delivery
              ? `${draft.delivery.street}, ${draft.delivery.colonia}`
              : BRANCH.address}
          </Text>
          {activeReward ? (
            <Text style={[styles.small, { marginTop: space.sm }]}>
              🎁 {activeReward.reward.name}
              {activeReward.choice ? ` (${activeReward.choice})` : ''} gratis · −{activeReward.reward.points} puntos
            </Text>
          ) : null}
          {pointsEarned > 0 ? <Text style={[styles.small, { marginTop: space.sm }]}>⭐ Ganarás {pointsEarned} puntos</Text> : null}
        </Card>

        <View style={{ height: space.lg }} />
        {TEST_MODE ? (
          <Notice>
            Modo de prueba: todavía no se cobra ninguna tarjeta. Aquí irá el pago seguro con Mercado Pago. Por ahora puedes
            simular que el pago sale bien o que es rechazado.
          </Notice>
        ) : (
          <Notice>El pago con tarjeta aún no está disponible.</Notice>
        )}

        {declined ? (
          <Text style={styles.declined}>El pago fue rechazado. Revisa tu tarjeta o intenta con otra. Tu pedido sigue aquí.</Text>
        ) : null}
      </ScrollView>

      {TEST_MODE ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          <Button label={`Simular pago aprobado · ${formatMXN(total)}`} onPress={approve} />
          <View style={{ height: space.md }} />
          <Button label="Simular pago rechazado" variant="ghost" onPress={() => setDeclined(true)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  small: { fontSize: font.body - 1, color: colors.textSoft },
  total: { fontSize: 44, fontWeight: '800', color: colors.brown, marginVertical: space.xs },
  declined: { color: colors.danger, fontSize: font.body - 1, fontWeight: '700', marginTop: space.lg, lineHeight: 24 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderTopColor: colors.cream,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
});
