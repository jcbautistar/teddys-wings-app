/**
 * Reseñas REALES de clientes (Google Maps / App Store). Nada inventado.
 * Copia el texto tal cual, con el nombre como aparece (nombre + inicial está bien).
 *
 * - 0 reseñas  → la sección muestra la calificación y el botón "Califícanos en Google".
 * - 1–5        → tarjetas fijas.
 * - 6 o más    → doble marquesina infinita.
 */
export type Review = {
  name: string;
  text: string;
  /** Fuente visible en la tarjeta */
  source: "Google" | "App Store";
};

/** Calificación promedio en Google que muestra el sitio (la del brief). */
export const RATING = "4.9";

export const reviews: Review[] = [
  // { name: "Nombre A.", source: "Google", text: "Texto exacto de la reseña." },
];
