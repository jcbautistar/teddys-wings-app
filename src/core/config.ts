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
  hours: '3:00 pm a 10:30 pm' as string | null,
};

export const DELIVERY = {
  /** Centro de la zona de reparto (no es el local, es el punto desde donde se mide). */
  center: { lat: 19.1793996, lng: -99.600025 },
  /** Dentro de este radio el delivery es gratis; fuera, solo pickup. */
  radiusKm: 2,
};

export const phoneDisplay = (digits: string) => `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
