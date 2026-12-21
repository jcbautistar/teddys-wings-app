import * as Haptics from 'expo-haptics';
import { useEffect, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, Easing } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

/** Botón que se hunde un poquito al tocarlo y rebota al soltarlo (con vibración muy leve). */
export function Bounce({ children, style, haptic = false, ...rest }: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle>; haptic?: boolean }) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      {...rest}
      onPressIn={(e) => {
        scale.value = withSpring(0.94, { damping: 14, stiffness: 400 });
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 6, stiffness: 260 });
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic && Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
        rest.onPress?.(e);
      }}
    >
      <Animated.View style={[style, anim]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Entra con un resorte suave (sube y crece un poco). */
export function SpringIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withSpring(1, { damping: 13, stiffness: 120, mass: 0.9 }));
  }, [delay, t]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, t.value * 1.6), transform: [{ translateY: (1 - t.value) * 18 }, { scale: 0.92 + 0.08 * t.value }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/** Barra de progreso que se llena al abrir la pantalla. */
export function AnimatedFill({ pct, height = 12, color, track, delay = 150 }: { pct: number; height?: number; color: string; track: string; delay?: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withDelay(delay, withTiming(pct, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [pct, delay, w]);
  const anim = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <Animated.View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, anim]} />
    </Animated.View>
  );
}

/** Líneas de mapa muy suaves (calles curvas) para dar textura al encabezado oscuro. */
export function MapLines({ color = '#ECC077', opacity = 0.1 }: { color?: string; opacity?: number }) {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" pointerEvents="none">
      <Path d="M-10 40 C 80 10, 140 90, 230 60 S 360 20, 420 70" stroke={color} strokeOpacity={opacity} strokeWidth={1.2} fill="none" />
      <Path d="M-10 110 C 60 140, 150 60, 240 120 S 340 170, 420 130" stroke={color} strokeOpacity={opacity} strokeWidth={1.2} fill="none" />
      <Path d="M-10 190 C 90 160, 170 220, 260 180 S 370 150, 420 200" stroke={color} strokeOpacity={opacity} strokeWidth={1.2} fill="none" />
      <Path d="M70 -10 C 90 50, 40 100, 80 160 S 120 210, 100 240" stroke={color} strokeOpacity={opacity * 0.8} strokeWidth={1} fill="none" />
      <Path d="M250 -10 C 230 40, 290 90, 260 150 S 300 210, 330 240" stroke={color} strokeOpacity={opacity * 0.8} strokeWidth={1} fill="none" />
      <Path d="M340 -10 C 330 60, 380 100, 350 170" stroke={color} strokeOpacity={opacity * 0.6} strokeWidth={1} fill="none" />
    </Svg>
  );
}
