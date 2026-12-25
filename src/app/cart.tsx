import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { soldOutInSelection } from '@/core/availability';
import { deliveryShortfall } from '@/core/delivery';
import { getProduct } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { describeSelection, unitPrice } from '@/core/options';
import { formatPoints, pointsForSubtotal } from '@/core/rewards';
import { cartShortage } from '@/core/piece-stock';
import { useAvailability } from '@/state/availability';
import { useBranch } from '@/state/branch';
import { useCart } from '@/state/cart';
import { useCheckout } from '@/state/checkout';
import { useRewards } from '@/state/rewards';
import { useSession } from '@/state/session';
import { Button, Notice, Stepper } from '@/ui/components';
import { Icon, IconLabel } from '@/ui/Icon';
import { colors, font, radius, space } from '@/ui/theme';

export default function CartScreen() {
  const router = useRouter();
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const { lines, subtotal, setQty, clear } = useCart();
  const { activeReward, clearReward, pointsPer10 } = useRewards();
  const { soldOut, stock } = useAvailability();
  const { branch } = useBranch();
  const { addition, setAddition, setDraft } = useCheckout();

  if (lines.length === 0) {
    return (
      <View style={styles.empty}>
        <Icon name="bag" size={56} color={colors.tan} strokeWidth={1.5} />
        <Text style={styles.emptyTitle}>Tu pedido está vacío</Text>
        <Text style={styles.emptySub}>Elige algo rico del menú para empezar.</Text>
        {activeReward ? (
          <View style={{ marginTop: space.lg }}>
            <Notice>
              Tienes tu {activeReward.reward.name}
              {activeReward.choice ? ` (${activeReward.choice})` : ''} listo para tu siguiente pedido. Agrega algo del menú para usarlo.
            </Notice>
          </View>
        ) : null}
        <View style={{ height: space.xl }} />
        <Button label="Ver el menú" onPress={() => router.back()} />
      </View>
    );
  }

  const points = pointsForSubtotal(subtotal, pointsPer10);
  const shortfall = deliveryShortfall(subtotal, branch.delivery.minOrder);
  // Si algo se agotó después de agregarlo, hay que quitarlo antes de continuar.
  const gone = new Map(lines.map((l) => [l.id, soldOutInSelection(getProduct(l.productId)!, l.selection, soldOut)]));
  const anyGone = [...gone.values()].some((g) => g.length > 0);
  const shortage = cartShortage(lines, getProduct, stock);

  const goPay = () => {
    if (!addition) return router.push(user ? '/checkout' : '/register');
    // Adición: sin dirección, cupón ni propina; el servidor toma esos datos del pedido original.
    setDraft({ mode: addition.mode, contact: addition.contact, delivery: addition.delivery, discount: 0, addToOrderId: addition.orderId });
    router.push('/payment');
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 220 }}>
        {addition ? (
          <View style={{ marginBottom: space.md }}>
            <Notice>
              ➕ Estás agregando a tu pedido {addition.number}. Se cobra aparte y sale junto con el tuyo. Sin costo de envío.
            </Notice>
            <Pressable onPress={() => setAddition(null)} hitSlop={10} style={{ alignSelf: 'flex-start', paddingVertical: space.sm }}>
              <Text style={styles.remove}>Ya no quiero agregar nada</Text>
            </Pressable>
          </View>
        ) : null}
        {lines.map((line) => {
          const product = getProduct(line.productId)!;
          const details = describeSelection(product, line.selection);
          const each = unitPrice(product, line.selection);
          return (
            <View key={line.id} style={styles.line}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.lineName}>{product.name}</Text>
                <Text style={styles.lineTotal}>{formatMXN(each * line.quantity)}</Text>
              </View>
              {details.map((d) => (
                <Text key={d} style={styles.detail}>
                  {d}
                </Text>
              ))}
              {line.note ? <Text style={[styles.detail, { fontStyle: 'italic' }]}>“{line.note}”</Text> : null}
              {(gone.get(line.id) ?? []).length > 0 ? (
                <Text style={styles.goneText}>Se agotó {gone.get(line.id)![0]}. Quita este producto o cámbialo desde el menú.</Text>
              ) : null}
              <View style={styles.lineActions}>
                <Stepper value={line.quantity} min={0} onChange={(q) => setQty(line.id, q)} />
                <Pressable onPress={() => setQty(line.id, 0)} hitSlop={10} accessibilityRole="button">
                  <Text style={styles.remove}>Quitar</Text>
                </Pressable>
              </View>
            </View>
          );
        })}

        {activeReward ? (
          <View style={[styles.line, styles.rewardLine]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <IconLabel icon="gift" textStyle={styles.lineName}>{activeReward.reward.name}</IconLabel>
              <Text style={[styles.lineTotal, { color: colors.success }]}>Gratis</Text>
            </View>
            {activeReward.choice ? <Text style={styles.detail}>{activeReward.choice}</Text> : null}
            <Text style={styles.detail}>Canje de {formatPoints(activeReward.reward.points)} puntos · se descuentan cuando se aprueba tu pago</Text>
            <View style={styles.lineActions}>
              <Text style={[styles.detail, { color: colors.success, fontWeight: '700' }]}>Recompensa</Text>
              <Pressable onPress={clearReward} hitSlop={10} accessibilityRole="button">
                <Text style={styles.remove}>Quitar</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <Pressable onPress={clear} hitSlop={10} style={{ alignSelf: 'center', padding: space.md }}>
          <Text style={styles.remove}>Vaciar pedido</Text>
        </Pressable>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.sumRow}>
          <Text style={styles.sumLabel}>Subtotal</Text>
          <Text style={styles.sumValue}>{formatMXN(subtotal)}</Text>
        </View>
        {points > 0 ? <IconLabel icon="star" textStyle={styles.points}>Con este pedido ganarás {formatPoints(points)} puntos</IconLabel> : null}
        {addition ? null : (
        <Text style={styles.points}>
          {shortfall > 0
            ? `Te faltan ${formatMXN(shortfall)} para envío gratis a domicilio (desde ${formatMXN(branch.delivery.minOrder)}). También puedes recoger.`
            : '¡Ya alcanzas envío gratis a domicilio!'}
        </Text>
        )}
        {shortage ? <Text style={styles.goneText}>{shortage}</Text> : null}
        <View style={{ height: space.md }} />
        <Button label={user ? 'Continuar' : 'Crea tu cuenta para pedir'} onPress={goPay} disabled={anyGone || !!shortage} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  emptyTitle: { fontSize: font.h2, fontWeight: '800', color: colors.brown, marginTop: space.md },
  emptySub: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs },
  line: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    padding: space.lg,
    marginBottom: space.md,
  },
  rewardLine: { backgroundColor: '#EEF6EE', borderColor: '#BFDDBF' },
  lineName: { flex: 1, fontSize: font.h3, fontWeight: '700', color: colors.text, marginRight: space.md },
  lineTotal: { fontSize: font.h3, fontWeight: '800', color: colors.brownMid },
  detail: { fontSize: font.small, color: colors.textSoft, marginTop: 4, lineHeight: 20 },
  lineActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md },
  goneText: { fontSize: font.small, color: colors.danger, fontWeight: '700', marginTop: space.sm, lineHeight: 20 },
  remove: { color: colors.danger, fontSize: font.body - 1, fontWeight: '700' },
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
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { fontSize: font.h3, fontWeight: '700', color: colors.text },
  sumValue: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  points: { fontSize: font.small, color: colors.brownMid, fontWeight: '700', marginTop: space.xs },
});
