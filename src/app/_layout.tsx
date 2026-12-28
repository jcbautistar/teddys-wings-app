import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { TEST_MODE } from "@/core/config";
import { AvailabilityProvider } from "@/state/availability";
import { BranchProvider } from "@/state/branch";
import { WorkBranchProvider } from "@/state/work-branch";
import { FlyToBagProvider } from "@/ui/FlyToBag";
import { CartProvider } from "@/state/cart";
import { CheckoutProvider } from "@/state/checkout";
import { MenuProvider } from "@/state/menu";
import { OrderAlertsProvider } from "@/state/order-alerts";
import { OrdersProvider } from "@/state/orders";
import { PushRegistration } from "@/state/push";
import { RewardsProvider } from "@/state/rewards";
import { SessionProvider, useSession } from "@/state/session";
import { Logo } from "@/ui/components";
import { ink, surface } from "@/ui/theme";
import { useTheme } from "@/ui/use-theme";

function Navigation() {
  const { user, ready, needsProfile, staff, isDemo } = useSession();
  // Modo equipo: personal con cuenta de equipo (rol en el servidor) y, en modo de prueba, quien entra sin cuenta.
  const canStaff = !!staff || (TEST_MODE && isDemo);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: surface.cream,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Logo size={140} />
      </View>
    );
  }

  const header = {
    headerShown: true,
    headerStyle: { backgroundColor: surface.paper },
    headerShadowVisible: false,
    headerTintColor: ink.brown,
    headerBackTitle: "Atrás",
  } as const;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: surface.paper },
      }}
    >
      {/* Ver el menú, armar el pedido y leer el aviso de privacidad no requiere cuenta (App Store 5.1.1v). */}
      <Stack.Protected guard={!needsProfile}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="product/[id]" options={{ ...header, title: "" }} />
        <Stack.Screen name="cart" options={{ ...header, title: "Tu pedido" }} />
        <Stack.Screen
          name="branch"
          options={{ ...header, title: "Elige tu sucursal" }}
        />
        <Stack.Screen
          name="aviso-privacidad"
          options={{ ...header, title: "Aviso de privacidad" }}
        />
      </Stack.Protected>
      {/* Hacer el pedido y todo lo de la cuenta sí necesita sesión. */}
      <Stack.Protected guard={!!user && !needsProfile}>
        <Stack.Screen
          name="checkout"
          options={{ ...header, title: "Finalizar pedido" }}
        />
        <Stack.Screen name="payment" options={{ ...header, title: "Pago" }} />
        <Stack.Screen
          name="order/[id]"
          options={{ ...header, title: "Estado del pedido" }}
        />
        <Stack.Screen
          name="tarjeta"
          options={{ ...header, title: "Mi tarjeta" }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!!user && !needsProfile && canStaff}>
        <Stack.Screen
          name="staff"
          options={{ ...header, title: "Modo equipo" }}
        />
        <Stack.Screen
          name="escanear"
          options={{ ...header, title: "Venta en mesa" }}
        />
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
  // Al cambiar el tema del teléfono se vuelven a dibujar las pantallas; la sesión, el carrito y el pedido en curso quedan arriba.
  const theme = useTheme();
  return (
    <SafeAreaProvider>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <FlyToBagProvider>
        <SessionProvider>
          <WorkBranchProvider>
            <BranchProvider>
              <MenuProvider>
                <AvailabilityProvider>
                  <CartProvider>
                    <RewardsProvider>
                      <OrdersProvider>
                        <OrderAlertsProvider>
                          <CheckoutProvider>
                            <PushRegistration />
                            <Navigation key={theme} />
                          </CheckoutProvider>
                        </OrderAlertsProvider>
                      </OrdersProvider>
                    </RewardsProvider>
                  </CartProvider>
                </AvailabilityProvider>
              </MenuProvider>
            </BranchProvider>
          </WorkBranchProvider>
        </SessionProvider>
      </FlyToBagProvider>
    </SafeAreaProvider>
  );
}
