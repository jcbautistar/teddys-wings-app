import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';

import { formatMXN } from '@/core/money';
import { useCart } from '@/state/cart';
import { Odometer } from '@/ui/Odometer';
import { Icon } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

/** Barra flotante del carrito: rebota cuando cae un producto, el contador late y el total gira como odómetro. */
export function CartBar() {
  const router = useRouter();
  const { count, subtotal } = useCart();
  const scale = useSharedValue(1);
  const pop = useSharedValue(1);
  const first = useRef(true);
  const prev = useRef(count);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      prev.current = count;
      return;
    }
    if (count > prev.current) {
      // Espera un instante a que la miniatura "aterrice" y entonces rebota.
      const t = setTimeout(() => {
        scale.value = withSequence(withSpring(1.06, { damping: 6, stiffness: 400 }), withSpring(1, { damping: 8, stiffness: 220 }));
        pop.value = withSequence(withSpring(1.4, { damping: 6, stiffness: 450 }), withSpring(1, { damping: 9, stiffness: 240 }));
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }, 560);
      prev.current = count;
      return () => clearTimeout(t);
    }
    prev.current = count;
  }, [count, scale, pop]);

  const bar = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const badge = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  if (count <= 0) return null;
  return (
    <Animated.View style={[styles.wrap, bar]}>
      <Pressable onPress={() => router.push('/cart')} style={styles.cartBar} accessibilityRole="button" accessibilityLabel={`Ver mi pedido, ${count} productos, ${formatMXN(subtotal)}`}>
        <Animated.View style={[styles.cartCount, badge]}>
          <Icon name="bag" size={14} color={ink.onHoney} />
          <Text style={styles.cartCountText}>{count}</Text>
        </Animated.View>
        <Text style={styles.cartLabel}>Ver mi pedido</Text>
        <Odometer text={formatMXN(subtotal)} size={font.body} color={ink.white} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg },
  cartBar: { minHeight: 56, borderRadius: radius.md, backgroundColor: colors.brown, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg },
  cartCount: { minWidth: 44, height: 30, borderRadius: 15, backgroundColor: colors.honey, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, flexDirection: 'row', gap: 4 },
  cartCountText: { fontWeight: '800', color: colors.onHoney, fontSize: font.small },
  cartLabel: { flex: 1, color: colors.white, fontSize: font.body, fontWeight: '700', marginLeft: space.md },
});
