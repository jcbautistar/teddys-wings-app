/** Tarjetas grandes del Inicio, en orden. `badge` es la frase corta de la esquina. */
export type Featured = { id: string; productId: string; badge: string; sub: string; title?: string; /** Abre alitas-boneless con el tipo ya elegido. */ tipo?: 'alitas' | 'boneless' };

export const FEATURED: Featured[] = [
  { id: 'smash-doble', productId: 'smash-doble', badge: 'La más vendida', sub: 'Doble carne, doble queso y mermelada de tocino' },
  { id: 'alitas', productId: 'alitas-boneless', tipo: 'alitas', title: 'Alitas', badge: 'Bañadas en salsa', sub: 'Elige entre 22 salsas o sin salsa' },
  { id: 'boneless', productId: 'alitas-boneless', tipo: 'boneless', title: 'Boneless', badge: 'Puro sabor, sin hueso', sub: 'Crujientes y con la salsa que más te guste' },
  { id: 'cowboy-burger', productId: 'cowboy-burger', badge: 'La más cargada', sub: 'Aros de cebolla, tocino crujiente y BBQ' },
  { id: 'golden-burger', productId: 'golden-burger', badge: 'Bañada en cheddar', sub: '200 g de carne Angus y trozos de tocino' },
  { id: 'chicken-teddy', productId: 'chicken-teddy', badge: 'Pollo bien crispy', sub: 'Mix de quesos gourmet y aderezo Teddy' },
  { id: 'aloha-burger', productId: 'aloha-burger', badge: 'Dulce y salada', sub: 'Piña asada, quesos gourmet y aderezo Teddy' },
  { id: 'grill-burger', productId: 'grill-burger', badge: 'Con arrachera', sub: '+100 g de arrachera y mix de quesos gourmet' },
  { id: 'porky-burger', productId: 'porky-burger', badge: 'Para los de tocino', sub: 'Tocino crujiente, mix de quesos y BBQ' },
  { id: 'marina-burger', productId: 'marina-burger', badge: 'Mar y tierra', sub: 'Camarones gratinados, piña asada y carne Angus' },
];
