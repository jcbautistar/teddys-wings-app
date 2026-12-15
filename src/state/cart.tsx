import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';

import { addLine, cartCount, cartSubtotal, setQuantity } from '@/core/cart';
import { getProduct } from '@/core/menu-data';
import type { CartLine, Product, Selection } from '@/core/types';

import { useMenu } from './menu';
import { usePersistedState } from './storage';

type CartContext = {
  lines: CartLine[];
  count: number;
  subtotal: number;
  add: (product: Product, selection: Selection, quantity: number, note?: string) => void;
  setQty: (lineId: string, quantity: number) => void;
  clear: () => void;
};

const Ctx = createContext<CartContext | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [stored, setLines] = usePersistedState<CartLine[]>('tw:cart', []);
  const { version: menuVersion } = useMenu();

  // Si el menú cambia y un producto ya no existe, esa línea se ignora.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lines = useMemo(() => stored.filter((l) => getProduct(l.productId)), [stored, menuVersion]);

  const add = useCallback(
    (product: Product, selection: Selection, quantity: number, note?: string) =>
      setLines((prev) => addLine(prev, product, selection, quantity, note)),
    [setLines],
  );
  const setQty = useCallback(
    (lineId: string, quantity: number) => setLines((prev) => setQuantity(prev, lineId, quantity)),
    [setLines],
  );
  const clear = useCallback(() => setLines([]), [setLines]);

  const value = useMemo(
    () => ({ lines, count: cartCount(lines), subtotal: cartSubtotal(lines, getProduct), add, setQty, clear }),
    [lines, add, setQty, clear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart debe usarse dentro de CartProvider');
  return v;
}
