import type { ImageSourcePropType } from 'react-native';

import type { Reward } from '@/core/types';

import { productImage } from './product-images';

/** Mientras el dueño no sube una foto propia, estas recompensas usan la foto del producto que se parece. */
const FALLBACK: Record<string, string> = {
  refresco: 'soda-coca-cola',
  fresh: 'fresh-maracuya',
  papas: 'papas-francesa',
  tiramisu: 'tiramisu',
  'teddy-burger': 'teddy-burger',
};

/** Foto de una recompensa: la que subió el dueño, la del producto parecido o nada (se muestra un 🎁). */
export function rewardImage(reward: Pick<Reward, 'id' | 'imageUrl'>): ImageSourcePropType | undefined {
  if (reward.imageUrl) return { uri: reward.imageUrl };
  const key = FALLBACK[reward.id];
  return key ? productImage(key) : undefined;
}
