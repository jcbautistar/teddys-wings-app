import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { SUPABASE } from '@/core/config';

// Al generar la versión web en el servidor no existe `window`: ahí no se guarda nada.
const isSSR = typeof window === 'undefined';
const storage = {
  getItem: (key: string) => (isSSR ? Promise.resolve(null) : AsyncStorage.getItem(key)),
  setItem: (key: string, value: string) => (isSSR ? Promise.resolve() : AsyncStorage.setItem(key, value)),
  removeItem: (key: string) => (isSSR ? Promise.resolve() : AsyncStorage.removeItem(key)),
};

/** Cliente único de Supabase. Solo usa la clave pública; la seguridad está en las reglas de la base. */
export const supabase = createClient(SUPABASE.url, SUPABASE.publishableKey, {
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// En el teléfono, la sesión solo se renueva sola mientras la app está abierta.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}
