import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import type { AccessInfo } from '@/core/access';
import type { OrderMode } from '@/core/orders';
import type { LatLng } from '@/core/types';

/** Lo que el cliente capturó en "Finalizar pedido" y que la pantalla de pago necesita. */
export type CheckoutDraft = {
  mode: OrderMode;
  contact: { name: string; phone: string };
  delivery?: { street: string; colonia: string; references?: string; point: LatLng; distanceKm: number; pinned?: boolean; access?: AccessInfo };
  couponCode?: string;
  discount: number;
  /** Propina para el repartidor (solo domicilio). */
  tip?: number;
  scheduledFor?: string;
  curbside?: { car: string; plate?: string; etaAt: string };
};

type CheckoutContext = { draft: CheckoutDraft | null; setDraft: (d: CheckoutDraft | null) => void };

const Ctx = createContext<CheckoutContext | null>(null);

export function CheckoutProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<CheckoutDraft | null>(null);
  const value = useMemo(() => ({ draft, setDraft }), [draft]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCheckout(): CheckoutContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCheckout debe usarse dentro de CheckoutProvider');
  return v;
}
