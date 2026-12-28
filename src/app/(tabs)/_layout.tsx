import { Tabs, useSegments } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { trackedOrders } from '@/core/progress';
import { useOrders } from '@/state/orders';
import { OrderTracker, TRACKER_HEIGHT } from '@/ui/OrderTracker';
import { TAB_BAR_HEIGHT, TabBar } from '@/ui/TabBar';
import { surface } from '@/ui/theme';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { orders } = useOrders();
  const segments = useSegments() as string[];
  const tracked = trackedOrders(orders);
  // La barra de progreso no se muestra dentro de "Pedidos": ahí ya se ve la lista completa.
  // En Inicio ya hay un banner de pedido en curso arriba; en Pedidos, la lista completa.
  const onHome = !['menu', 'orders', 'rewards', 'account'].some((x) => segments.includes(x));
  const showTracker = tracked.length > 0 && !segments.includes('orders') && !onHome;
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: surface.paper, paddingBottom: showTracker ? TRACKER_HEIGHT : 0 },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Inicio' }} />
        <Tabs.Screen name="menu" options={{ title: 'Menú' }} />
        <Tabs.Screen name="orders" options={{ title: 'Pedidos' }} />
        <Tabs.Screen name="rewards" options={{ title: 'Puntos' }} />
        <Tabs.Screen name="account" options={{ title: 'Mi cuenta' }} />
      </Tabs>
      {showTracker ? <OrderTracker orders={tracked} bottom={TAB_BAR_HEIGHT + insets.bottom} /> : null}
    </View>
  );
}
