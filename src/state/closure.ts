import { useCallback, useState } from 'react';

import { parseClosure, type Closure } from '@/core/closure';

import { useLiveRefresh } from './realtime';
import { supabase } from './supabase';

type Row = { closed: boolean; closed_until: string | null };

/** ¿El dueño cerró esta sucursal? En vivo. Ante cualquier error se queda lo último que se supo (el servidor revisa de todas formas). */
export function useClosure(branchId: string): { closure: Closure | null; reload: () => Promise<void> } {
  const [state, setState] = useState<{ branchId: string; row: Row | null }>({ branchId, row: null });
  const reload = useCallback(async () => {
    try {
      const { data, error } = await supabase.from('branches').select('closed, closed_until').eq('id', branchId).maybeSingle();
      if (!error && data) setState({ branchId, row: data as Row });
    } catch {
      /* se queda lo anterior */
    }
  }, [branchId]);
  useLiveRefresh({ channel: `closure-${branchId}`, table: 'branches', filter: `id=eq.${branchId}`, enabled: true, onChange: () => void reload(), pollMs: 60_000 });
  return { closure: state.branchId === branchId ? parseClosure(state.row, Date.now()) : null, reload };
}

export async function setClosed(branchId: string, closed: boolean, days: number | null): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('owner_set_closed', { p_branch: branchId, p_closed: closed, p_days: days });
    return !error && data === 'ok';
  } catch {
    return false;
  }
}
