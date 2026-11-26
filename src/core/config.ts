/** Datos del negocio. Un solo lugar para cambiarlos. */

export const BUSINESS = {
  name: "Teddy's Wings",
  web: 'teddyswings.com',
  instagram: '@teddyswingsmx',
};

export const BRANCH = {
  id: 'calimaya',
  name: 'Calimaya',
  address: 'Av. Calimaya 20-2, Las Torres, 52220 San Andrés Ocotlán, Méx.',
  /** Teléfono y WhatsApp (10 dígitos). */
  phone: '5659281030',
  /** Horario de atención. */
  hours: 'Martes a domingo, de 3:00 pm a 10:30 pm' as string | null,
};

export const DELIVERY = {
  /** Centro de la zona de reparto (no es el local, es el punto desde donde se mide). */
  center: { lat: 19.1793996, lng: -99.600025 },
  /** Dentro de este radio el delivery es gratis; fuera, solo pickup. */
  radiusKm: 2,
};

/** Horario de atención en hora del centro de México (sin horario de verano, UTC-6). Descansan los lunes. */
export const SCHEDULE = { utcOffsetHours: -6, openMinutes: 15 * 60, closeMinutes: 22 * 60 + 30, closedWeekdays: [1] };

/**
 * MODO DE PRUEBA: pagos simulados, cupones de ejemplo y se puede pedir fuera de horario.
 * Poner en false antes de publicar en las tiendas.
 */
export const TEST_MODE = true;

/** 55, 56, 33 y 81 se leen 2-4-4 (ej. 56 5928 1030); el resto del país, 3-3-4 (ej. 722 123 4567). */
export const phoneDisplay = (digits: string) => {
  if (digits.length !== 10) return digits;
  return ['55', '56', '33', '81'].includes(digits.slice(0, 2))
    ? `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`
    : `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
};
