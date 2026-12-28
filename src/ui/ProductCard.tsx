import { Image, Pressable, Text, View } from 'react-native';

import { formatMXN } from '@/core/money';
import { startingPrice } from '@/core/options';
import type { Product } from '@/core/types';
import { useAvailability } from '@/state/availability';
import { useCart } from '@/state/cart';
import { useFlyToBag } from '@/ui/FlyToBag';
import { productImage } from '@/ui/product-images';
import { Icon } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

/** Tarjeta de producto (foto, nombre y precio). La usan el Menú y el Inicio. */
export function ProductCard({ item, onOpen }: { item: Product; onOpen: (p: Product) => void }) {
  const { add } = useCart();
  const fly = useFlyToBag();
  const { isSoldOut } = useAvailability();
  const simple = item.optionGroups.length === 0;
  const photo = productImage(item.id, item.imageUrl);
  const out = isSoldOut(item.id);
  return (
    <Pressable
      onPress={out ? undefined : () => onOpen(item)}
      accessibilityState={{ disabled: out }}
      accessibilityRole="button"
      accessibilityLabel={out ? `${item.name}, agotado` : `${item.name}, desde ${formatMXN(startingPrice(item))}`}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.photoBox}>
        {photo ? (
          <Image source={photo} style={[styles.photo, out && { opacity: 0.35 }]} resizeMode="contain" accessibilityIgnoresInvertColors />
        ) : (
          <Icon name="chicken" size={48} color={ink.tan} strokeWidth={1.5} />
        )}
        {out ? (
          <View style={styles.soldBadge}>
            <Text style={styles.soldBadgeText}>Agotado</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.name} numberOfLines={2}>
          {item.name}
        </Text>
        <View style={styles.cardFoot}>
          <Text style={[styles.price, out && { color: ink.textSoft, textDecorationLine: 'line-through' }]}>
            {simple ? '' : 'Desde '}
            {formatMXN(startingPrice(item))}
          </Text>
          {simple && !out ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Agregar ${item.name}`}
              onPress={(e) => {
                add(item, {}, 1);
                fly({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }, productImage(item.id, item.imageUrl));
              }}
              style={styles.addBtn}
              hitSlop={8}
            >
              <Text style={styles.addText}>+</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    overflow: 'hidden',
  },
  photoBox: { aspectRatio: 1, backgroundColor: colors.photo, alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  cardBody: { padding: space.md, paddingTop: space.xs },
  name: { fontSize: font.body - 1, fontWeight: '800', color: colors.text, minHeight: 40, lineHeight: 20 },
  soldBadge: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  soldBadgeText: { color: colors.white, fontWeight: '800', fontSize: font.small + 1 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginTop: space.xs },
  price: { fontSize: font.body, fontWeight: '800', color: colors.brownMid, flexShrink: 1 },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.honey,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space.sm,
  },
  addText: { fontSize: 28, fontWeight: '700', color: colors.onHoney, lineHeight: 32 },
});
