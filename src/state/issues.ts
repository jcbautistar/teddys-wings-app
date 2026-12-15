import { useCallback, useState } from 'react';

import { issueFromRow, type IssueRow, type OrderIssue } from '@/core/issues';
import { useLiveRefresh } from './realtime';
import { supabase } from './supabase';

/** Último aviso de producto agotado de un pedido (en vivo). */
export function useOrderIssue(orderId: string, enabled: boolean): OrderIssue | null {
  const [issue, setIssue] = useState<OrderIssue | null>(null);
  const refresh = useCallback(() => {
    void supabase
      .from('order_issues')
      .select('id, order_id, missing, status, refund_due, refund_done')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => setIssue(data && data[0] ? issueFromRow(data[0] as IssueRow) : null));
  }, [orderId]);
  useLiveRefresh({ channel: `issue-${orderId}`, table: 'order_issues', filter: `order_id=eq.${orderId}`, enabled, onChange: refresh, pollMs: 15_000 });
  return issue;
}
