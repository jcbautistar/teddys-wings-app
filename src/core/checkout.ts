import { checkDelivery, minOrderMessage, type DeliveryCheck } from './delivery';
import type { OrderMode } from './orders';
import type { LatLng } from './types';
import { isMxPhone } from './validation';

export type CheckoutForm = {
  mode: OrderMode;
  name: string;
  phone: string;
  street: string;
  colonia: string;
  references: string;
  point: LatLng | null;
};

export type CheckoutErrors = Partial<Record<'name' | 'phone' | 'street' | 'colonia' | 'point' | 'minimum', string>>;

export function deliveryMessage(check: DeliveryCheck, radiusKm: number): string {
  const km = check.distanceKm.toFixed(1);
  return check.mode === 'free_delivery'
    ? `¡Sí llegamos! Estás a ${km} km. El envío es gratis.`
    : `Estás a ${km} km, fuera de nuestra zona de entrega (${radiusKm} km). Puedes recoger en la sucursal.`;
}

/** Pedido mínimo para domicilio: `shortfall` = lo que le falta (0 si ya alcanza). */
export type MinOrderCheck = { minOrder: number; shortfall: number };

export function validateCheckout(form: CheckoutForm, center: LatLng, radiusKm: number, min?: MinOrderCheck): CheckoutErrors {
  const e: CheckoutErrors = {};
  if (form.name.trim().length < 2) e.name = 'Escribe tu nombre.';
  if (!isMxPhone(form.phone)) e.phone = 'El celular debe tener 10 dígitos.';
  if (form.mode === 'delivery') {
    if (min && min.shortfall > 0) e.minimum = minOrderMessage(min.minOrder, min.shortfall);
    if (form.street.trim().length < 3) e.street = 'Escribe tu calle y número.';
    if (form.colonia.trim().length < 2) e.colonia = 'Escribe tu colonia o barrio.';
    if (!form.point) {
      e.point = 'Marca tu ubicación en el mapa para confirmar que llegamos.';
    } else if (checkDelivery(form.point, center, radiusKm).mode === 'pickup_only') {
      e.point = 'Tu ubicación está fuera de la zona de entrega. Elige "Recoger en sucursal".';
    }
  }
  return e;
}
