import type { IconName } from '@/ui/Icon';

/** Emojis que antes iban al inicio de un texto y su icono vectorial equivalente. */
export const EMOJI_ICON: Record<string, IconName> = {
  '📍': 'pin',
  '⭐': 'star',
  '🎁': 'gift',
  '🛵': 'bike',
  '🏍️': 'bike',
  '💳': 'card',
  '💵': 'cash',
  '🕒': 'clock',
  '✅': 'check',
  '📞': 'phone',
  '🗺️': 'map',
  '⚠️': 'alert',
  '🛍️': 'bag',
  '🧑‍🍳': 'chef',
  '🔔': 'bell',
  '🍗': 'chicken',
};

/** Si el texto empieza con uno de esos emojis, lo separa: { icon, rest }. */
export function splitLeadingEmoji(text: string): { icon: IconName | null; rest: string } {
  for (const [emoji, icon] of Object.entries(EMOJI_ICON)) {
    if (text.startsWith(emoji)) return { icon, rest: text.slice(emoji.length).trimStart() };
  }
  return { icon: null, rest: text };
}
