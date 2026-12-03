import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Order } from '@/core/orders';
import { orderProgress } from '@/core/progress';
import { colors, font, radius, space } from '@/ui/theme';

/** Alto de la barrita (la pantalla de abajo deja este espacio para que no tape nada). */
export const TRACKER_HEIGHT = 62;

/**
 * Progreso del pedido, siempre a la vista en las pestañas mientras haya un pedido en curso: número, estado y una línea de pasos.
 * Minimalista a propósito; al tocarla se abre el pedido completo (código, dirección, detalle).
 */
export function OrderTracker({ orders, bottom }: { orders: Order[]; bottom: number }) {
  const router = useRouter();
  const order = orders[0];
  const pulse = useRef(new Animated.Value(1)).current;
  const p = order ? orderProgress(order) : null;
  const currentIndex = p ? Math.max(p.filled - 1, 0) : 0;

  // Latido suave del paso actual, para que se note que el pedido avanza.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.45, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  if (!order || !p) return null;
  const more = orders.length - 1;

  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <Pressable
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
        accessibilityRole="button"
        accessibilityLabel={`Pedido ${order.number}: ${p.label}. Toca para ver el detalle.`}
        style={styles.bar}
        testID="order-tracker"
      >
        <View style={styles.top}>
          <Text style={styles.number}>{order.number}</Text>
          <Text style={styles.label} numberOfLines={1} accessibilityLiveRegion="polite">
            {p.label}
          </Text>
          {more > 0 ? <Text style={styles.more}>+{more}</Text> : null}
          <Text style={styles.chevron}>›</Text>
        </View>
        <View style={styles.line}>
          {Array.from({ length: p.steps }, (_, i) => {
            const done = i < p.filled;
            const isCurrent = !p.waitingPayment && i === currentIndex && order.status !== 'delivered';
            return (
              <Animated.View
                key={i}
                style={[styles.seg, done ? styles.segOn : styles.segOff, isCurrent && { opacity: pulse }]}
              />
            );
          })}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, paddingHorizontal: space.md, paddingBottom: space.xs },
  bar: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: TRACKER_HEIGHT - space.xs - space.xs,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  top: { flexDirection: 'row', alignItems: 'center', marginBottom: space.xs + 2 },
  number: { fontSize: font.small, fontWeight: '800', color: colors.textSoft, marginRight: space.sm },
  label: { flex: 1, fontSize: font.body - 1, fontWeight: '800', color: colors.brown },
  more: { fontSize: font.small, fontWeight: '800', color: colors.textSoft, marginLeft: space.sm },
  chevron: { fontSize: 22, color: colors.textSoft, marginLeft: space.sm, lineHeight: 22 },
  line: { flexDirection: 'row' },
  seg: { flex: 1, height: 4, borderRadius: 2, marginRight: 4 },
  segOn: { backgroundColor: colors.honey },
  segOff: { backgroundColor: colors.cream },
});
