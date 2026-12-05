import { Tabs, useSegments } from 'expo-router';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { trackedOrders } from '@/core/progress';
import { useOrders } from '@/state/orders';
import { OrderTracker, TRACKER_HEIGHT } from '@/ui/OrderTracker';
import { colors } from '@/ui/theme';

const icon = (glyph: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>;
  };

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { orders } = useOrders();
  const segments = useSegments() as string[];
  const tracked = trackedOrders(orders);
  // La barra de progreso no se muestra dentro de "Pedidos": ahí ya se ve la lista completa.
  const showTracker = tracked.length > 0 && !segments.includes('orders');
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.paper, paddingBottom: showTracker ? TRACKER_HEIGHT : 0 },
          tabBarActiveTintColor: colors.brown,
          tabBarInactiveTintColor: colors.textSoft,
          tabBarStyle: {
            backgroundColor: colors.paper,
            borderTopColor: colors.cream,
            height: 66 + insets.bottom,
            paddingTop: 6,
            paddingBottom: insets.bottom + 6,
          },
          tabBarLabelStyle: { fontSize: 13, fontWeight: '700' },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Inicio', tabBarIcon: icon('🏠') }} />
        <Tabs.Screen name="menu" options={{ title: 'Menú', tabBarIcon: icon('🍔') }} />
        <Tabs.Screen name="orders" options={{ title: 'Pedidos', tabBarIcon: icon('🧾') }} />
        <Tabs.Screen name="rewards" options={{ title: 'Puntos', tabBarIcon: icon('⭐') }} />
        <Tabs.Screen name="account" options={{ title: 'Mi cuenta', tabBarIcon: icon('👤') }} />
      </Tabs>
      {showTracker ? <OrderTracker orders={tracked} bottom={66 + insets.bottom} /> : null}
    </View>
  );
}
