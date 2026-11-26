import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { pointsBalance, pointsForSubtotal } from '@/core/rewards';
import type { LedgerEntry } from '@/core/types';

import { useSession } from './session';
import { usePersistedState } from './storage';

type RewardsContext = {
  ledger: LedgerEntry[];
  balance: number;
  /** Suma los puntos de un pedido pagado. Se usará al terminar el pago. */
  earnFromOrder: (subtotal: number, orderId: string) => number;
  /** Solo para pruebas en desarrollo. */
  addTestPoints: (points: number) => void;
};

const Ctx = createContext<RewardsContext | null>(null);

/**
 * MODO DE PRUEBA: los puntos se guardan en el teléfono. En producción el
 * saldo lo calcula el servidor, para que nadie pueda modificarlo.
 */
export function RewardsProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const [ledger, setLedger] = usePersistedState<LedgerEntry[]>(`tw:ledger:${user?.id ?? 'anon'}`, []);

  const entry = (delta: number, reason: LedgerEntry['reason'], extra: Partial<LedgerEntry> = {}): LedgerEntry => ({
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    delta,
    reason,
    ...extra,
  });

  const earnFromOrder = useCallback(
    (subtotal: number, orderId: string) => {
      const pts = pointsForSubtotal(subtotal);
      if (pts > 0) setLedger((prev) => [entry(pts, 'purchase', { orderId }), ...prev]);
      return pts;
    },
    [setLedger],
  );

  const addTestPoints = useCallback(
    (points: number) => setLedger((prev) => [entry(points, 'adjust', { note: 'Puntos de prueba' }), ...prev]),
    [setLedger],
  );

  const value = useMemo(
    () => ({ ledger, balance: pointsBalance(ledger), earnFromOrder, addTestPoints }),
    [ledger, earnFromOrder, addTestPoints],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRewards(): RewardsContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRewards debe usarse dentro de RewardsProvider');
  return v;
}
