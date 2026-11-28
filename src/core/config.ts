/** Datos del negocio. Un solo lugar para cambiarlos. */

export const BUSINESS = {
  name: "Teddy's Wings",
  web: 'teddyswings.com',
  instagram: '@teddyswingsmx',
};

export type Branch = {
  id: string;
  name: string;
  address: string;
  /** Teléfono y WhatsApp (10 dígitos). */
  phone: string;
  /** Horario de atención. */
  hours: string | null;
  /**
   * Place ID de Google Maps de esta sucursal (Perfil de Negocio de Google > "Pedir reseñas").
   * Con él, el botón abre directo la ventana para escribir la reseña.
   */
  googlePlaceId?: string;
  /** Alternativa: el enlace corto de reseñas que da Google ("g.page/r/…/review"). */
  googleReviewUrl?: string;
};

export const BRANCHES: Branch[] = [
  {
    id: 'calimaya',
    name: 'Calimaya',
    address: 'Av. Calimaya 20-2, Las Torres, 52220 San Andrés Ocotlán, Méx.',
    phone: '5659281030',
    hours: 'Martes a domingo, de 3:00 pm a 10:30 pm',
    // Place ID de la ficha de Google de Teddy's Wings Calimaya (mismo domicilio y teléfono).
    googlePlaceId: 'ChIJuSTMSACNzYURvx-N2kXH5kI',
    googleReviewUrl: undefined,
  },
  // Sucursal 2 (San Francisco del Rincón): se agrega cuando Calimaya esté al 100 %.
];

/** Sucursal activa mientras solo opera Calimaya. */
export const BRANCH: Branch = BRANCHES[0];

export const getBranch = (id: string | undefined): Branch => BRANCHES.find((b) => b.id === id) ?? BRANCH;

/**
 * Enlace para calificar a la sucursal en Google. Cada pedido guarda su sucursal,
 * así que quien pida en otra sucursal verá el enlace de esa.
 * Si aún no hay enlace de reseñas, abre la ficha del negocio en Google Maps.
 */
export function reviewLink(branch: Branch): string {
  if (branch.googleReviewUrl) return branch.googleReviewUrl;
  if (branch.googlePlaceId) return `https://search.google.com/local/writereview?placeid=${branch.googlePlaceId}`;
  const query = encodeURIComponent(`${BUSINESS.name} ${branch.address}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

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

/**
 * Servidor (Supabase). La clave "publishable" es pública por diseño: va dentro de la app.
 * Lo que protege los datos son las reglas de seguridad de la base (ver supabase/README.md).
 * NUNCA poner aquí la clave "secret" ni la "service_role".
 */
export const SUPABASE = {
  url: process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://qdgrxnxgwracccwwyydm.supabase.co',
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_HOERko6Rv52W6suRQMLHgA_C3BaerCp',
};

/** 55, 56, 33 y 81 se leen 2-4-4 (ej. 56 5928 1030); el resto del país, 3-3-4 (ej. 722 123 4567). */
export const phoneDisplay = (digits: string) => {
  if (digits.length !== 10) return digits;
  return ['55', '56', '33', '81'].includes(digits.slice(0, 2))
    ? `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`
    : `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
};
