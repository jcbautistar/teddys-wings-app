/** Todos los precios son pesos mexicanos enteros (MXN). */

export type OptionChoice = {
  id: string;
  name: string;
  /** Monto que se SUMA al precio base del producto. */
  price: number;
  /** Texto corto para el carrito y el ticket, si el nombre completo trae avisos (ej. "hasta 2 salsas"). */
  summary?: string;
};

export type OptionGroup = {
  id: string;
  name: string;
  /** Si es true, el mínimo por defecto es 1. */
  required?: boolean;
  min?: number;
  /** Máximo de opciones elegibles (por defecto 1). */
  max?: number;
  choices: OptionChoice[];
  /**
   * El mínimo y máximo exactos salen de la opción elegida en otro grupo.
   * Ej.: 12 piezas => exactamente 2 salsas.
   */
  limitBy?: { groupId: string; byChoice: Record<string, number> };
  /** El grupo solo aplica cuando en otro grupo se eligió esa opción. */
  visibleWhen?: { groupId: string; choiceId: string };
};

export type Category = {
  id: string;
  name: string;
  subtitle?: string;
};

export type Product = {
  id: string;
  categoryId: string;
  name: string;
  description?: string;
  basePrice: number;
  optionGroups: OptionGroup[];
};

/** groupId -> ids de las opciones elegidas */
export type Selection = Record<string, string[]>;

export type CartLine = {
  id: string;
  productId: string;
  selection: Selection;
  quantity: number;
  note?: string;
};

export type LatLng = { lat: number; lng: number };

export type LedgerReason = 'purchase' | 'redeem' | 'welcome' | 'adjust';

export type LedgerEntry = {
  id: string;
  /** ISO 8601 */
  at: string;
  delta: number;
  reason: LedgerReason;
  orderId?: string;
  note?: string;
};

export type Reward = {
  id: string;
  name: string;
  points: number;
  /** Valor de referencia en pesos (solo informativo). */
  value: number;
  /** Si la recompensa se elige entre varias opciones (sabor, aderezo…). */
  choiceLabel?: string;
  choices?: string[];
};
