/**
 * Todas las URLs externas del sitio viven aquí.
 * - Google Play: paquete real de la app (com.teddyswings.app, ver app.json del proyecto Expo).
 * - App Store: reemplaza APP_STORE_ID cuando Apple asigne el ID (formato id1234567890).
 */
const APP_STORE_ID = ""; // ej. "id6740000000"

export const links = {
  appStore: APP_STORE_ID
    ? `https://apps.apple.com/mx/app/teddys-wings/${APP_STORE_ID}`
    : "https://apps.apple.com/mx/search?term=teddy%27s%20wings",
  googlePlay: "https://play.google.com/store/apps/details?id=com.teddyswings.app",
  instagram: "https://www.instagram.com/teddyswingsmx/",
  facebook: "https://www.facebook.com/Teddyswingsmx",
  tiktok: "https://www.tiktok.com/@teddys.wings",
} as const;

export type StoreKey = "appStore" | "googlePlay";
