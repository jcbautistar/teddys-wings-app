import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TEST_MODE } from '@/core/config';
import { AvailabilityProvider } from '@/state/availability';
import { BranchProvider } from '@/state/branch';
import { CartProvider } from '@/state/cart';
import { CheckoutProvider } from '@/state/checkout';
import { OrdersProvider } from '@/state/orders';
import { RewardsProvider } from '@/state/rewards';
import { SessionProvider, useSession } from '@/state/session';
import { Logo } from '@/ui/components';
import { colors } from '@/ui/theme';

function Navigation() {
  const { user, ready, needsProfile } = useSession();

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
        <Logo size={140} />
      </View>
    );
  }

  const header = {
    headerShown: true,
    headerStyle: { backgroundColor: colors.paper },
    headerShadowVisible: false,
    headerTintColor: colors.brown,
    headerBackTitle: 'Atrás',
  } as const;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
      <Stack.Protected guard={!!user && !needsProfile}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="product/[id]" options={{ ...header, title: '' }} />
        <Stack.Screen name="cart" options={{ ...header, title: 'Tu pedido' }} />
        <Stack.Screen name="checkout" options={{ ...header, title: 'Finalizar pedido' }} />
        <Stack.Screen name="payment" options={{ ...header, title: 'Pago' }} />
        <Stack.Screen name="order/[id]" options={{ ...header, title: 'Estado del pedido' }} />
        <Stack.Screen name="branch" options={{ ...header, title: 'Elige tu sucursal' }} />
      </Stack.Protected>
      {/* Modo equipo: por ahora solo en modo de prueba. Con el servidor entrará solo personal con cuenta de equipo. */}
      <Stack.Protected guard={!!user && !needsProfile && TEST_MODE}>
        <Stack.Screen name="staff" options={{ ...header, title: 'Modo equipo' }} />
      </Stack.Protected>
      {/* Primera vez: falta su nombre y celular. */}
      <Stack.Protected guard={!!user && needsProfile}>
        <Stack.Screen name="complete-profile" />
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AvailabilityProvider>
        <SessionProvider>
          <BranchProvider>
            <CartProvider>
              <RewardsProvider>
                <OrdersProvider>
                  <CheckoutProvider>
                    <Navigation />
                  </CheckoutProvider>
                </OrdersProvider>
              </RewardsProvider>
            </CartProvider>
          </BranchProvider>
        </SessionProvider>
      </AvailabilityProvider>
    </SafeAreaProvider>
  );
}
