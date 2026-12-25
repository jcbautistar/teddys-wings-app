import type { ImageSourcePropType } from 'react-native';

/**
 * Fotos de los productos (salen del menú en PDF de Teddy's Wings).
 * Archivos en assets/products. Para cambiar una foto, reemplaza el .jpg con el mismo nombre.
 */
const IMAGES: Record<string, ImageSourcePropType> = {
  'alitas-boneless': require('../../assets/products/alitas-boneless.jpg'),
  'smash-doble': require('../../assets/products/smash-doble.jpg'),
  'aloha-burger': require('../../assets/products/aloha-burger.jpg'),
  'aros-cebolla': require('../../assets/products/aros-cebolla.jpg'),
  'chicken-teddy': require('../../assets/products/chicken-teddy.jpg'),
  'cowboy-burger': require('../../assets/products/cowboy-burger.jpg'),
  'dedos-mozzarella': require('../../assets/products/dedos-mozzarella.jpg'),
  'fresh-frutos-rojos': require('../../assets/products/fresh-frutos-rojos.jpg'),
  'fresh-lichi': require('../../assets/products/fresh-lichi.jpg'),
  'fresh-manzana-verde': require('../../assets/products/fresh-manzana-verde.jpg'),
  'fresh-maracuya': require('../../assets/products/fresh-maracuya.jpg'),
  'fresh-mojito-sin-alcohol': require('../../assets/products/fresh-mojito-sin-alcohol.jpg'),
  'fresh-mora-azul': require('../../assets/products/fresh-mora-azul.jpg'),
  'fresh-pepino-limon': require('../../assets/products/fresh-pepino-limon.jpg'),
  'fresh-pina-colada': require('../../assets/products/fresh-pina-colada.jpg'),
  'golden-burger': require('../../assets/products/golden-burger.jpg'),
  'grill-burger': require('../../assets/products/grill-burger.jpg'),
  'malteada-chocolate': require('../../assets/products/malteada-chocolate.jpg'),
  'malteada-cookies-cream': require('../../assets/products/malteada-cookies-cream.jpg'),
  'malteada-fresa': require('../../assets/products/malteada-fresa.jpg'),
  'malteada-kinder': require('../../assets/products/malteada-kinder.jpg'),
  'malteada-magnum': require('../../assets/products/malteada-magnum.jpg'),
  'malteada-oreo': require('../../assets/products/malteada-oreo.jpg'),
  'malteada-snickers': require('../../assets/products/malteada-snickers.jpg'),
  'malteada-vainilla': require('../../assets/products/malteada-vainilla.jpg'),
  'marina-burger': require('../../assets/products/marina-burger.jpg'),
  'nuggets': require('../../assets/products/nuggets.jpg'),
  'papas-francesa': require('../../assets/products/papas-francesa.jpg'),
  'papas-gajo': require('../../assets/products/papas-gajo.jpg'),
  'picana': require('../../assets/products/picana.jpg'),
  'porky-burger': require('../../assets/products/porky-burger.jpg'),
  'rib-eye': require('../../assets/products/rib-eye.jpg'),
  'sirloin': require('../../assets/products/sirloin.jpg'),
  'smash-teddy': require('../../assets/products/smash-teddy.jpg'),
  'snack-box': require('../../assets/products/snack-box.jpg'),
  'soda-coca-cola': require('../../assets/products/soda-coca-cola.jpg'),
  'soda-coca-cola-zero': require('../../assets/products/soda-coca-cola-zero.jpg'),
  'soda-manzanita-mundet': require('../../assets/products/soda-manzanita-mundet.jpg'),
  'soda-sprite': require('../../assets/products/soda-sprite.jpg'),
  'teddy-burger': require('../../assets/products/teddy-burger.jpg'),
  'teddys-special-fries': require('../../assets/products/teddys-special-fries.jpg'),
  'tiramisu': require('../../assets/products/tiramisu.jpg'),
};

/** Fotos propias de las tarjetas grandes del Inicio (las demás usan la foto del producto). */
export const FEATURED_PHOTOS: Record<string, ImageSourcePropType> = {
  [`smash-doble`]: require('../../assets/products/smash-doble-2.jpg') as ImageSourcePropType,
  alitas: require('../../assets/products/alitas.jpg') as ImageSourcePropType,
  boneless: require('../../assets/products/boneless.jpg') as ImageSourcePropType,
};

const WAGYU = require('../../assets/products/wagyu-cross.jpg') as ImageSourcePropType;

/** Foto del producto, o undefined si todavía no tiene. Si el dueño subió una (`imageUrl`), esa es la que vale. */
export function productImage(productId: string, imageUrl?: string): ImageSourcePropType | undefined {
  if (imageUrl) return { uri: imageUrl };
  if (IMAGES[productId]) return IMAGES[productId];
  if (productId.startsWith('wagyu-cross')) return WAGYU;
  return undefined;
}
