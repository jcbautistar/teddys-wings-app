import { useEffect, useId, useRef } from 'react';

import { supabase } from './supabase';

/**
 * Avisa cada vez que algo cambia en una tabla (Supabase Realtime). No trae datos: `onChange` solo sirve para que la
 * pantalla vuelva a pedir lo que necesita (las reglas de seguridad de la base deciden qué ve cada quien).
 * Además vuelve a pedir cada `pollMs` por si la conexión en vivo se cae (mala señal).
 */
export function useLiveRefresh(opts: {
  channel: string;
  table: string;
  /** Ej.: "customer_id=eq.<id>". Sin filtro = todos los cambios que esa persona tenga permiso de ver. */
  filter?: string;
  enabled: boolean;
  onChange: () => void;
  pollMs?: number;
}) {
  const { channel, table, filter, enabled, pollMs = 30_000 } = opts;
  // Dos pantallas pueden pedir el mismo canal a la vez (p. ej. agotados en la app y en modo equipo). Con el mismo nombre,
  // Supabase devuelve el canal ya suscrito y falla al agregarle el aviso: la pantalla se quedaba en blanco.
  const instance = useId();
  const latest = useRef(opts.onChange);
  useEffect(() => {
    latest.current = opts.onChange;
  });

  useEffect(() => {
    if (!enabled) return;
    latest.current();
    const live = supabase
      .channel(`${channel}:${instance}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => latest.current())
      .subscribe();
    const timer = setInterval(() => latest.current(), pollMs);
    return () => {
      clearInterval(timer);
      void supabase.removeChannel(live);
    };
  }, [channel, instance, table, filter, enabled, pollMs]);
}
