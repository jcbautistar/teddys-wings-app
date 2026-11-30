import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

import { branchesByDistance, detectBranch, formatDistance } from '@/core/branches';
import { AUTO_BRANCH_KM, BRANCH, BRANCHES, type Branch } from '@/core/config';

import { getCurrentPoint, getPointIfAllowed } from './location';
import { usePersistedState } from './storage';

/** auto = la eligió la app por su ubicación; manual = la eligió el cliente; default = aún no hay elección. */
export type BranchSource = 'auto' | 'manual' | 'default';

type Stored = { id: string; source: 'auto' | 'manual' };
type DetectResult = 'near' | 'soon' | 'far' | 'error' | 'skipped';

type BranchContext = {
  /** Sucursal con la que se arma el pedido. */
  branch: Branch;
  source: BranchSource;
  detecting: boolean;
  /** Mensaje de la última búsqueda por ubicación (para mostrarlo al cliente), si lo hay. */
  notice: string | null;
  /** Distancia en km desde el cliente a cada sucursal, si se conoce su ubicación. */
  distances: Record<string, number>;
  /** Ya se leyó lo guardado en el teléfono. */
  ready: boolean;
  /** Al abrir la app: elige la sucursal más cercana, una sola vez por sesión (pide permiso si es la primera vez). */
  autoDetect: () => void;
  /** El cliente elige a mano. */
  choose: (id: string) => void;
  /**
   * Busca la sucursal más cercana (dentro de AUTO_BRANCH_KM). `prompt`: puede pedir permiso de ubicación.
   * `force`: aunque ya haya elegido una a mano (botón "Usar mi ubicación").
   */
  detect: (opts?: { prompt?: boolean; force?: boolean }) => Promise<DetectResult>;
};

const Ctx = createContext<BranchContext | null>(null);

export function BranchProvider({ children }: { children: ReactNode }) {
  const [stored, setStored, ready] = usePersistedState<Stored | null>('tw:branch', null);
  const [detecting, setDetecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [distances, setDistances] = useState<Record<string, number>>({});
  const running = useRef(false);

  const picked = stored ? BRANCHES.find((b) => b.id === stored.id && !b.comingSoon) : undefined;
  const branch = picked ?? BRANCH;
  const source: BranchSource = picked && stored ? stored.source : 'default';

  const choose = useCallback(
    (id: string) => {
      const b = BRANCHES.find((x) => x.id === id);
      if (!b || b.comingSoon) return;
      setStored({ id, source: 'manual' });
      setNotice(null);
    },
    [setStored],
  );

  const detect = useCallback(
    async (opts?: { prompt?: boolean; force?: boolean }): Promise<DetectResult> => {
      if (!ready || running.current) return 'skipped';
      if (stored?.source === 'manual' && !opts?.force) return 'skipped';
      running.current = true;
      setDetecting(true);
      try {
        const res = opts?.prompt ? await getCurrentPoint() : await getPointIfAllowed();
        if (!res) return 'skipped'; // sin permiso previo y sin permiso para preguntar
        if (res.error !== undefined) {
          setNotice(res.error);
          return 'error';
        }
        const found = detectBranch(res.point, BRANCHES, AUTO_BRANCH_KM);
        setDistances(Object.fromEntries(branchesByDistance(res.point, BRANCHES).map((d) => [d.branch.id, d.distanceKm])));
        if (found.kind === 'near') {
          setStored({ id: found.branch.id, source: 'auto' });
          setNotice(`Elegimos ${found.branch.name}: estás a ${formatDistance(found.distanceKm)}.`);
          return 'near';
        }
        // Ya no está cerca de la que se había elegido sola: se pide elegir de nuevo.
        if (stored?.source === 'auto') setStored(null);
        setNotice(
          found.kind === 'soon'
            ? `Pronto abriremos en ${found.branch.name}, cerca de ti. Mientras tanto elige otra sucursal.`
            : `No tenemos sucursal a ${AUTO_BRANCH_KM} km de ti. Elige la que prefieras.`,
        );
        return found.kind;
      } finally {
        running.current = false;
        setDetecting(false);
      }
    },
    [ready, stored, setStored],
  );

  const autoRan = useRef(false);
  const autoDetect = useCallback(() => {
    if (!ready || autoRan.current) return;
    autoRan.current = true;
    void detect({ prompt: source === 'default' });
  }, [ready, source, detect]);

  const value = useMemo(
    () => ({ branch, source, detecting, notice, distances, ready, autoDetect, choose, detect }),
    [branch, source, detecting, notice, distances, ready, autoDetect, choose, detect],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBranch(): BranchContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBranch debe usarse dentro de BranchProvider');
  return v;
}
