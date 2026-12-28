import { Stack } from 'expo-router';

import { ink, surface } from '@/ui/theme';

export const unstable_settings = { anchor: 'login' };

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: surface.paper } }}>
      {/* Aviso de privacidad: se puede leer antes de tener cuenta (y es el enlace público para las tiendas). */}
      <Stack.Screen
        name="privacidad"
        options={{
          headerShown: true,
          title: 'Aviso de privacidad',
          headerStyle: { backgroundColor: surface.paper },
          headerShadowVisible: false,
          headerTintColor: ink.brown,
          headerBackTitle: 'Atrás',
        }}
      />
    </Stack>
  );
}
