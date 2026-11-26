import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getProduct } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { describeSelection, unitPrice } from '@/core/options';
import { pointsForSubtotal } from '@/core/rewards';
import { useCart } from '@/state/cart';
import { Button, Notice, Stepper } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { lines, subtotal, setQty, clear } = useCart();

  if (lines.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={{ fontSize: 56 }}>🍗</Text>
        <Text style={styles.emptyTitle}>Tu pedido está vacío</Text>
        <Text style={styles.emptySub}>Elige algo rico del menú para empezar.</Text>
        <View style={{ height: space.xl }} />
        <Button label="Ver el menú" onPress={() => router.back()} />
      </View>
    );
  }

  const points = pointsForSubtotal(subtotal);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 220 }}>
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
              <View style={styles.lineActions}>
                <Stepper value={line.quantity} min={0} onChange={(q) => setQty(line.id, q)} />
                <Pressable onPress={() => setQty(line.id, 0)} hitSlop={10} accessibilityRole="button">
                  <Text style={styles.remove}>Quitar</Text>
                </Pressable>
              </View>
            </View>
          );
        })}

        <Pressable onPress={clear} hitSlop={10} style={{ alignSelf: 'center', padding: space.md }}>
          <Text style={styles.remove}>Vaciar pedido</Text>
        </Pressable>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.sumRow}>
          <Text style={styles.sumLabel}>Subtotal</Text>
          <Text style={styles.sumValue}>{formatMXN(subtotal)}</Text>
        </View>
        {points > 0 ? <Text style={styles.points}>⭐ Con este pedido ganarás {points} puntos</Text> : null}
        <View style={{ height: space.md }} />
        <Notice>El pago, la entrega a domicilio y el recoger en sucursal se activan en la siguiente etapa.</Notice>
        <View style={{ height: space.md }} />
        <Button label="Continuar" disabled onPress={() => {}} />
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
  lineName: { flex: 1, fontSize: font.h3, fontWeight: '700', color: colors.text, marginRight: space.md },
  lineTotal: { fontSize: font.h3, fontWeight: '800', color: colors.brownMid },
  detail: { fontSize: font.small, color: colors.textSoft, marginTop: 4, lineHeight: 20 },
  lineActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md },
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
