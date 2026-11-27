import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRANCH, BUSINESS } from '@/core/config';
import { CATEGORIES, productsByCategory } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { startingPrice } from '@/core/options';
import type { Product } from '@/core/types';
import { useCart } from '@/state/cart';
import { useRewards } from '@/state/rewards';
import { useSession } from '@/state/session';
import { Chip, Logo } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

export default function MenuScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { count, subtotal, add } = useCart();
  const { activeReward } = useRewards();
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id);

  const category = CATEGORIES.find((c) => c.id === categoryId) ?? CATEGORIES[0];
  const products = productsByCategory(category.id);

  const open = (p: Product) => router.push({ pathname: '/product/[id]', params: { id: p.id } });

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={styles.header}>
        <Logo size={48} />
        <View style={{ marginLeft: space.md, flex: 1 }}>
          <Text style={styles.hello}>Hola, {user?.name.split(' ')[0]}</Text>
          <Text style={styles.branch} numberOfLines={1}>
            {BUSINESS.name} · {BRANCH.name}
          </Text>
        </View>
      </View>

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
        data={products}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: space.lg, paddingBottom: count > 0 ? 110 : space.xl }}
        ListHeaderComponent={
          <View style={{ marginBottom: space.md }}>
            <Text style={styles.sectionTitle}>{category.name}</Text>
            {category.subtitle ? <Text style={styles.sectionSub}>{category.subtitle}</Text> : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
        renderItem={({ item }) => {
          const simple = item.optionGroups.length === 0;
          return (
            <Pressable
              onPress={() => open(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, desde ${formatMXN(startingPrice(item))}`}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.9 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.name}</Text>
                {item.description ? (
                  <Text style={styles.desc} numberOfLines={3}>
                    {item.description}
                  </Text>
                ) : null}
                <Text style={styles.price}>
                  {simple ? '' : 'Desde '}
                  {formatMXN(startingPrice(item))}
                </Text>
              </View>
              {simple ? (
                <Pressable
                  accessibilityLabel={`Agregar ${item.name}`}
                  onPress={() => add(item, {}, 1)}
                  style={styles.addBtn}
                  hitSlop={8}
                >
                  <Text style={styles.addText}>+</Text>
                </Pressable>
              ) : (
                <Text style={styles.chevron}>›</Text>
              )}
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
  rewardBannerText: { color: colors.success, fontSize: font.small + 1, fontWeight: '700', lineHeight: 20 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md },
  hello: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  branch: { fontSize: font.small, color: colors.textSoft },
  sectionTitle: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  sectionSub: { fontSize: font.small, color: colors.textSoft, marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    padding: space.lg,
    minHeight: 84,
  },
  name: { fontSize: font.h3, fontWeight: '700', color: colors.text },
  desc: { fontSize: font.small, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  price: { fontSize: font.body, fontWeight: '800', color: colors.brownMid, marginTop: space.sm },
  chevron: { fontSize: 32, color: colors.tan, marginLeft: space.md },
  addBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.honey,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space.md,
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
