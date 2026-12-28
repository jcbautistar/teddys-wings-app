import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import {
  REWARDS_CONFIG,
  REWARD_CATALOG,
  canRedeem,
  getReward,
  isRewardReady,
  pointsBalance,
  pointsForSubtotal,
  redeem,
  rewardFromRow,
  type PendingReward,
  type RewardRow,
} from '@/core/rewards';
import { SUPABASE, TEST_MODE } from '@/core/config';
import { ledgerFromRow, type LedgerRow } from '@/core/server-orders';
import type { LedgerEntry, Reward } from '@/core/types';

import { useLiveRefresh } from './realtime';
import { useSession } from './session';
import { usePersistedState } from './storage';
import { supabase } from './supabase';

/** Recompensa elegida lista para usarse en el siguiente pedido. */
export type ActiveReward = { reward: Reward; choice?: string };

type RewardsContext = {
  /** Recompensas vigentes (las define el dueño; en "Probar sin cuenta", el catálogo de ejemplo). */
  catalog: Reward[];
  catalogLoading: boolean;
  /** Puntos que se ganan por cada $10 de comida (lo define el dueño). */
  pointsPer10: number;
  /** Vuelve a pedir recompensas y puntos al servidor (el panel del dueño lo usa al guardar). */
  reloadCatalog: () => Promise<void>;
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
  /** Solo para pruebas. En cuenta real solo lo puede hacer el dueño (lo valida el servidor). */
  addTestPoints: (points: number) => void;
  canAddTestPoints: boolean;
};

const Ctx = createContext<RewardsContext | null>(null);

/**
 * Cuenta real: el saldo y los movimientos los lleva el servidor (los puntos se suman al pagar o entregar y se descuentan
 * al canjear, siempre desde el servidor, para que nadie pueda modificarlos). "Probar sin cuenta": todo en este teléfono.
 */
export function RewardsProvider({ children }: { children: ReactNode }) {
  const { user, staff, isDemo } = useSession();
  const uid = user?.id ?? 'anon';
  const server = !!user && !isDemo;
  const [localLedger, setLedger] = usePersistedState<LedgerEntry[]>(`tw:ledger:${uid}`, []);
  const [pending, setPending] = usePersistedState<PendingReward | null>(`tw:pending-reward:${uid}`, null);

  const [remoteLedger, setRemoteLedger] = useState<LedgerEntry[]>([]);
  const [remoteBalance, setRemoteBalance] = useState(0);
  const [seenUid, setSeenUid] = useState(uid);
  if (seenUid !== uid) {
    setSeenUid(uid);
    setRemoteLedger([]);
    setRemoteBalance(0);
  }

  const refresh = useCallback(async () => {
    if (!server) return;
    const [rows, bal] = await Promise.all([
      supabase.from('points_ledger').select('id, delta, reason, order_id, note, created_at').order('created_at', { ascending: false }).limit(100),
      supabase.rpc('my_points_balance'),
    ]);
    if (!rows.error && rows.data) setRemoteLedger(rows.data.map((r) => ledgerFromRow(r as LedgerRow)));
    if (!bal.error && typeof bal.data === 'number') setRemoteBalance(bal.data);
  }, [server]);
  useLiveRefresh({ channel: `points-${uid}`, table: 'points_ledger', filter: `user_id=eq.${uid}`, enabled: server, onChange: refresh });

  // Recompensas y puntos por compra: los define el dueño en el servidor (los ve cualquiera, incluso sin iniciar sesión).
  const [remoteCatalog, setRemoteCatalog] = useState<Reward[] | null>(null);
  const [remotePer10, setRemotePer10] = useState<number | null>(null);
  const loadCatalog = useCallback(async () => {
    if (isDemo) return;
    const [rows, setting] = await Promise.all([
      supabase
        .from('rewards')
        .select('id, name, points, value, choice_label, choices, image_path, active, sort')
        .eq('active', true)
        .order('points') // siempre de la más barata a la más cara
        .order('name'),
      supabase.from('app_settings').select('value').eq('key', 'points_per_10').maybeSingle(),
    ]);
    if (!rows.error && rows.data) setRemoteCatalog(rows.data.map((r) => rewardFromRow(r as RewardRow, SUPABASE.url)));
    const v = setting.data?.value;
    if (!setting.error && typeof v === 'number' && v >= 1) setRemotePer10(v);
  }, [isDemo]);
  useLiveRefresh({ channel: 'rewards-catalog', table: 'rewards', enabled: !isDemo, onChange: loadCatalog });
  const catalog = useMemo(() => remoteCatalog ?? (isDemo ? REWARD_CATALOG : []), [remoteCatalog, isDemo]);
  const catalogLoading = !isDemo && remoteCatalog === null;
  const pointsPer10 = isDemo ? REWARDS_CONFIG.pointsPer10 : (remotePer10 ?? REWARDS_CONFIG.pointsPer10);

  const ledger = server ? remoteLedger : localLedger;
  const balance = server ? remoteBalance : pointsBalance(localLedger);

  // Solo vale la recompensa si existe, está completa y todavía alcanzan los puntos.
  const activeReward = useMemo<ActiveReward | null>(() => {
    if (!pending) return null;
    const reward = getReward(pending.rewardId, catalog);
    if (!reward || !isRewardReady(reward, pending.choice) || !canRedeem(balance, reward)) return null;
    return { reward, choice: pending.choice };
  }, [pending, balance, catalog]);

  const entry = (delta: number, reason: LedgerEntry['reason'], extra: Partial<LedgerEntry> = {}): LedgerEntry => ({
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    delta,
    reason,
    ...extra,
  });

  const earnFromOrder = useCallback(
    (subtotal: number, orderId: string) => {
      const pts = pointsForSubtotal(subtotal, pointsPer10);
      // En cuenta real los puntos los abona el servidor.
      if (!server && pts > 0) setLedger((prev) => [entry(pts, 'purchase', { orderId }), ...prev]);
      return pts;
    },
    [server, setLedger, pointsPer10],
  );

  const selectReward = useCallback(
    (rewardId: string, choice?: string) => {
      const reward = getReward(rewardId, catalog);
      if (!reward || !canRedeem(balance, reward) || !isRewardReady(reward, choice)) return false;
      setPending({ rewardId, choice });
      return true;
    },
    [balance, setPending, catalog],
  );

  const clearReward = useCallback(() => setPending(null), [setPending]);

  const redeemActive = useCallback(
    (orderId: string): ActiveReward | null => {
      if (!activeReward) return null;
      // En cuenta real el servidor descuenta los puntos (al crear el pedido, o al confirmarse el pago con tarjeta); aquí solo se limpia la recompensa elegida.
      if (!server) {
        setLedger((prev) => {
          try {
            return redeem(prev, activeReward.reward, new Date(), orderId);
          } catch {
            return prev; // sin puntos suficientes: no se descuenta nada
          }
        });
      }
      setPending(null);
      if (server) void refresh();
      return activeReward;
    },
    [activeReward, server, setLedger, setPending, refresh],
  );

  const addTestPoints = useCallback(
    (points: number) => {
      if (!server) {
        setLedger((prev) => [entry(points, 'adjust', { note: 'Puntos de prueba' }), ...prev]);
        return;
      }
      void supabase
        .rpc('owner_adjust_points', { p_user: uid, p_delta: points, p_note: 'Puntos de prueba' })
        .then(() => refresh());
    },
    [server, uid, setLedger, refresh],
  );
  const canAddTestPoints = TEST_MODE && (!server || staff?.role === 'owner');

  const value = useMemo(
    () => ({
      catalog,
      catalogLoading,
      pointsPer10,
      reloadCatalog: loadCatalog,
      ledger,
      balance,
      earnFromOrder,
      activeReward,
      selectReward,
      clearReward,
      redeemActive,
      addTestPoints,
      canAddTestPoints,
    }),
    [catalog, catalogLoading, pointsPer10, loadCatalog, ledger, balance, earnFromOrder, activeReward, selectReward, clearReward, redeemActive, addTestPoints, canAddTestPoints],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRewards(): RewardsContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRewards debe usarse dentro de RewardsProvider');
  return v;
}
