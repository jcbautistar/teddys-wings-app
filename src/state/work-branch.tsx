import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { BRANCHES } from '@/core/config';

import { useSession } from './session';
import { usePersistedState } from './storage';

type WorkBranchContext = {
  /** Sucursal con la que se trabaja en el modo equipo: pedidos, cocina y agotados. */
  branchId: string;
  /** Solo el dueño puede cambiar de sucursal; el resto del equipo trabaja únicamente en la suya. */
  canChoose: boolean;
  choose: (id: string) => void;
};

const Ctx = createContext<WorkBranchContext | null>(null);

/**
 * Cada sucursal trabaja por separado: encargado, cocina y repartidor solo ven los pedidos y los agotados de la sucursal que
 * se les asignó (la base de datos además lo exige). El dueño ve las dos, una a la vez, eligiéndola arriba en el modo equipo.
 */
export function WorkBranchProvider({ children }: { children: ReactNode }) {
  const { staff } = useSession();
  const [stored, setStored] = usePersistedState<string>('tw:work-branch', BRANCHES[0].id);
  const isOwner = staff?.role === 'owner';
  const own = staff?.branchId ?? null;
  const valid = BRANCHES.some((b) => b.id === stored) ? stored : BRANCHES[0].id;
  const branchId = isOwner ? valid : (own ?? valid);
  const choose = useCallback(
    (id: string) => {
      if (isOwner && BRANCHES.some((b) => b.id === id)) setStored(id);
    },
    [isOwner, setStored],
  );
  const value = useMemo(() => ({ branchId, canChoose: isOwner, choose }), [branchId, isOwner, choose]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkBranch(): WorkBranchContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkBranch fuera de WorkBranchProvider');
  return v;
}
