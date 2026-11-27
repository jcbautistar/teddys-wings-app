import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import {
  canRedeem,
  getReward,
  isRewardReady,
  pointsBalance,
  pointsForSubtotal,
  redeem,
  type PendingReward,
} from '@/core/rewards';
import type { LedgerEntry, Reward } from '@/core/types';

import { useSession } from './session';
import { usePersistedState } from './storage';

/** Recompensa elegida lista para usarse en el siguiente pedido. */
export type ActiveReward = { reward: Reward; choice?: string };

type RewardsContext = {
  ledger: LedgerEntry[];
  balance: number;
  /** Suma los puntos de un pedido pagado. Se usará al terminar el pago. */
  earnFromOrder: (subtotal: number, orderId: string) => number;
  /** Recompensa que el cliente eligió y se aplicará (gratis) al pagar su siguiente pedido. */
  activeReward: ActiveReward | null;
  selectReward: (rewardId: string, choice?: string) => boolean;
  clearReward: () => void;
  /** Descuenta los puntos de la recompensa activa. Se llama cuando el pago se aprueba. */
  redeemActive: (orderId: string) => ActiveReward | null;
  /** Solo para pruebas. */
  addTestPoints: (points: number) => void;
};

const Ctx = createContext<RewardsContext | null>(null);

/**
 * MODO DE PRUEBA: los puntos se guardan en el teléfono. En producción el
 * saldo lo calcula el servidor, para que nadie pueda modificarlo.
 */
export function RewardsProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const uid = user?.id ?? 'anon';
  const [ledger, setLedger] = usePersistedState<LedgerEntry[]>(`tw:ledger:${uid}`, []);
  const [pending, setPending] = usePersistedState<PendingReward | null>(`tw:pending-reward:${uid}`, null);

  const balance = pointsBalance(ledger);

  // Solo vale la recompensa si existe, está completa y todavía alcanzan los puntos.
  const activeReward = useMemo<ActiveReward | null>(() => {
    if (!pending) return null;
    const reward = getReward(pending.rewardId);
    if (!reward || !isRewardReady(reward, pending.choice) || !canRedeem(balance, reward)) return null;
    return { reward, choice: pending.choice };
  }, [pending, balance]);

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

  const selectReward = useCallback(
    (rewardId: string, choice?: string) => {
      const reward = getReward(rewardId);
      if (!reward || !canRedeem(balance, reward) || !isRewardReady(reward, choice)) return false;
      setPending({ rewardId, choice });
      return true;
    },
    [balance, setPending],
  );

  const clearReward = useCallback(() => setPending(null), [setPending]);

  const redeemActive = useCallback(
    (orderId: string): ActiveReward | null => {
      if (!activeReward) return null;
      setLedger((prev) => {
        try {
          return redeem(prev, activeReward.reward, new Date(), orderId);
        } catch {
          return prev; // sin puntos suficientes: no se descuenta nada
        }
      });
      setPending(null);
      return activeReward;
    },
    [activeReward, setLedger, setPending],
  );

  const addTestPoints = useCallback(
    (points: number) => setLedger((prev) => [entry(points, 'adjust', { note: 'Puntos de prueba' }), ...prev]),
    [setLedger],
  );

  const value = useMemo(
    () => ({ ledger, balance, earnFromOrder, activeReward, selectReward, clearReward, redeemActive, addTestPoints }),
    [ledger, balance, earnFromOrder, activeReward, selectReward, clearReward, redeemActive, addTestPoints],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRewards(): RewardsContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRewards debe usarse dentro de RewardsProvider');
  return v;
}
