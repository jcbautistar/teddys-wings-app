/** Datos del negocio. Un solo lugar para cambiarlos. */
import type { Schedule } from './hours';
import type { LatLng } from './types';

export const BUSINESS = {
  name: "Teddy's Wings",
  web: 'teddyswings.com',
  instagram: '@teddyswingsmx',
  /** Correo de contacto: dudas, aviso de privacidad y solicitudes sobre tus datos. */
  email: 'teddyswingscalimaya@gmail.com',
};

export type Branch = {
  id: string;
  name: string;
  address: string;
  /** Dónde está el local. Sirve para elegir la sucursal más cercana al cliente. */
  location: LatLng;
  /**
   * Zona de reparto: centro desde donde se mide, radio de envío gratis (fuera de él, solo pickup) y pedido mínimo
   * de comida (ya con descuentos) para pedir a domicilio; con menos, se recoge en la sucursal.
   */
  delivery: { center: LatLng; radiusKm: number; minOrder: number };
  /** Horario de atención. */
  schedule: Schedule;
  /** Aún no abre: se muestra como "Próximamente" y no se puede pedir. */
  comingSoon?: boolean;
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
    // Ubicación real del local: de aquí salen los repartidores (ruta y tiempo de entrega). La zona de reparto
    // (`delivery.center`) tiene su propio centro, que no se cambia.
    location: { lat: 19.1855365, lng: -99.5823436 },
    delivery: { center: { lat: 19.1793996, lng: -99.600025 }, radiusKm: 2.2, minOrder: 100 },
    // Hora del centro de México (sin horario de verano, UTC-6). Descansan los lunes.
    schedule: { utcOffsetHours: -6, openMinutes: 15 * 60, closeMinutes: 22 * 60, closedWeekdays: [1] },
    phone: '5659281030',
    hours: 'Martes a domingo, de 3:00 pm a 10:00 pm',
    // Place ID de la ficha de Google de Teddy's Wings Calimaya (mismo domicilio y teléfono).
    googlePlaceId: 'ChIJuSTMSACNzYURvx-N2kXH5kI',
    googleReviewUrl: undefined,
  },
  {
    id: 'sfr',
    name: 'San Francisco del Rincón',
    location: { lat: 21.0287, lng: -101.8579 },
    // Zona de reparto: 3 km a la redonda del local.
    delivery: { center: { lat: 21.0287, lng: -101.8579 }, radiusKm: 3, minOrder: 100 },
    // Mismo horario y días que Calimaya (confirmado por el dueño): de 3:00 pm a 10:00 pm, descansan los lunes.
    schedule: { utcOffsetHours: -6, openMinutes: 15 * 60, closeMinutes: 22 * 60, closedWeekdays: [1] },
    address: 'Blvrd Aquiles Serdán Centro 1226, El Paraíso, 36310 San Francisco del Rincón, Gto.',
    phone: '4761183797',
    hours: 'Martes a domingo, de 3:00 pm a 10:00 pm',
    // Abierta en la app el 24 dic 2026. Los pedidos los permite `branches.active` en la base; el día a día, Modo equipo → Dueño → Abrir / cerrar.
  },
];

/** Sucursal por omisión (la única abierta por ahora) mientras el cliente no elige o no se detecta. */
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

/** Cuántos km a la redonda se elige sola la sucursal más cercana (más lejos, el cliente la elige a mano). */
export const AUTO_BRANCH_KM = 10;

/** Pago en efectivo al recibir (el repartidor o el encargado marca que lo recibió antes de entregar). */
export const CASH_PAYMENTS_ENABLED = true;

/**
 * MODO DE PRUEBA: pagos simulados, cupones de ejemplo, "Probar sin cuenta" y se puede pedir fuera de horario.
 * Apagado por defecto (producción). Para encenderlo en una compilación de pruebas: EXPO_PUBLIC_TEST_MODE=true.
 * El servidor tiene su propio interruptor (app_settings.test_mode, ver supabase/README.md).
 */
export const TEST_MODE = process.env.EXPO_PUBLIC_TEST_MODE === 'true';

/**
 * Servidor (Supabase). La clave "publishable" es pública por diseño: va dentro de la app.
 * Lo que protege los datos son las reglas de seguridad de la base (ver supabase/README.md).
 * NUNCA poner aquí la clave "secret" ni la "service_role".
 */
export const SUPABASE = {
  url: process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://qdgrxnxgwracccwwyydm.supabase.co',
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_HOERko6Rv52W6suRQMLHgA_C3BaerCp',
};

/**
 * Mercado Pago. La llave pública (Public Key) es pública por diseño; la que NUNCA va aquí es el Access Token
 * (vive solo en los secretos de las funciones de Supabase). Con Checkout Pro por redirección esta llave todavía no se usa;
 * queda registrada para cuando se agregue el pago dentro de la app.
 */
export const MP_PUBLIC_KEY = 'APP_USR-6b375f1f-6583-4886-8834-5bebf85e57f7';

/**
 * Dirección de la versión web de la app (ej. https://tu-sitio.netlify.app). Mercado Pago regresa al cliente aquí después de pagar.
 * En la web se toma sola del navegador; en iOS/Android se define con la variable EXPO_PUBLIC_WEB_URL (sin esto, el cliente
 * cierra la ventana de pago y la app confirma el pago sola).
 */
export const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? '';

/** 55, 56, 33 y 81 se leen 2-4-4 (ej. 56 5928 1030); el resto del país, 3-3-4 (ej. 722 123 4567). */
export const phoneDisplay = (digits: string) => {
  if (digits.length !== 10) return digits;
  return ['55', '56', '33', '81'].includes(digits.slice(0, 2))
    ? `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`
    : `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
};

/** Mosaicos del mapa donde el cliente marca su ubicación (ver `mapTiles` en maps.ts para cambiar de proveedor). */
export const MAP_TILES_ENV = {
  url: process.env.EXPO_PUBLIC_MAP_TILES_URL,
  attribution: process.env.EXPO_PUBLIC_MAP_ATTRIBUTION,
};
