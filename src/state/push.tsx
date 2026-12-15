import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { PUSH_CHANNEL, isExpoPushToken, orderIdFromData } from '@/core/push';
import { useSession } from './session';
import { supabase } from './supabase';

// Con la app abierta también se muestra el aviso (arriba), sin sonido molesto.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

async function registerToken(): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(PUSH_CHANNEL, {
      name: 'Estado de tu pedido',
      importance: Notifications.AndroidImportance.HIGH,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  if (!isExpoPushToken(data)) return;
  await supabase.rpc('register_push_token', { p_token: data, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
}

/** Registra este teléfono para recibir avisos del pedido y abre el pedido al tocar el aviso. No pinta nada. */
export function PushRegistration() {
  const { user, isDemo, staff } = useSession();
  const router = useRouter();
  const enabled = !!user && !isDemo && !staff;

  useEffect(() => {
    if (!enabled) return;
    registerToken().catch(() => undefined); // si falla (sin red, sin permiso), se reintenta la próxima vez que abra la app
  }, [enabled, user?.id]);

  useEffect(() => {
    if (!enabled) return;
    const open = (data: unknown) => {
      const id = orderIdFromData(data);
      if (!id) return;
      try {
        router.push({ pathname: '/order/[id]', params: { id } });
      } catch {
        /* la navegación aún no está lista; el cliente puede abrir el pedido desde Pedidos */
      }
    };
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    void Notifications.getLastNotificationResponseAsync().then((r) => r && open(r.notification.request.content.data));
    return () => sub.remove();
  }, [enabled, router]);

  return null;
}
