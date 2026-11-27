import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { toggleKey } from '@/core/availability';

import { usePersistedState } from './storage';

type AvailabilityContext = {
  /** Llaves agotadas (ver core/availability.ts). */
  soldOut: readonly string[];
  isSoldOut: (key: string) => boolean;
  toggle: (key: string) => void;
  clearAll: () => void;
};

const Ctx = createContext<AvailabilityContext | null>(null);

/**
 * MODO DE PRUEBA: lo agotado se guarda solo en este teléfono. Con el servidor será una tabla
 * compartida (Supabase en tiempo real): el equipo marca "agotado" y TODOS los clientes lo ven al instante.
 */
export function AvailabilityProvider({ children }: { children: ReactNode }) {
  const [soldOut, setSoldOut] = usePersistedState<string[]>('tw:soldout', []);

  const toggle = useCallback((key: string) => setSoldOut((prev) => toggleKey(prev, key)), [setSoldOut]);
  const clearAll = useCallback(() => setSoldOut([]), [setSoldOut]);
  const isSoldOut = useCallback((key: string) => soldOut.includes(key), [soldOut]);

  const value = useMemo(() => ({ soldOut, isSoldOut, toggle, clearAll }), [soldOut, isSoldOut, toggle, clearAll]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAvailability(): AvailabilityContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAvailability debe usarse dentro de AvailabilityProvider');
  return v;
}
