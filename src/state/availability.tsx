import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { toggleKey } from '@/core/availability';
import { PRODUCTS } from '@/core/menu-data';
import { parsePieceStock, soldOutByStock, type PieceKind, type PieceStock } from '@/core/piece-stock';

import { useBranch } from './branch';
import { useMenu } from './menu';
import { useLiveRefresh } from './realtime';
import { useSession } from './session';
import { usePersistedState } from './storage';
import { supabase } from './supabase';

type AvailabilityContext = {
  /** Llaves agotadas en la sucursal elegida (ver core/availability.ts): lo que marcó el equipo + lo que se acabó por piezas. */
  soldOut: readonly string[];
  /** Solo lo que marcó el equipo a mano. */
  manual: readonly string[];
  /** Piezas de alitas y boneless que quedan. Sin número = no se está contando. */
  stock: PieceStock;
  setStock: (kind: PieceKind, pieces: number | null) => Promise<boolean>;
  adjustStock: (kind: PieceKind, delta: number) => Promise<boolean>;
  isSoldOut: (key: string) => boolean;
  toggle: (key: string) => void;
  clearAll: () => void;
  /** Si el servidor no dejó guardar el último cambio (sin internet o sin permiso). */
  error: string | null;
};

const Ctx = createContext<AvailabilityContext | null>(null);

const SAVE_ERROR = 'No pudimos guardar el cambio. Revisa tu internet o que tu cuenta sea de equipo de esta sucursal.';

/**
 * Cuenta real: lo agotado es una tabla compartida en el servidor, POR SUCURSAL. El equipo marca "agotado" y TODOS los
 * clientes de esa sucursal lo ven al instante. "Probar sin cuenta": se guarda solo en este teléfono.
 */
export function AvailabilityProvider({ children, branchId: forcedBranch }: { children: ReactNode; branchId?: string }) {
  const { user, isDemo } = useSession();
  const { branch } = useBranch();
  const server = !!user && !isDemo;
  const branchId = forcedBranch ?? branch.id;

  const [local, setLocal] = usePersistedState<string[]>('tw:soldout', []);
  const [remote, setRemote] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [stock, setStockState] = useState<PieceStock>({});
  const { version: menuVersion } = useMenu();

  const [seen, setSeen] = useState(branchId);
  if (seen !== branchId) {
    setSeen(branchId);
    setRemote([]);
    setStockState({});
    setError(null);
  }

  const refresh = useCallback(async () => {
    if (!server) return;
    const { data, error: err } = await supabase.from('sold_out').select('item_key').eq('branch_id', branchId);
    if (!err && data) setRemote(data.map((r) => r.item_key as string));
  }, [server, branchId]);
  useLiveRefresh({ channel: `soldout-${branchId}`, table: 'sold_out', filter: `branch_id=eq.${branchId}`, enabled: server, onChange: refresh, pollMs: 20_000 });

  const refreshStock = useCallback(async () => {
    if (!server) return;
    const { data, error: err } = await supabase.from('piece_stock').select('kind, pieces').eq('branch_id', branchId);
    if (!err && data) setStockState(parsePieceStock(data));
  }, [server, branchId]);
  useLiveRefresh({ channel: `stock-${branchId}`, table: 'piece_stock', filter: `branch_id=eq.${branchId}`, enabled: server, onChange: () => void refreshStock(), pollMs: 20_000 });

  const callStock = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      try {
        const { data, error: err } = await supabase.rpc(fn, { p_branch: branchId, ...args });
        await refreshStock();
        return !err && data === 'ok';
      } catch {
        return false;
      }
    },
    [branchId, refreshStock],
  );
  const setStock = useCallback((kind: PieceKind, pieces: number | null) => callStock('staff_set_stock', { p_kind: kind, p_pieces: pieces }), [callStock]);
  const adjustStock = useCallback((kind: PieceKind, delta: number) => callStock('staff_adjust_stock', { p_kind: kind, p_delta: delta }), [callStock]);

  const manual = server ? remote : local;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const soldOut = useMemo(() => [...new Set([...manual, ...soldOutByStock(stock, PRODUCTS)])], [manual, stock, menuVersion]);

  const toggle = useCallback(
    (key: string) => {
      if (!server) {
        setLocal((prev) => toggleKey(prev, key));
        return;
      }
      const wasOut = remote.includes(key);
      setRemote((prev) => toggleKey(prev, key)); // se ve al instante; si el servidor lo rechaza, se regresa
      setError(null);
      const done = wasOut
        ? supabase.from('sold_out').delete().eq('branch_id', branchId).eq('item_key', key)
        : supabase.from('sold_out').insert({ branch_id: branchId, item_key: key });
      void done.then(({ error: err }) => {
        if (err) setError(SAVE_ERROR);
        return refresh();
      });
    },
    [server, remote, branchId, setLocal, refresh],
  );

  const clearAll = useCallback(() => {
    if (!server) {
      setLocal([]);
      return;
    }
    setRemote([]);
    setError(null);
    void supabase
      .from('sold_out')
      .delete()
      .eq('branch_id', branchId)
      .then(({ error: err }) => {
        if (err) setError(SAVE_ERROR);
        return refresh();
      });
  }, [server, branchId, setLocal, refresh]);

  const isSoldOut = useCallback((key: string) => soldOut.includes(key), [soldOut]);

  const value = useMemo(() => ({ soldOut, manual, stock, setStock, adjustStock, isSoldOut, toggle, clearAll, error }), [soldOut, manual, stock, setStock, adjustStock, isSoldOut, toggle, clearAll, error]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAvailability(): AvailabilityContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAvailability debe usarse dentro de AvailabilityProvider');
  return v;
}
