import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Icon, type IconName } from '@/ui/Icon';
import { colors } from '@/ui/theme';

const ICON_BY_ROUTE: Record<string, IconName> = { index: 'home', menu: 'menu', orders: 'orders', rewards: 'star', account: 'account' };
const BAR_HEIGHT = 66;
export const TAB_BAR_HEIGHT = BAR_HEIGHT;

function Item({ label, icon, focused, onPress, onLongPress }: { label: string; icon: IconName; focused: boolean; onPress: () => void; onLongPress: () => void }) {
  const scale = useSharedValue(1);
  const lift = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    lift.value = withSpring(focused ? 1 : 0, { damping: 14, stiffness: 190 });
  }, [focused, lift]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }, { translateY: -3 * lift.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => (scale.value = withSpring(0.88, { damping: 12, stiffness: 300 }))}
      onPressOut={() => (scale.value = withSpring(1, { damping: 8, stiffness: 220 }))}
      style={styles.item}
    >
      <Animated.View style={[styles.itemInner, anim]}>
        <Icon name={icon} size={24} color={focused ? colors.brown : colors.textSoft} strokeWidth={focused ? 2.4 : 1.9} filled={false} />
        <Text style={[styles.label, { color: focused ? colors.brown : colors.textSoft, fontWeight: focused ? '800' : '600' }]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

/** Barra inferior: fondo crema translúcido, indicador dorado que se desliza con resorte y vibración corta al cambiar. */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const itemW = width / count;
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withSpring(state.index * itemW, { damping: 15, stiffness: 170, mass: 0.9 });
  }, [state.index, itemW, x]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={[styles.bar, { height: BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.indicatorWrap, { width: itemW }, indicator]}>
          <View style={styles.indicator} />
        </Animated.View>
      ) : null}
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const label = String(descriptors[route.key].options.title ?? route.name);
        return (
          <Item
            key={route.key}
            label={label}
            icon={ICON_BY_ROUTE[route.name] ?? 'home'}
            focused={focused}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                navigateToTab(route.key);
              }
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(248,247,242,0.94)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.cream,
    paddingTop: 6,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  itemInner: { alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontSize: 12 },
  indicatorWrap: { position: 'absolute', top: 0, left: 0, alignItems: 'center' },
  indicator: { width: 34, height: 4, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, backgroundColor: colors.honey },
});
