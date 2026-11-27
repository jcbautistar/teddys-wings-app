import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text } from 'react-native';

import type { EmojiMotion } from '@/core/orders';

type Props = {
  emoji: string;
  motion: EmojiMotion;
  size?: number;
  /** Si es false el emoji se queda quieto (pasos anteriores o futuros). */
  active?: boolean;
};

const native = Platform.OS !== 'web';

/**
 * Emoji con movimiento corto y suave según el paso del pedido.
 * Respeta "Reducir movimiento" del teléfono.
 */
export function AnimatedEmoji({ emoji, motion, size = 28, active = true }: Props) {
  const [t] = useState(() => new Animated.Value(0));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduceMotion(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!active || reduceMotion || motion === 'none') {
      t.setValue(0);
      return;
    }
    const step = (to: number, duration: number, easing = Easing.inOut(Easing.quad)) =>
      Animated.timing(t, { toValue: to, duration, easing, useNativeDriver: native });

    let anim: Animated.CompositeAnimation;
    if (motion === 'cheer') {
      // Entra con un salto y luego late despacito.
      t.setValue(0);
      anim = Animated.sequence([
        Animated.spring(t, { toValue: 1, friction: 3, tension: 120, useNativeDriver: native }),
        Animated.loop(Animated.sequence([step(1.12, 700), step(1, 700)])),
      ]);
    } else {
      t.setValue(0);
      const period = motion === 'ride' ? 520 : motion === 'wiggle' ? 380 : 650;
      anim = Animated.loop(Animated.sequence([step(1, period), step(0, period)]));
    }
    anim.start();
    return () => anim.stop();
  }, [active, motion, reduceMotion, t]);

  const style = (() => {
    switch (motion) {
      case 'pop':
        return { transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] };
      case 'wiggle':
        return {
          transform: [
            { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '10deg'] }) },
            { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) },
          ],
        };
      case 'ride':
        return { transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-7, 7] }) }] };
      case 'bounce':
        return { transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }] };
      case 'cheer':
        return {
          transform: [
            { scale: t.interpolate({ inputRange: [0, 1, 1.12], outputRange: [0.4, 1, 1.12], extrapolate: 'clamp' }) },
          ],
        };
      default:
        return null;
    }
  })();

  return (
    <Animated.View style={[styles.box, { minWidth: size * (emoji.length > 3 ? 2.1 : 1.3) }, style]}>
      <Text style={{ fontSize: size, lineHeight: size * 1.25, textAlign: 'center' }} accessible={false}>
        {emoji}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: 'center', justifyContent: 'center' } });
