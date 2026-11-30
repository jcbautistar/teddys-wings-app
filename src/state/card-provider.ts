import { useEffect, useState } from 'react';

import { TEST_MODE } from '@/core/config';

import { supabase } from './supabase';

/** Quién cobra las tarjetas: 'simulated' (pruebas) o 'mercadopago' (cobro real). Lo decide el servidor (`app_settings.card_provider`). */
export type CardProvider = 'simulated' | 'mercadopago';

/**
 * Lee del servidor cómo se cobra la tarjeta. Devuelve `null` mientras carga. Sin cuenta real ("Probar sin cuenta")
 * siempre es simulada. Si no se puede leer, se usa lo más seguro según el modo de prueba de la app.
 */
export function useCardProvider(server: boolean): CardProvider | null {
  const [provider, setProvider] = useState<CardProvider | null>(null);

  useEffect(() => {
    if (!server) return;
    let alive = true;
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'card_provider')
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error || !data) setProvider(TEST_MODE ? 'simulated' : 'mercadopago');
        else setProvider(data.value === 'mercadopago' ? 'mercadopago' : 'simulated');
      });
    return () => {
      alive = false;
    };
  }, [server]);

  return server ? provider : 'simulated';
}
