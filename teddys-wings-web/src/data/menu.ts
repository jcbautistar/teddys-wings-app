export type MenuCard = {
  id: string;
  name: string;
  line: string;
  pill: string;
  img: string;
  badge?: string;
};

/** Sin precios: cada carta muestra estatus o puntos de la App. */
export const menuCards: MenuCard[] = [
  { id: "smash", name: "Smash Teddy", line: "Doble carne cocinada al momento, quesos gourmet y mermelada de tocino.", pill: "TOP EN LA APP", img: "/products/smash-teddy.webp", badge: "LA MÁS PEDIDA" },
  { id: "golden", name: "Golden Burger", line: "200 g de Angus bañada en cheddar y coronada de tocino.", pill: "GOURMET", img: "/products/golden-burger.webp" },
  { id: "cowboy", name: "Cowboy Burger", line: "Aros de cebolla, tocino crujiente y BBQ ahumada.", pill: "GANA PUNTOS", img: "/products/cowboy-burger.webp" },
  { id: "alitas", name: "Alitas & Boneless", line: "Glaseadas al momento en la salsa que elijas.", pill: "22 SALSAS", img: "/products/alitas-boneless.webp" },
  { id: "fries", name: "Special Fries", line: "Papas, cheddar fundido, carne y mermelada de tocino.", pill: "PARA COMPARTIR", img: "/products/teddys-special-fries.webp" },
  { id: "oreo", name: "Malteada Oreo", line: "Escarchada de chocolate, crema batida y galleta entera.", pill: "GANA PUNTOS", img: "/products/malteada-oreo.webp" },
  { id: "snickers", name: "Malteada Snickers", line: "Escarchada de chocolate, crema batida, caramelo y barras Snickers.", pill: "NUEVA", img: "/products/malteada-snickers.webp" },
  { id: "kinder", name: "Malteada Kinder", line: "Chocolate blanco, barras Kinder y huevo sorpresa.", pill: "CANJEABLE", img: "/products/malteada-kinder.webp" },
];
