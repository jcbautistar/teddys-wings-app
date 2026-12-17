/**
 * ⚠️ RESEÑAS DE MUESTRA — reemplázalas por reseñas reales de Google Maps antes de publicar.
 * (Copiar texto, nombre de pila + inicial; nunca inventar en producción.)
 */
export type Review = { name: string; text: string; initials: string; tone: number };

export const RATING = "4.9";
export const REVIEW_COUNT = "+1,200"; // ⚠️ actualiza con el total real de Google Maps

export const reviewsTop: Review[] = [
  { name: "Andrea M.", initials: "AM", tone: 0, text: "La Smash Teddy es otro nivel. Orillas crujientes y el queso escurriendo. Ya es ritual de viernes." },
  { name: "Luis R.", initials: "LR", tone: 1, text: "Probé 6 de las 22 salsas y no puedo elegir. La de mango habanero es adictiva." },
  { name: "Fer G.", initials: "FG", tone: 2, text: "Con los puntos de la app ya me tocó una malteada gratis. Escaneas tu QR y listo." },
  { name: "Diego P.", initials: "DP", tone: 0, text: "Boneless jugosos, salsa bien pegada. Nada de pollo seco." },
  { name: "Mariana S.", initials: "MS", tone: 1, text: "La malteada Kinder parece postre de revista. Y sabe todavía mejor." },
];

export const reviewsBottom: Review[] = [
  { name: "Óscar V.", initials: "OV", tone: 2, text: "La Golden Burger es una locura de cheddar. Pide servilletas extra." },
  { name: "Paola T.", initials: "PT", tone: 0, text: "Pedí desde la app, sumé puntos y llegó caliente. Así sí." },
  { name: "Carlos H.", initials: "CH", tone: 1, text: "Las Special Fries con mermelada de tocino deberían ser ilegales." },
  { name: "Valeria N.", initials: "VN", tone: 2, text: "Ambiente chido, servicio rápido y la Cowboy con aros de cebolla, perfecta." },
  { name: "Jorge A.", initials: "JA", tone: 0, text: "Mi top de alitas en la ciudad. Lemon pepper + BBQ, combinación ganadora." },
];
