import { useEffect, useState } from 'react';

import { NORMAL_DEMAND, parseDemand, type Demand } from '@/core/demand';

import { supabase } from './supabase';

/** ¿Hay alta demanda en esa sucursal? Se revisa al abrir y cada minuto. Ante cualquier error, sin aviso. */
export function useDemand(branchId: string, enabled = true): Demand {
  const [demand, setDemand] = useState<Demand>(NORMAL_DEMAND);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc('branch_demand', { p_branch: branchId });
        if (alive) setDemand(error ? NORMAL_DEMAND : parseDemand(data));
      } catch {
        if (alive) setDemand(NORMAL_DEMAND);
      }
    };
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [branchId, enabled]);
  return demand;
}
