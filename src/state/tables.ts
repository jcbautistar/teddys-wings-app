import { useCallback, useState } from 'react';

import { REQUEST_RESULT_TEXT, tableFromRow, type TableForm, type TableRequest, type TableRow } from '@/core/reservation';

import { useLiveRefresh } from './realtime';
import { supabase } from './supabase';

/** Mande la solicitud. Devuelve un texto de error, o null si salió bien. */
export async function requestTable(branchId: string, f: TableForm): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc('request_table', {
      p_branch: branchId,
      p_name: f.name.trim(),
      p_phone: f.phone.replace(/\D/g, ''),
      p_party: f.party,
      p_when: new Date(f.at ?? 0).toISOString(),
      p_note: f.note.trim() || null,
    });
    if (error) return 'No pudimos mandar tu solicitud. Revisa tu conexión e inténtalo de nuevo.';
    return data === 'ok' ? null : (REQUEST_RESULT_TEXT[String(data)] ?? REQUEST_RESULT_TEXT.invalid);
  } catch {
    return 'No pudimos mandar tu solicitud. Revisa tu conexión e inténtalo de nuevo.';
  }
}

export async function cancelTable(id: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('cancel_table_request', { p_id: id });
    return !error && data === 'ok';
  } catch {
    return false;
  }
}

export async function answerTable(id: string, status: 'confirmed' | 'declined'): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('answer_table_request', { p_id: id, p_status: status });
    return !error && data === 'ok';
  } catch {
    return false;
  }
}

/** Las solicitudes que esta persona puede ver (el cliente, las suyas; el equipo, las de su sucursal). En vivo. */
export function useTableRequests(enabled: boolean, scope: 'mine' | 'branch', branchId?: string) {
  const [list, setList] = useState<TableRequest[] | null>(null);
  const load = useCallback(async () => {
    try {
      let q = supabase.from('table_requests').select('*').order('wanted_at', { ascending: true }).limit(100);
      if (scope === 'branch' && branchId) q = q.eq('branch_id', branchId);
      const { data, error } = await q;
      if (!error && data) setList((data as TableRow[]).map(tableFromRow));
    } catch {
      /* se queda la lista anterior */
    }
  }, [scope, branchId]);
  useLiveRefresh({ channel: `tables-${scope}-${branchId ?? 'x'}`, table: 'table_requests', enabled, onChange: () => void load() });
  return { list, reload: load };
}
