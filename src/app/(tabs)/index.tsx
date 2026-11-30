import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BUSINESS } from '@/core/config';
import { CATEGORIES, productsByCategory } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { startingPrice } from '@/core/options';
import type { Product } from '@/core/types';
import { useBranch } from '@/state/branch';
import { useCart } from '@/state/cart';
import { useAvailability } from '@/state/availability';
import { useRewards } from '@/state/rewards';
import { useSession } from '@/state/session';
import { Chip, Logo } from '@/ui/components';
import { productImage } from '@/ui/product-images';
import { colors, font, radius, space } from '@/ui/theme';

export default function MenuScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { count, subtotal, add } = useCart();
  const { activeReward } = useRewards();
  const { isSoldOut } = useAvailability();
  const { branch, source, detecting, notice, autoDetect } = useBranch();
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id);

  // Al abrir la app, elige sola la sucursal más cercana (una vez por sesión).
  useEffect(() => {
    autoDetect();
  }, [autoDetect]);

  const category = CATEGORIES.find((c) => c.id === categoryId) ?? CATEGORIES[0];
  const products = productsByCategory(category.id);

  const open = (p: Product) => router.push({ pathname: '/product/[id]', params: { id: p.id } });

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={styles.header}>
        <Logo size={48} />
        <View style={{ marginLeft: space.md, flex: 1 }}>
          <Text style={styles.hello}>Hola, {user?.name.split(' ')[0]}</Text>
          <Pressable
            onPress={() => router.push('/branch')}
            accessibilityRole="button"
            accessibilityLabel={`Sucursal ${branch.name}. Cambiar sucursal`}
            hitSlop={8}
          >
            <Text style={styles.branch} numberOfLines={1}>
              📍 {BUSINESS.name} · {branch.name} <Text style={styles.change}>· Cambiar</Text>
            </Text>
          </Pressable>
        </View>
      </View>

      {source === 'default' && !detecting ? (
        <Pressable onPress={() => router.push('/branch')} accessibilityRole="button" style={styles.pickBanner}>
          <Text style={styles.pickBannerText}>{notice ?? '📍 Elige tu sucursal.'} Toca para elegir.</Text>
        </Pressable>
      ) : null}

      {activeReward ? (
        <Pressable onPress={() => router.navigate('/rewards')} accessibilityRole="button" style={styles.rewardBanner}>
          <Text style={styles.rewardBannerText}>
            🎁 Tu {activeReward.reward.name}
            {activeReward.choice ? ` (${activeReward.choice})` : ''} va gratis en tu siguiente pedido
          </Text>
        </Pressable>
      ) : null}

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}
        >
          {CATEGORIES.map((c) => (
            <Chip key={c.id} label={c.name} selected={c.id === categoryId} onPress={() => setCategoryId(c.id)} />
          ))}
        </ScrollView>
      </View>

      <FlatList
        // Cuadrícula de 2 columnas; si la cantidad es impar se agrega un hueco para que el último no se estire.
        data={products.length % 2 === 1 ? [...products, null] : products}
        keyExtractor={(p, i) => p?.id ?? `hueco-${i}`}
        numColumns={2}
        key={category.id}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ padding: space.lg, paddingBottom: count > 0 ? 110 : space.xl }}
        ListHeaderComponent={
          <View style={{ marginBottom: space.md }}>
            <Text style={styles.sectionTitle}>{category.name}</Text>
            {category.subtitle ? <Text style={styles.sectionSub}>{category.subtitle}</Text> : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        renderItem={({ item }) => {
          if (!item) return <View style={{ flex: 1 }} />;
          const simple = item.optionGroups.length === 0;
          const photo = productImage(item.id);
          const out = isSoldOut(item.id);
          return (
            <Pressable
              onPress={out ? undefined : () => open(item)}
              accessibilityState={{ disabled: out }}
              accessibilityRole="button"
              accessibilityLabel={out ? `${item.name}, agotado` : `${item.name}, desde ${formatMXN(startingPrice(item))}`}
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
            >
              <View style={styles.photoBox}>
                {photo ? (
                  <Image
                    source={photo}
                    style={[styles.photo, out && { opacity: 0.35 }]}
                    resizeMode="contain"
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <Text style={{ fontSize: 48 }}>🍗</Text>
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
                  <Text style={[styles.price, out && { color: colors.textSoft, textDecorationLine: 'line-through' }]}>
                    {simple ? '' : 'Desde '}
                    {formatMXN(startingPrice(item))}
                  </Text>
                  {simple && !out ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Agregar ${item.name}`}
                      onPress={() => add(item, {}, 1)}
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
        }}
      />

      {count > 0 ? (
        <Pressable onPress={() => router.push('/cart')} style={styles.cartBar} accessibilityRole="button">
          <View style={styles.cartCount}>
            <Text style={styles.cartCountText}>{count}</Text>
          </View>
          <Text style={styles.cartLabel}>Ver mi pedido</Text>
          <Text style={styles.cartTotal}>{formatMXN(subtotal)}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rewardBanner: {
    backgroundColor: '#EEF6EE',
    borderColor: '#BFDDBF',
    borderWidth: 1,
    borderRadius: radius.md,
    marginHorizontal: space.lg,
    padding: space.md,
  },
  pickBanner: {
    backgroundColor: colors.cream,
    borderRadius: radius.md,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.md,
  },
  pickBannerText: { color: colors.brown, fontSize: font.small + 1, fontWeight: '700', lineHeight: 20 },
  rewardBannerText: { color: colors.success, fontSize: font.small + 1, fontWeight: '700', lineHeight: 20 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md },
  hello: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  change: { fontWeight: '800', color: colors.brownMid },
  branch: { fontSize: font.small, color: colors.textSoft },
  sectionTitle: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  sectionSub: { fontSize: font.small, color: colors.textSoft, marginTop: 2 },
  card: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    overflow: 'hidden',
  },
  photoBox: { aspectRatio: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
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
  addText: { fontSize: 28, fontWeight: '700', color: colors.brown, lineHeight: 32 },
  cartBar: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: space.lg,
    minHeight: 56,
    borderRadius: radius.md,
    backgroundColor: colors.brown,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
  },
  cartCount: {
    minWidth: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.honey,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  cartCountText: { fontWeight: '800', color: colors.brown, fontSize: font.small },
  cartLabel: { flex: 1, color: colors.white, fontSize: font.body, fontWeight: '700', marginLeft: space.md },
  cartTotal: { color: colors.white, fontSize: font.body, fontWeight: '800' },
});
