import { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function Digit({ digit, height, style }: { digit: number; height: number; style?: StyleProp<TextStyle> }) {
  const y = useSharedValue(-digit * height);
  useEffect(() => {
    y.value = withSpring(-digit * height, { damping: 16, stiffness: 150, mass: 0.8 });
  }, [digit, height, y]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <Animated.View style={anim}>
        {DIGITS.map((d) => (
          <Text key={d} style={[style, { height, lineHeight: height }]}>
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

/**
 * Texto con números que giran como odómetro (ej. "$1,234" o "178 pts"): solo cambian y ruedan las cifras que cambian.
 * El texto accesible es el valor completo, no cada dígito.
 */
export function Odometer({ text, size, style, color }: { text: string; size: number; style?: StyleProp<TextStyle>; color?: string }) {
  const height = Math.round(size * 1.3);
  const base: TextStyle = { fontSize: size, fontWeight: '900', color, fontVariant: ['tabular-nums'] };
  // Se alinea por la derecha: una cifra nueva al inicio no mueve a las demás.
  const chars = text.split('');
  return (
    <View style={styles.row} accessible accessibilityLabel={text} importantForAccessibility="yes">
      {chars.map((ch, i) => {
        const fromEnd = chars.length - i;
        return /\d/.test(ch) ? (
          <Digit key={`d${fromEnd}`} digit={Number(ch)} height={height} style={[base, style]} />
        ) : (
          <Text key={`c${fromEnd}`} style={[base, style, { height, lineHeight: height }]}>
            {ch}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'flex-start' } });
