import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CartProvider } from '@/state/cart';
import { RewardsProvider } from '@/state/rewards';
import { SessionProvider, useSession } from '@/state/session';
import { Logo } from '@/ui/components';
import { colors } from '@/ui/theme';

function Navigation() {
  const { user, ready } = useSession();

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
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="product/[id]" options={{ ...header, title: '' }} />
        <Stack.Screen name="cart" options={{ ...header, title: 'Tu pedido' }} />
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
      <SessionProvider>
        <CartProvider>
          <RewardsProvider>
            <Navigation />
          </RewardsProvider>
        </CartProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
