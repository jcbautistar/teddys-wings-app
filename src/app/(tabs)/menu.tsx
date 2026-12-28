import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRANCHES, BUSINESS } from '@/core/config';
import { closureMessage } from '@/core/closure';
import { demandMessage } from '@/core/demand';
import { CATEGORIES, productsByCategory } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import type { Product } from '@/core/types';
import { useBranch } from '@/state/branch';
import { useCart } from '@/state/cart';
import { useClosure } from '@/state/closure';
import { useDemand } from '@/state/demand';
import { useRewards } from '@/state/rewards';
import { useSession } from '@/state/session';
import { Chip, Logo } from '@/ui/components';
import { CartBar } from '@/ui/CartBar';
import { ProductCard } from '@/ui/ProductCard';
import { productImage } from '@/ui/product-images';
import { IconLabel } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet, surface } from '@/ui/theme';

export default function MenuScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { count, subtotal, add } = useCart();
  const { activeReward } = useRewards();
  const { branch, source, detecting, notice, autoDetect } = useBranch();
  const demand = useDemand(branch.id);
  const { closure } = useClosure(branch.id);
  const { cat } = useLocalSearchParams<{ cat?: string }>();
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id);
  // Si vienen desde el Inicio (tarjeta o categoría), abre directo esa categoría.
  useEffect(() => {
    if (typeof cat === 'string' && CATEGORIES.some((c) => c.id === cat)) setCategoryId(cat);
  }, [cat]);

  // Al abrir la app, elige sola la sucursal más cercana (una vez por sesión).
  useEffect(() => {
    autoDetect();
  }, [autoDetect]);

  const category = CATEGORIES.find((c) => c.id === categoryId) ?? CATEGORIES[0];
  const products = productsByCategory(category.id);

  const open = (p: Product) => router.push({ pathname: '/product/[id]', params: { id: p.id } });

  // Las pestañas se quedan montadas aunque no se vean: solo dibuja la que está al frente.
  if (!focused) return <View style={{ flex: 1 }} />;

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={styles.header}>
        <Logo size={48} />
        <View style={{ marginLeft: space.md, flex: 1 }}>
          <Text style={styles.hello}>{user ? `Hola, ${user.name.split(' ')[0]}` : '¡Bienvenido!'}</Text>
          <Pressable
            onPress={() => router.push('/branch')}
            accessibilityRole="button"
            accessibilityLabel={`Sucursal ${branch.name}. Cambiar sucursal`}
            hitSlop={8}
          >
            <IconLabel icon="pin" textStyle={styles.branch}>
              {BUSINESS.name} · {branch.name} <Text style={styles.change}>· Cambiar</Text>
            </IconLabel>
          </Pressable>
        </View>
      </View>

      {source === 'default' && !detecting && BRANCHES.filter((b) => !b.comingSoon).length > 1 ? (
        <Pressable onPress={() => router.push('/branch')} accessibilityRole="button" style={styles.pickBanner}>
          <Text style={styles.pickBannerText}>{notice ?? 'Elige tu sucursal.'} Toca para elegir.</Text>
        </Pressable>
      ) : null}

      {closure ? (
        <View style={[styles.demandBanner, { backgroundColor: surface.danger }]}>
          <Text style={[styles.demandText, { color: ink.white }]}>{closureMessage(closure, Date.now(), branch.schedule)}</Text>
        </View>
      ) : null}

      {demand.level === 'high' && !closure ? (
        <View style={styles.demandBanner}>
          <Text style={styles.demandText}>🔥 Alta demanda. {demandMessage(demand)}</Text>
        </View>
      ) : null}

      {activeReward ? (
        <Pressable onPress={() => router.navigate('/rewards')} accessibilityRole="button" style={styles.rewardBanner}>
          <IconLabel icon="gift" textStyle={styles.rewardBannerText}>
            Tu {activeReward.reward.name}
            {activeReward.choice ? ` (${activeReward.choice})` : ''} va gratis en tu siguiente pedido
          </IconLabel>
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
        renderItem={({ item }) => (item ? <ProductCard item={item} onOpen={open} /> : <View style={{ flex: 1 }} />)}
      />

      <CartBar />
    </View>
  );
}

const styles = StyleSheet.create({
  demandBanner: { backgroundColor: '#FFF1CC', marginHorizontal: space.lg, marginBottom: space.sm, borderRadius: radius.md, padding: space.md },
  demandText: { color: '#8A5A00', fontSize: font.small + 1, fontWeight: '700', lineHeight: 20 },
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
  cartCountText: { fontWeight: '800', color: colors.onHoney, fontSize: font.small },
  cartLabel: { flex: 1, color: colors.white, fontSize: font.body, fontWeight: '700', marginLeft: space.md },
  cartTotal: { color: colors.white, fontSize: font.body, fontWeight: '800' },
});
