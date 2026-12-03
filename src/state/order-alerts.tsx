import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { isKitchenOrder } from '@/core/orders';
import { ALERT_REPEAT_MS, awaitingAccept, newOrderAlert, staffHearsNewOrders } from '@/core/new-orders';
import { useOrders } from './orders';
import { useSession } from './session';
import { usePersistedState } from './storage';

// Campanita corta (assets/sounds/new-order.wav).
const NEW_ORDER_SOUND = require('../../assets/sounds/new-order.wav');

type OrderAlerts = {
  /** ¿Esta persona recibe avisos? (cuenta de equipo con rol de dueño, encargado o cocina). */
  available: boolean;
  enabled: boolean;
  setEnabled: (on: boolean) => void;
  /** Mientras haya pedidos sin aceptar, el aviso vuelve a sonar cada 20 segundos. */
  repeat: boolean;
  setRepeat: (on: boolean) => void;
  /** Cuántos pedidos siguen sin aceptar. */
  pending: number;
  /** Suena una vez (también sirve para que el navegador permita el sonido en la tablet). */
  test: () => void;
};

const Ctx = createContext<OrderAlerts | null>(null);

/**
 * El reproductor vive en su propio componente: solo se monta ya en el dispositivo y solo para el equipo.
 * (La exportación web se arma en un servidor donde no existe `Audio`, y los clientes no necesitan el sonido.)
 */
function Speaker({ playRef }: { playRef: { current: () => void } }) {
  const player = useAudioPlayer(NEW_ORDER_SOUND);
  useEffect(() => {
    // Que suene aunque el teléfono esté en silencio (la cocina necesita oírlo).
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);
  useEffect(() => {
    playRef.current = () => {
      try {
        void player.seekTo(0);
        player.play();
      } catch {
        // sin sonido disponible: no pasa nada, el pedido igual aparece en la lista
      }
    };
    const ref = playRef;
    return () => {
      ref.current = () => {};
    };
  }, [player, playRef]);
  return null;
}

/**
 * Suena cuando entra un pedido nuevo ya pagado (o en efectivo) mientras la app está abierta con una cuenta de equipo.
 * No suena al abrir la app por los pedidos que ya estaban: la primera lista cargada solo se registra.
 */
export function OrderAlertsProvider({ children }: { children: ReactNode }) {
  const { staff } = useSession();
  const { staffOrders, staffLoaded, server } = useOrders();
  const [enabled, setEnabled] = usePersistedState<boolean>('tw:alert-sound', true);
  const [repeat, setRepeat] = usePersistedState<boolean>('tw:alert-repeat', true);
  const available = server && !!staff && staffHearsNewOrders(staff.role);
  const listening = available && staffLoaded;

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const playRef = useRef<() => void>(() => {});
  const test = useCallback(() => playRef.current(), []);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!listening) {
      seen.current = null;
      return;
    }
    const current = staffOrders.filter(isKitchenOrder);
    if (seen.current === null) {
      seen.current = new Set(current.map((o) => o.id));
      return;
    }
    const { freshIds, ring } = newOrderAlert(seen.current, current);
    for (const id of freshIds) seen.current.add(id);
    if (ring && enabled) test();
  }, [listening, staffOrders, enabled, test]);

  // Pedidos que nadie ha aceptado: mientras existan, el aviso se repite para que no se pase ninguno.
  const pending = useMemo(() => (listening ? awaitingAccept(staffOrders.filter(isKitchenOrder)) : 0), [listening, staffOrders]);
  const repeating = enabled && repeat && pending > 0;
  useEffect(() => {
    if (!repeating) return;
    const id = setInterval(test, ALERT_REPEAT_MS);
    return () => clearInterval(id);
  }, [repeating, test]);

  const value = useMemo(
    () => ({ available, enabled, setEnabled, repeat, setRepeat, pending, test }),
    [available, enabled, setEnabled, repeat, setRepeat, pending, test],
  );
  return (
    <Ctx.Provider value={value}>
      {mounted && available ? <Speaker playRef={playRef} /> : null}
      {children}
    </Ctx.Provider>
  );
}

export function useOrderAlerts(): OrderAlerts {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrderAlerts debe usarse dentro de OrderAlertsProvider');
  return v;
}
