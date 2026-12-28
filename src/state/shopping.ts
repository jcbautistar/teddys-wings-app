import { useCallback, useState } from 'react';

import { shoppingFromRow, type ShoppingDraft, type ShoppingItem, type ShoppingRow } from '@/core/shopping';

import { useLiveRefresh } from './realtime';
import { supabase } from './supabase';

export async function sendShopping(branchId: string, items: ShoppingDraft[]): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('send_shopping', {
      p_branch: branchId,
      p_items: items.map((i) => ({ name: i.name.trim(), qty: i.qty.trim(), urgency: i.urgency })),
    });
    return !error && data === 'ok';
  } catch {
    return false;
  }
}

export async function setShoppingDone(id: string, done: boolean): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('shopping_set_done', { p_id: id, p_done: done });
    return !error && data === 'ok';
  } catch {
    return false;
  }
}

/** Lista de la sucursal, en vivo. La base solo se la da al dueño y al encargado. Lo comprado se queda 7 días a la vista. */
export function useShopping(branchId: string, enabled: boolean) {
  const [state, setState] = useState<{ branchId: string; items: ShoppingItem[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      const since = new Date(Date.now() - 7 * 86400_000).toISOString();
      const { data, error } = await supabase
        .from('shopping_items')
        .select('id, name, qty, urgency, created_by_name, created_at, done_at')
        .eq('branch_id', branchId)
        .or(`done_at.is.null,done_at.gte.${since}`)
        .order('created_at', { ascending: false })
        .limit(300);
      setFailed(!!error);
      if (!error && data) setState({ branchId, items: (data as ShoppingRow[]).map(shoppingFromRow) });
    } catch {
      setFailed(true);
    }
  }, [branchId]);
  useLiveRefresh({ channel: `shopping-${branchId}`, table: 'shopping_items', filter: `branch_id=eq.${branchId}`, enabled, onChange: () => void reload(), pollMs: 60_000 });
  return { items: state?.branchId === branchId ? state.items : null, failed, reload };
}
