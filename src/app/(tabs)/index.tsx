import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BUSINESS } from '@/core/config';
import { CATEGORIES, productsByCategory } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { startingPrice } from '@/core/options';
import { formatPoints } from '@/core/rewards';
import type { Product } from '@/core/types';
import { useBranch } from '@/state/branch';
import { useCart } from '@/state/cart';
import { useMenu } from '@/state/menu';
import { useRewards } from '@/state/rewards';
import { useSession } from '@/state/session';
import { trackedOrders } from '@/core/progress';
import { statusLabel } from '@/core/orders';
import { useOrders } from '@/state/orders';
import { Logo } from '@/ui/components';
import { Icon, IconLabel } from '@/ui/Icon';
import { Odometer } from '@/ui/Odometer';
import { AnimatedFill, Bounce, MapLines, SpringIn } from '@/ui/motion';
import { CartBar } from '@/ui/CartBar';
import { ProductCard } from '@/ui/ProductCard';
import { productImage, SMASH_DOBLE_HERO } from '@/ui/product-images';
import { colors, font, radius, space } from '@/ui/theme';

/** Icono de QR dibujado con cuadritos (sin imágenes ni librerías). */
function QrGlyph({ size = 22, color = colors.brown }: { size?: number; color?: string }) {
  const u = size / 7;
  const block = (left: number, top: number) => (
    <View
      style={{ position: 'absolute', left: left * u, top: top * u, width: 3 * u, height: 3 * u, borderWidth: u * 0.8, borderColor: color, borderRadius: u * 0.5 }}
    />
  );
  const dot = (left: number, top: number) => (
    <View style={{ position: 'absolute', left: left * u, top: top * u, width: u * 1.1, height: u * 1.1, backgroundColor: color, borderRadius: u * 0.2 }} />
  );
  return (
    <View style={{ width: size, height: size }}>
      {block(0, 0)}
      {block(4, 0)}
      {block(0, 4)}
      {dot(4.2, 4.2)}
      {dot(5.9, 5.9)}
      {dot(5.9, 4.2)}
    </View>
  );
}

const FEATURED_COUNT = 4;

export default function HomeScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useSession();
  const { count, subtotal } = useCart();
  const { balance, catalog, activeReward } = useRewards();
  const { orders } = useOrders();
  const activeOrder = trackedOrders(orders)[0];
  const { branch, source, detecting, notice, autoDetect } = useBranch();
  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id);

  // Al abrir la app, elige sola la sucursal más cercana (una vez por sesión).
  useEffect(() => {
    autoDetect();
  }, [autoDetect]);

  const category = CATEGORIES.find((c) => c.id === categoryId) ?? CATEGORIES[0];
  const { version: menuVersion } = useMenu();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const featured = useMemo(() => productsByCategory(category.id).slice(0, FEATURED_COUNT), [category.id, menuVersion]);
  // Miniatura de cada categoría: la foto del primer producto que la tenga.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const thumbFor = (catId: string) => productsByCategory(catId).map((p) => productImage(p.id, p.imageUrl)).find(Boolean);
  // La más vendida de la sucursal (Smash Doble, solo donde se vende).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bestSeller = useMemo(() => productsByCategory('burgers').find((p) => p.id === 'smash-doble'), [menuVersion]);
  const open = (p: Product) => router.push({ pathname: '/product/[id]', params: { id: p.id } });
  const goMenu = (cat?: string) => router.navigate(cat ? { pathname: '/menu', params: { cat } } : '/menu');

  // Próxima recompensa: la más cercana que todavía no alcanza; si ya alcanza todas, la más cara.
  const sorted = useMemo(() => [...catalog].sort((a, b) => a.points - b.points), [catalog]);
  const next = sorted.find((r) => r.points > balance) ?? sorted[sorted.length - 1];
  const pct = next ? Math.min(1, balance / next.points) : 0;
  const remaining = next ? Math.max(0, next.points - balance) : 0;

  const bannerW = Math.min(width * 0.78, 330);

  // Las pestañas se quedan montadas aunque no se vean: solo dibuja la que está al frente.
  if (!focused) return <View style={{ flex: 1 }} />;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: count > 0 ? 110 : space.xxl }} showsVerticalScrollIndicator={false}>
        {/* 1) Encabezado marrón con curva asimétrica */}
        <View style={[styles.header, { paddingTop: insets.top + space.md }]}>
          <MapLines />
          <View style={styles.headerRow}>
            <View style={styles.avatar}>
              <Logo size={52} />
            </View>
            <View style={{ flex: 1, marginLeft: space.md }}>
              <Text style={styles.hello}>{user ? `Hola, ${user.name.split(' ')[0]}` : '¡Bienvenido!'}</Text>
              <Pressable
                onPress={() => router.push('/branch')}
                accessibilityRole="button"
                accessibilityLabel={`Sucursal ${branch.name}. Cambiar sucursal`}
                hitSlop={8}
              >
                <IconLabel icon="pin" size={15} color={colors.cream} iconColor={colors.honey} textStyle={styles.branch}>
                  {BUSINESS.name} • {branch.name}
                </IconLabel>
                <Text style={styles.change}>Cambiar sucursal</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => router.push('/tarjeta')}
              accessibilityRole="button"
              accessibilityLabel="Mi tarjeta con código QR"
              style={styles.qrBtn}
              hitSlop={6}
            >
              <QrGlyph />
            </Pressable>
          </View>
        </View>

        {source === 'default' && !detecting ? (
          <Pressable onPress={() => router.push('/branch')} accessibilityRole="button" style={styles.pickBanner}>
            <IconLabel icon="pin" size={16} textStyle={styles.pickBannerText}>
              {notice ?? 'Elige tu sucursal.'} Toca para elegir.
            </IconLabel>
          </Pressable>
        ) : null}

        {activeOrder ? (
          <SpringIn>
            <Bounce
              haptic
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: activeOrder.id } })}
              accessibilityRole="button"
              accessibilityLabel={`Pedido ${activeOrder.number} en curso. Ver seguimiento`}
              style={styles.activeOrder}
            >
              <View style={styles.activeIcon}>
                <Icon name={activeOrder.mode === 'delivery' ? 'bike' : 'bag'} size={22} color={colors.brown} />
              </View>
              <View style={{ flex: 1, marginLeft: space.md }}>
                <Text style={styles.activeKicker}>Pedido en curso · #{activeOrder.number}</Text>
                <Text style={styles.activeTitle} numberOfLines={1}>
                  {statusLabel(activeOrder.status, activeOrder.mode)}
                </Text>
              </View>
              <Text style={styles.activeGo}>Ver seguimiento</Text>
            </Bounce>
          </SpringIn>
        ) : null}

        {activeReward ? (
          <Pressable onPress={() => router.navigate('/rewards')} accessibilityRole="button" style={styles.rewardBanner}>
            <IconLabel icon="gift" size={18} color={colors.success} textStyle={styles.rewardBannerText}>
              Tu {activeReward.reward.name}
              {activeReward.choice ? ` (${activeReward.choice})` : ''} va gratis en tu siguiente pedido
            </IconLabel>
          </Pressable>
        ) : null}

        <Pressable onPress={() => router.push('/reservar')} accessibilityRole="button" style={styles.tableBanner}>
          <IconLabel icon="chef" size={18} color={colors.brown} textStyle={styles.tableBannerText}>
            ¿Quieres comer en la sucursal? Pide tu lugar
          </IconLabel>
        </Pressable>

        {/* 2) La más vendida: portada grande con la foto */}
        {bestSeller ? (
          <SpringIn style={{ marginHorizontal: space.lg, marginTop: space.lg }}>
            <Bounce
              haptic
              onPress={() => open(bestSeller)}
              accessibilityRole="button"
              accessibilityLabel={`La más vendida: ${bestSeller.name}, ${formatMXN(startingPrice(bestSeller))}. Pedir`}
              style={styles.hero}
            >
              <View style={styles.heroBadge}>
                <Icon name="star" size={13} color={colors.brown} filled />
                <Text style={styles.heroBadgeText}>LA MÁS VENDIDA</Text>
              </View>
              <SpringIn delay={150} style={styles.heroPhotoBox}>
                <Image source={SMASH_DOBLE_HERO} style={styles.heroPhoto} resizeMode="cover" accessibilityIgnoresInvertColors />
              </SpringIn>
              <View style={styles.heroFoot}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroTitle}>{bestSeller.name}</Text>
                  <Text style={styles.heroSub}>Doble carne, doble queso y mermelada de tocino</Text>
                </View>
                <View style={styles.heroCta}>
                  <Text style={styles.heroPrice}>{formatMXN(startingPrice(bestSeller))}</Text>
                  <Text style={styles.heroCtaText}>Pedir</Text>
                </View>
              </View>
            </Bounce>
          </SpringIn>
        ) : null}

        {/* 2b) Tarjetas destacadas deslizables */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={bannerW + space.md}
          decelerationRate="fast"
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingVertical: space.lg }}
        >
          <Pressable
            onPress={() => goMenu('alitas')}
            accessibilityRole="button"
            accessibilityLabel="Especiales: alitas y boneless"
            style={[styles.banner, { width: bannerW, backgroundColor: colors.honey }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.bannerKicker, { color: colors.brownMid }]}>Especiales</Text>
              <Text style={styles.bannerTitle}>Alitas & Boneless</Text>
              <Text style={styles.bannerSub}>22 salsas o sin salsa</Text>
              <View style={styles.bannerCta}>
                <Text style={styles.bannerCtaText}>Pedir</Text>
              </View>
            </View>
            <SpringIn delay={120} style={styles.bannerPhotoFrame}>
              <Image source={productImage('alitas-boneless')} style={styles.bannerPhoto} resizeMode="contain" accessibilityIgnoresInvertColors />
            </SpringIn>
          </Pressable>
          <View style={{ width: space.md }} />
          <Pressable
            onPress={() => goMenu('burgers')}
            accessibilityRole="button"
            accessibilityLabel="Combos Teddy: hamburguesa, papas y bebida"
            style={[styles.banner, { width: bannerW, backgroundColor: colors.brown }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.bannerKicker, { color: colors.honey }]}>Combos Teddy</Text>
              <Text style={[styles.bannerTitle, { color: colors.white }]}>Hamburguesa + papas + bebida</Text>
              <Text style={[styles.bannerSub, { color: colors.cream }]}>Hazla combo por $79</Text>
              <View style={[styles.bannerCta, { backgroundColor: colors.honey }]}>
                <Text style={styles.bannerCtaText}>Ver combos</Text>
              </View>
            </View>
            <SpringIn delay={220} style={styles.bannerPhotoFrame}>
              <Image source={productImage('teddy-burger')} style={styles.bannerPhoto} resizeMode="contain" accessibilityIgnoresInvertColors />
            </SpringIn>
          </Pressable>
        </ScrollView>

        {/* 3) Categorías en píldora */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg }}>
          {CATEGORIES.map((c) => {
            const on = c.id === categoryId;
            return (
              <Bounce
                key={c.id}
                haptic
                onPress={() => setCategoryId(c.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.pill, on && styles.pillOn]}
              >
                {thumbFor(c.id) ? <Image source={thumbFor(c.id)} style={styles.pillThumb} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
                <Text style={[styles.pillText, on && { color: colors.white }]}>{c.name}</Text>
              </Bounce>
            );
          })}
        </ScrollView>

        {/* 4) Puntos y recompensas */}
        <Pressable
          onPress={() => router.navigate('/rewards')}
          accessibilityRole="button"
          accessibilityLabel={`${formatPoints(balance)} puntos. Ver mis puntos`}
          style={styles.loyalty}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.loyaltyKicker}>Tus puntos</Text>
            <Odometer text={`${formatPoints(balance)} pts`} size={32} color={colors.brown} />
            <Text style={styles.loyaltyMsg}>¡Tu próxima recompensa te espera!</Text>
            <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}>
              <AnimatedFill pct={Math.max(pct, balance > 0 ? 0.04 : 0)} color={colors.tan} track={colors.cream} />
            </View>
            <Text style={styles.loyaltyFoot}>
              {next ? (remaining > 0 ? `Te faltan ${formatPoints(remaining)} pts para ${next.name}` : `Ya alcanzas ${next.name}. ¡Canjéala!`) : 'Gana puntos con cada pedido'}
            </Text>
          </View>
          <View style={styles.coins}>
            <Image source={require('../../../assets/images/logo.png')} style={styles.coinLogo} accessibilityIgnoresInvertColors />
            <View style={[styles.coin, { right: -2, top: 2 }]}>
              <Icon name="star" size={17} color={colors.brown} filled />
            </View>
            <View style={[styles.coin, { left: -4, bottom: 0, width: 26, height: 26, borderRadius: 13 }]}>
              <Icon name="star" size={12} color={colors.brown} filled />
            </View>
          </View>
        </Pressable>

        {/* 5) Productos destacados */}
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{category.name}</Text>
          <Pressable onPress={() => goMenu(category.id)} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.seeAll}>Ver todo →</Text>
          </Pressable>
        </View>
        <View style={styles.grid}>
          {featured.map((p) => (
            <View key={p.id} style={styles.gridItem}>
              <ProductCard item={p} onOpen={open} />
            </View>
          ))}
        </View>
      </ScrollView>

      <CartBar />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.brown, borderRadius: radius.lg, overflow: 'hidden' },
  heroBadge: {
    position: 'absolute', zIndex: 2, top: space.md, left: space.md, flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.honey, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6, gap: 5,
  },
  heroBadgeText: { fontSize: 11, fontWeight: '900', color: colors.brown, letterSpacing: 0.8 },
  heroPhotoBox: { width: '100%', aspectRatio: 1.15, backgroundColor: colors.white },
  heroPhoto: { width: '100%', height: '100%' },
  heroFoot: { flexDirection: 'row', alignItems: 'center', padding: space.lg },
  heroTitle: { fontSize: font.h2, fontWeight: '900', color: colors.white },
  heroSub: { fontSize: font.small + 1, color: colors.cream, marginTop: 2, lineHeight: 18 },
  heroCta: { alignItems: 'center', backgroundColor: colors.honey, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.sm, marginLeft: space.md },
  heroPrice: { fontSize: font.h3, fontWeight: '900', color: colors.brown },
  heroCtaText: { fontSize: font.small, fontWeight: '800', color: colors.brown },
  header: {
    backgroundColor: colors.brown,
    overflow: 'hidden',
    paddingHorizontal: space.lg,
    paddingBottom: space.xl + space.sm,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 76,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { borderRadius: 30, borderWidth: 2, borderColor: colors.honey, overflow: 'hidden' },
  hello: { fontSize: font.h2, fontWeight: '800', color: colors.white },
  branch: { fontSize: font.small, color: colors.cream, marginTop: 2 },
  change: { fontSize: font.small, fontWeight: '800', color: colors.honey, marginTop: 1 },
  qrBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.honey, alignItems: 'center', justifyContent: 'center', marginLeft: space.sm },
  activeOrder: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.honey, borderRadius: radius.lg, marginHorizontal: space.lg, marginTop: space.md, padding: space.md },
  activeIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  activeKicker: { color: colors.brownMid, fontSize: font.small - 1, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  activeTitle: { color: colors.brown, fontSize: font.h3, fontWeight: '900', marginTop: 1 },
  activeGo: { color: colors.brown, fontSize: font.small, fontWeight: '800' },
  pickBanner: { backgroundColor: colors.cream, borderRadius: radius.md, marginHorizontal: space.lg, marginTop: space.md, padding: space.md },
  pickBannerText: { color: colors.brown, fontSize: font.small + 1, fontWeight: '700', lineHeight: 20 },
  rewardBanner: {
    backgroundColor: '#EEF6EE',
    borderColor: '#BFDDBF',
    borderWidth: 1,
    borderRadius: radius.md,
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.md,
  },
  tableBanner: { marginHorizontal: space.lg, marginTop: space.sm, backgroundColor: colors.cream, borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.md, minHeight: 48, justifyContent: 'center' },
  tableBannerText: { color: colors.brown, fontSize: font.small + 1, fontWeight: '700' },
  rewardBannerText: { color: colors.success, fontSize: font.small + 1, fontWeight: '700', lineHeight: 20 },
  banner: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, padding: space.lg, minHeight: 168, overflow: 'hidden' },
  bannerKicker: { fontSize: font.small, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  bannerTitle: { fontSize: font.h3 + 1, fontWeight: '900', color: colors.brown, marginTop: 2, lineHeight: 25 },
  bannerSub: { fontSize: font.small, color: colors.brownMid, marginTop: space.xs },
  bannerCta: { alignSelf: 'flex-start', backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: space.sm, marginTop: space.md },
  bannerCtaText: { color: colors.brown, fontSize: font.small, fontWeight: '800' },
  // Sin recuadro blanco: la foto se integra al fondo de la tarjeta con una sombra suave.
  bannerPhotoFrame: { width: 124, height: 140, marginLeft: space.sm, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } },
  bannerPhoto: { width: '100%', height: '100%' },
  pill: { backgroundColor: colors.cream, borderRadius: radius.pill, paddingLeft: 6, paddingRight: space.lg, paddingVertical: 6, marginRight: space.sm, minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  pillThumb: { width: 36, height: 36, borderRadius: 18, marginRight: 8, backgroundColor: colors.white },
  pillOn: { backgroundColor: colors.brown },
  pillText: { color: colors.brown, fontSize: font.small + 1, fontWeight: '800' },
  loyalty: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.cream,
    borderWidth: 1,
    borderRadius: radius.lg,
    marginHorizontal: space.lg,
    marginTop: space.xl,
    padding: space.lg,
  },
  loyaltyKicker: { color: colors.textSoft, fontSize: font.small, fontWeight: '700' },
  loyaltyPoints: { color: colors.brown, fontSize: 32, fontWeight: '900', marginTop: 2 },
  loyaltyMsg: { color: colors.brownMid, fontSize: font.small + 1, fontWeight: '700', marginTop: 2 },
  track: { marginTop: space.md },
  loyaltyFoot: { color: colors.textSoft, fontSize: font.small, marginTop: space.sm },
  coins: { width: 84, height: 84, marginLeft: space.md, alignItems: 'center', justifyContent: 'center' },
  coinLogo: { width: 72, height: 72, borderRadius: 36 },
  coin: { position: 'absolute', width: 32, height: 32, borderRadius: 16, backgroundColor: colors.honey, borderWidth: 2, borderColor: colors.tan, alignItems: 'center', justifyContent: 'center' },
  coinText: { color: colors.brown, fontSize: 16, fontWeight: '900' },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: space.lg, marginTop: space.xl, marginBottom: space.md },
  sectionTitle: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  seeAll: { fontSize: font.small + 1, fontWeight: '800', color: colors.brownMid },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.lg, gap: space.md },
  gridItem: { width: '47.5%' },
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
  cartCount: { minWidth: 30, height: 30, borderRadius: 15, backgroundColor: colors.honey, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  cartCountText: { fontWeight: '800', color: colors.brown, fontSize: font.small },
  cartLabel: { flex: 1, color: colors.white, fontSize: font.body, fontWeight: '700', marginLeft: space.md },
  cartTotal: { color: colors.white, fontSize: font.body, fontWeight: '800' },
});
