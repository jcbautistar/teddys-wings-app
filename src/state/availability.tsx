import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { toggleKey } from '@/core/availability';

import { useBranch } from './branch';
import { useLiveRefresh } from './realtime';
import { useSession } from './session';
import { usePersistedState } from './storage';
import { supabase } from './supabase';

type AvailabilityContext = {
  /** Llaves agotadas en la sucursal elegida (ver core/availability.ts). */
  soldOut: readonly string[];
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

  const [seen, setSeen] = useState(branchId);
  if (seen !== branchId) {
    setSeen(branchId);
    setRemote([]);
    setError(null);
  }

  const refresh = useCallback(async () => {
    if (!server) return;
    const { data, error: err } = await supabase.from('sold_out').select('item_key').eq('branch_id', branchId);
    if (!err && data) setRemote(data.map((r) => r.item_key as string));
  }, [server, branchId]);
  useLiveRefresh({ channel: `soldout-${branchId}`, table: 'sold_out', filter: `branch_id=eq.${branchId}`, enabled: server, onChange: refresh, pollMs: 20_000 });

  const soldOut = server ? remote : local;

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

  const value = useMemo(() => ({ soldOut, isSoldOut, toggle, clearAll, error }), [soldOut, isSoldOut, toggle, clearAll, error]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAvailability(): AvailabilityContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAvailability debe usarse dentro de AvailabilityProvider');
  return v;
}
