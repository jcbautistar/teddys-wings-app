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
  /** Adición: id del pedido al que se está agregando (el servidor toma de él modo y entrega). */
  addToOrderId?: string;
};

/** Pedido al que el cliente está agregando productos ahora mismo. */
export type AdditionTarget = {
  orderId: string;
  number: string;
  mode: OrderMode;
  contact: { name: string; phone: string };
  delivery?: CheckoutDraft['delivery'];
};

type CheckoutContext = {
  draft: CheckoutDraft | null;
  setDraft: (d: CheckoutDraft | null) => void;
  addition: AdditionTarget | null;
  setAddition: (a: AdditionTarget | null) => void;
};

const Ctx = createContext<CheckoutContext | null>(null);

export function CheckoutProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<CheckoutDraft | null>(null);
  const [addition, setAddition] = useState<AdditionTarget | null>(null);
  const value = useMemo(() => ({ draft, setDraft, addition, setAddition }), [draft, addition]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCheckout(): CheckoutContext {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCheckout debe usarse dentro de CheckoutProvider');
  return v;
}
