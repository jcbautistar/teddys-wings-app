/**
 * Todas las URLs externas del sitio viven aquí.
 * - Google Play: paquete real de la app (com.teddyswings.app, ver app.json del proyecto Expo).
 * - App Store: ficha oficial (id6843404364).
 */
export const links = {
  appStore: "https://apps.apple.com/mx/app/teddys-wings/id6843404364",
  googlePlay: "https://play.google.com/store/apps/details?id=com.teddyswings.app",
  googleMaps: "https://maps.app.goo.gl/zJ5SLUkouJ9Xe23i6",
  /** Sucursales: nombre visible + link de Google Maps. */
  branches: [
    {
      name: "San Francisco del Rincón",
      address: "Blvd. Aquiles Serdán Centro 1226, El Paraíso, Gto.",
      maps: "https://maps.app.goo.gl/SsuNJ7fjjSM4vsiR8",
    },
    {
      name: "San Andrés Ocotlán",
      address: "Av. Calimaya 20-2, Las Torres, Edo. Méx.",
      maps: "https://maps.app.goo.gl/ps7vNP2GVjWBgmjEA",
    },
  ],
  instagram: "https://www.instagram.com/teddyswingsmx/",
  facebook: "https://www.facebook.com/Teddyswingsmx",
  tiktok: "https://www.tiktok.com/@teddys.wings",
} as const;

export type StoreKey = "appStore" | "googlePlay";
