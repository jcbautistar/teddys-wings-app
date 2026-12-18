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

/** Calificación de la App en App Store (se usa en hero, métricas y reseñas). */
export const RATING = "5.0";

/**
 * Opiniones reales de Google Maps (5 ★), tomadas de capturas del cliente.
 * Se omiten a propósito las que hablan de precios (regla: sin precios en el sitio).
 * "…" marca un fragmento de una reseña más larga.
 */
export const reviews: Review[] = [
  { name: "Lex", source: "Google", text: "Excelente servicio a domicilio. Empaquetado cuidadosamente y con atención al detalle. Las hamburguesas son deliciosas y de excelentes proporciones. Las bebidas también tienen un gran sabor." },
  { name: "Alicia N.", source: "Google", text: "Lo recomiendo ampliamente, me encantaron sus hamburguesas, las alitas, las malteadas, todo 100/10! 👏👌🍔 Nos vemos pronto." },
  { name: "David G.", source: "Google", text: "Que excelente servicio! Muy ricas las hamburguesas 🍔 y la variedad de sabores! El repartidor llegó a tiempo y muy amable… Muy recomendable y gran comida! 😍🖤🍔" },
  { name: "Fernando C.", source: "Google", text: "Tienen variedad Gourmet de hamburguesas y alitas, atención increíble, la comida se siente fresca, super recomendable para venir o pedir a domicilio" },
  { name: "Kenny H.", source: "Google", text: "Los aderezos son caseros. Los ingredientes, condimentos y la carne son frescos y de buena calidad. Recomiendo mucho la hamburguesa “Smashed burger”… Teddy’s wings nos convenció totalmente." },
  { name: "Pablo C.", source: "Google", text: "Muy buena calidad de productos y la preparación. Ampliamente recomendable!, de lo mejor de la zona!" },
  { name: "Ana Luisa", source: "Google", text: "Uff que deliciosa están sus alitas, 100% recomendado" },
  { name: "Cany F.", source: "Google", text: "Pensé que era una cadena, todo delicioso, excelente servicio, tengo que regresar a probar sus malteadas" },
  { name: "Patty J.", source: "Google", text: "Todo muy rico 😋 las alitas super crujientes, las hamburguesas ni se diga y el servicio a domicilio muy rápido 10 de 10, su logo me encantó 😍🐻" },
];
