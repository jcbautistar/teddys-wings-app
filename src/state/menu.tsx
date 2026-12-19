import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { SUPABASE } from '@/core/config';
import { setMenu } from '@/core/menu-data';
import { activeMenu, type CategoryRow, type OverrideRow, type ProductRow } from '@/core/menu-db';
import type { Category, Product } from '@/core/types';

import { useBranch } from './branch';
import { useLiveRefresh } from './realtime';
import { loadJSON, saveJSON } from './storage';
import { supabase } from './supabase';

type MenuContext = {
  /** Sube cada vez que cambia el menú: las pantallas que lo leen se vuelven a dibujar solas. */
  version: number;
  /** Vuelve a pedir el menú al servidor (el dueño lo usa justo después de guardar un cambio). */
  refresh: () => Promise<void>;
};

const Ctx = createContext<MenuContext | null>(null);
const cacheKey = (branchId: string) => `tw:menu-cache:${branchId}`;

type Cached = { categories: Category[]; products: Product[] };

/**
 * El menú vive en la base de datos: cuando el dueño cambia un precio, agrega o borra un producto o cambia una foto, todos los
 * clientes lo ven al instante (Supabase Realtime). Si no hay internet se usa el último menú guardado en el teléfono, y si nunca
 * se ha conectado, el menú que trae la app de fábrica.
 */
export function MenuProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const branchId = useBranch().branch.id;

  const apply = useCallback((m: Cached) => {
    if (m.categories.length === 0) return;
    setMenu(m.categories, m.products);
    setVersion((v) => v + 1);
  }, []);

  // 1) Lo último guardado en el teléfono para esta sucursal (abre rápido y sin internet).
  useEffect(() => {
    let cancelled = false;
    void loadJSON<Cached | null>(cacheKey(branchId), null).then((c) => {
      if (!cancelled && c && Array.isArray(c.categories) && Array.isArray(c.products)) apply(c);
    });
    return () => {
      cancelled = true;
    };
  }, [apply, branchId]);

  // 2) Lo vigente en el servidor.
  const refresh = useCallback(async () => {
    const [cats, prods, overrides] = await Promise.all([
      supabase.from('menu_categories').select('id, name, subtitle, sort, active'),
      supabase.from('menu_products').select('id, category_id, name, description, base_price, option_groups, image_path, active, sort'),
      supabase
        .from('menu_branch_overrides')
        .select('branch_id, product_id, active, base_price, option_groups, name, description')
        .eq('branch_id', branchId),
    ]);
    if (cats.error || prods.error || !cats.data || !prods.data) return;
    // Si no se pudieron leer las diferencias de la sucursal, mejor no mostrar precios que podrían ser de otra sucursal.
    if (overrides.error || !overrides.data) return;
    const m = activeMenu(cats.data as CategoryRow[], prods.data as ProductRow[], SUPABASE.url, overrides.data as OverrideRow[], branchId);
    if (m.categories.length === 0) return;
    apply(m);
    void saveJSON(cacheKey(branchId), m);
  }, [apply, branchId]);

  // Al cambiar de sucursal se vuelve a pedir el menú de la nueva.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  useLiveRefresh({ channel: 'menu-products', table: 'menu_products', enabled: true, onChange: refresh, pollMs: 60_000 });
  useLiveRefresh({ channel: 'menu-categories', table: 'menu_categories', enabled: true, onChange: refresh, pollMs: 60_000 });
  useLiveRefresh({ channel: 'menu-branch-overrides', table: 'menu_branch_overrides', enabled: true, onChange: refresh, pollMs: 60_000 });

  const value = useMemo(() => ({ version, refresh }), [version, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMenu(): MenuContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useMenu debe usarse dentro de MenuProvider');
  return v;
}
