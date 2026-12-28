import { useState } from 'react';
import { Image, ScrollView, Text, View } from 'react-native';

import { FEATURED } from '@/core/featured';
import { getProduct } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { startingPrice } from '@/core/options';
import type { Product } from '@/core/types';
import { useMenu } from '@/state/menu';
import { useAvailability } from '@/state/availability';
import { Icon } from '@/ui/Icon';
import { Bounce, SpringIn } from '@/ui/motion';
import { FEATURED_PHOTOS, productImage } from '@/ui/product-images';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

/** Portada del Inicio: tarjetas grandes que se deslizan, cada una con su frase. Solo sale lo que la sucursal vende y no está agotado. */
export function FeaturedCarousel({ width, onOpen }: { width: number; onOpen: (p: Product, tipo?: string) => void }) {
  const { isSoldOut } = useAvailability();
  const { loaded } = useMenu();
  const [page, setPage] = useState(0);
  const cards = FEATURED.flatMap((f) => {
    const product = getProduct(f.productId);
    if (!product || isSoldOut(product.id) || (f.tipo && isSoldOut(`tipo:${f.tipo}`))) return [];
    return [{ ...f, product, photo: FEATURED_PHOTOS[f.id] ?? productImage(product.id, product.imageUrl) }];
  });
  // Hasta tener el menú de esta sucursal no se enseña nada: así no aparece y desaparece un producto que aquí no se vende.
  if (!loaded || cards.length === 0) return null;
  // Se asoma la siguiente tarjeta para que se note que hay más.
  const cardW = Math.min(cards.length > 1 ? width - space.lg * 2 - space.xl : width - space.lg * 2, 420);
  const step = cardW + space.md;
  const current = Math.min(page, cards.length - 1);

  return (
    <SpringIn style={{ marginTop: space.lg }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        scrollEventThrottle={32}
        onScroll={(e) => {
          const next = Math.max(0, Math.min(cards.length - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
          if (next !== page) setPage(next);
        }}
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}
      >
        {cards.map((c) => {
          const title = c.title ?? c.product.name;
          const price = `${c.product.basePrice === 0 ? 'Desde ' : ''}${formatMXN(startingPrice(c.product))}`;
          return (
            <Bounce
              key={c.id}
              haptic
              onPress={() => onOpen(c.product, c.tipo)}
              accessibilityRole="button"
              accessibilityLabel={`${c.badge}: ${title}, ${price}. Pedir`}
              style={[styles.card, { width: cardW }]}
            >
              <View style={styles.badge}>
                <Icon name="star" size={13} color={ink.onHoney} filled />
                <Text style={styles.badgeText}>{c.badge.toUpperCase()}</Text>
              </View>
              <View style={styles.photoBox}>
                <Image source={c.photo} style={styles.photo} resizeMode="cover" accessibilityIgnoresInvertColors />
              </View>
              <View style={styles.foot}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
                    {title}
                  </Text>
                  <Text style={styles.sub} numberOfLines={2}>
                    {c.sub}
                  </Text>
                </View>
                <View style={styles.cta}>
                  {c.product.basePrice === 0 ? <Text style={styles.from}>Desde</Text> : null}
                  <Text style={styles.price}>{formatMXN(startingPrice(c.product))}</Text>
                  <Text style={styles.ctaText}>Pedir</Text>
                </View>
              </View>
            </Bounce>
          );
        })}
      </ScrollView>
      {cards.length > 1 ? (
        <View style={styles.dots}>
          {cards.map((c, i) => (
            <View key={c.id} style={[styles.dot, i === current && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </SpringIn>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.brown, borderRadius: radius.lg, overflow: 'hidden' },
  badge: {
    position: 'absolute', zIndex: 2, top: space.md, left: space.md, flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.honey, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6, gap: 5,
  },
  badgeText: { fontSize: 11, fontWeight: '900', color: colors.onHoney, letterSpacing: 0.8 },
  photoBox: { width: '100%', aspectRatio: 1.08, backgroundColor: colors.photo },
  photo: { width: '100%', height: '100%' },
  foot: { flexDirection: 'row', alignItems: 'center', padding: space.lg, minHeight: 104 },
  title: { fontSize: font.h2, fontWeight: '900', color: colors.white },
  sub: { fontSize: font.small + 1, color: colors.cream, marginTop: 2, lineHeight: 18 },
  cta: { alignItems: 'center', backgroundColor: colors.honey, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.sm, marginLeft: space.md },
  from: { fontSize: 11, fontWeight: '800', color: colors.onHoney },
  price: { fontSize: font.h3, fontWeight: '900', color: colors.onHoney },
  ctaText: { fontSize: font.small, fontWeight: '800', color: colors.onHoney },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.md },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.greige },
  dotOn: { width: 20, backgroundColor: colors.tan },
});
