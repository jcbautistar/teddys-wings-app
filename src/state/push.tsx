import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { PUSH_CHANNEL, STAFF_CHANNEL, STAFF_SOUND, isExpoPushToken, orderIdFromData, staffTabFromData } from '@/core/push';
import { useSession } from './session';
import { supabase } from './supabase';

// Con la app abierta también se muestra el aviso (arriba). A la cocina ya le suena la campana de la app; al repartidor le suena el aviso.
Notifications.setNotificationHandler({
  handleNotification: async (n) => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: staffTabFromData(n.request.content.data) === 'deliveries',
    shouldSetBadge: false,
  }),
});

const canPush = () => Platform.OS !== 'web' && Device.isDevice;

async function registerToken(staff: boolean): Promise<void> {
  if (!canPush()) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(PUSH_CHANNEL, {
      name: 'Estado de tu pedido',
      importance: Notifications.AndroidImportance.HIGH,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    if (staff) {
      await Notifications.setNotificationChannelAsync(STAFF_CHANNEL, {
        name: 'Pedidos nuevos (equipo)',
        importance: Notifications.AndroidImportance.MAX,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        sound: STAFF_SOUND,
        vibrationPattern: [0, 400, 200, 400, 200, 400],
      });
    }
  }
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  if (!isExpoPushToken(data)) return;
  await supabase.rpc(staff ? 'register_staff_push_token' : 'register_push_token', { p_token: data, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
}

/**
 * Registra este teléfono para recibir avisos: al cliente, cómo va su pedido; al equipo, los pedidos nuevos (aunque esté bloqueado o
 * en otra app). Al tocar el aviso abre lo que toca. No pinta nada.
 */
export function PushRegistration() {
  const { user, isDemo, staff } = useSession();
  const router = useRouter();
  const enabled = !!user && !isDemo;
  const isStaff = !!staff;

  useEffect(() => {
    if (!enabled) return;
    registerToken(isStaff).catch(() => undefined); // si falla (sin red, sin permiso), se reintenta la próxima vez que abra la app
  }, [enabled, isStaff, user?.id]);

  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const open = (r: Notifications.NotificationResponse) => {
      const key = `${r.notification.request.identifier}:${r.notification.date}`;
      if (handled.current === key) return;
      const data = r.notification.request.content.data;
      const tab = staffTabFromData(data);
      if (tab && !isStaff) return; // todavía no se sabe que es del equipo: se abre en cuanto cargue su rol
      const id = orderIdFromData(data);
      if (!tab && !id) return;
      try {
        if (tab) router.navigate({ pathname: '/staff', params: { tab, n: String(Date.now()) } });
        else if (id) router.push({ pathname: '/order/[id]', params: { id } });
        handled.current = key;
      } catch {
        /* la navegación aún no está lista; se puede abrir desde la app */
      }
    };
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    if (Platform.OS !== 'web') void Notifications.getLastNotificationResponseAsync().then((r) => r && open(r));
    return () => sub.remove();
  }, [enabled, isStaff, router]);

  return null;
}

/** ¿Este teléfono o tablet puede recibir avisos? Se vuelve a revisar al regresar de los ajustes. */
export function usePushHealth(): { state: 'ok' | 'off' | 'none'; fix: () => void } {
  const { user, isDemo, staff } = useSession();
  const [state, setState] = useState<'ok' | 'off' | 'none'>('none');
  const enabled = canPush() && !!user && !isDemo && !!staff;
  const check = useCallback(async () => {
    try {
      setState((await Notifications.getPermissionsAsync()).granted ? 'ok' : 'off');
    } catch {
      setState('none');
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      void check();
      registerToken(true).catch(() => undefined);
    });
    return () => sub.remove();
  }, [enabled, check]);
  const fix = () => {
    void (async () => {
      const p = await Notifications.getPermissionsAsync();
      if (p.canAskAgain) await registerToken(true).catch(() => undefined);
      else await Linking.openSettings();
      await check();
    })();
  };
  return { state: enabled ? state : 'none', fix };
}
