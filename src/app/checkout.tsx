import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cleanAccess, validateAccess, type AccessInfo } from '@/core/access';
import { soldOutInSelection } from '@/core/availability';
import { validateCheckout, deliveryMessage } from '@/core/checkout';
import { TEST_MODE, phoneDisplay } from '@/core/config';
import { applyCoupon, parseCoupon, SAMPLE_COUPONS, type Coupon } from '@/core/coupons';
import { checkDelivery, deliveryShortfall, minOrderMessage } from '@/core/delivery';
import { closedMessage, isOpenAt } from '@/core/hours';
import { formatMXN } from '@/core/money';
import { getProduct } from '@/core/menu-data';
import { computeTotals, type OrderMode } from '@/core/orders';
import { formatPoints } from '@/core/rewards';
import { AccessForm } from '@/ui/AccessForm';
import type { LatLng } from '@/core/types';
import { normalizePhone } from '@/core/validation';
import { useAvailability } from '@/state/availability';
import { useBranch } from '@/state/branch';
import { useCart } from '@/state/cart';
import { useCheckout } from '@/state/checkout';
import { useOrders } from '@/state/orders';
import { useRewards } from '@/state/rewards';
import { geocodeAddress, getCurrentPoint } from '@/state/location';
import { useSession } from '@/state/session';
import { supabase } from '@/state/supabase';
import { Button, Notice, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

type Place = { point: LatLng; source: 'gps' | 'address' };

function ModeCard({ title, subtitle, selected, onPress }: { title: string; subtitle: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={[styles.modeCard, selected && styles.modeCardOn]}
    >
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.modeTitle}>{title}</Text>
        <Text style={styles.modeSub}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

export default function CheckoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { branch } = useBranch();
  const { lines, subtotal } = useCart();
  const { setDraft } = useCheckout();
  const { activeReward, clearReward, pointsPer10 } = useRewards();
  const { soldOut } = useAvailability();
  const { server } = useOrders();

  const [mode, setMode] = useState<OrderMode>('delivery');
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ? phoneDisplay(user.phone) : '');
  const [street, setStreet] = useState('');
  const [colonia, setColonia] = useState('');
  const [references, setReferences] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [gated, setGated] = useState(false);
  const [access, setAccess] = useState<AccessInfo>({ community: '', method: 'meet_at_gate' });
  const [locating, setLocating] = useState<'gps' | 'address' | null>(null);
  const [locError, setLocError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; description: string; discount: number } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  // Los avisos en rojo aparecen después del primer intento y se quitan solos al corregir.
  const [showErrors, setShowErrors] = useState(false);

  if (lines.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Tu pedido está vacío</Text>
        <View style={{ height: space.lg }} />
        <Button label="Volver al menú" onPress={() => router.dismissAll()} />
      </View>
    );
  }

  const check = place ? checkDelivery(place.point, branch.delivery.center, branch.delivery.radiusKm) : null;
  // Pedido mínimo para domicilio: se mide con lo que de verdad paga de comida (ya con cupón).
  const food = Math.max(subtotal - (coupon?.discount ?? 0), 0);
  const shortfall = deliveryShortfall(food, branch.delivery.minOrder);
  const liveErrors = validateCheckout(
    { mode, name, phone, street, colonia, references, point: place?.point ?? null },
    branch.delivery.center,
    branch.delivery.radiusKm,
    { minOrder: branch.delivery.minOrder, shortfall },
  );
  const accessErrors = mode === 'delivery' && gated ? validateAccess(access) : {};
  const allErrors = { ...liveErrors, ...accessErrors };
  const errors = showErrors ? allErrors : {};
  const submitMsg = showErrors ? Object.values(allErrors)[0] : undefined;
  const discount = coupon?.discount ?? 0;
  const { total, pointsEarned } = computeTotals(subtotal, discount, 0, pointsPer10);
  const open = isOpenAt(new Date(), branch.schedule);
  const goneNames = lines.flatMap((l) => soldOutInSelection(getProduct(l.productId)!, l.selection, soldOut));
  const canPay = (open || TEST_MODE) && goneNames.length === 0;

  const useGps = async () => {
    setLocating('gps');
    setLocError(null);
    const r = await getCurrentPoint();
    setLocating(null);
    if (r.point) setPlace({ point: r.point, source: 'gps' });
    else setLocError(r.error);
  };

  const verifyAddress = async () => {
    if (street.trim().length < 3 || colonia.trim().length < 2) {
      setShowErrors(true);
      return;
    }
    setLocating('address');
    setLocError(null);
    const r = await geocodeAddress(`${street.trim()}, ${colonia.trim()}, Calimaya, Estado de México, México`);
    setLocating(null);
    if (r.point) setPlace({ point: r.point, source: 'address' });
    else setLocError(r.error);
  };

  // Si cambia la dirección escrita, la verificación anterior ya no vale.
  const editAddress = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    if (place?.source === 'address') setPlace(null);
  };

  const applyCode = async () => {
    let list: Coupon[] = TEST_MODE ? SAMPLE_COUPONS : [];
    if (server) {
      // Los cupones los administra el dueño en el servidor: solo se consulta el código que escribió el cliente.
      setCheckingCoupon(true);
      const { data, error } = await supabase.rpc('check_coupon', { p_code: couponInput });
      setCheckingCoupon(false);
      if (error) {
        setCoupon(null);
        setCouponError('No pudimos revisar el cupón. Inténtalo de nuevo.');
        return;
      }
      const found = parseCoupon(data);
      if (found) list = [found, ...list];
    }
    const r = applyCoupon(couponInput, subtotal, list);
    if (r.ok) {
      setCoupon({ code: r.coupon.code, description: r.coupon.description, discount: r.discount });
      setCouponError(null);
    } else {
      setCoupon(null);
      setCouponError(r.reason);
    }
  };

  const submit = () => {
    setShowErrors(true);
    if (Object.keys(allErrors).length > 0) return;
    setDraft({
      mode,
      contact: { name: name.trim(), phone: normalizePhone(phone) },
      delivery:
        mode === 'delivery' && place && check
          ? {
              street: street.trim(),
              colonia: colonia.trim(),
              references: references.trim() || undefined,
              point: place.point,
              distanceKm: check.distanceKm,
              access: gated ? cleanAccess(access) : undefined,
            }
          : undefined,
      couponCode: coupon?.code,
      discount,
    });
    router.push('/payment');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 220 }} keyboardShouldPersistTaps="handled">
        {!open ? (
          <View style={{ marginBottom: space.lg }}>
            <Notice>
              {closedMessage(new Date(), branch.schedule)}
              {TEST_MODE ? ' (En modo de prueba puedes continuar de todas formas.)' : ''}
            </Notice>
          </View>
        ) : null}

        <Text style={styles.section}>¿Cómo lo quieres?</Text>
        <ModeCard
          title="A domicilio"
          subtitle={`Envío gratis a ${branch.delivery.radiusKm} km a la redonda · pedido mínimo ${formatMXN(branch.delivery.minOrder)}`}
          selected={mode === 'delivery'}
          onPress={() => setMode('delivery')}
        />
        {mode === 'delivery' && shortfall > 0 ? (
          <View style={[styles.result, styles.resultBad, { marginTop: space.sm }]}>
            <Text style={[styles.resultText, { color: colors.danger }]}>{minOrderMessage(branch.delivery.minOrder, shortfall)}</Text>
            <View style={{ marginTop: space.md }}>
              <Button label="Agregar más al pedido" variant="honey" onPress={() => router.dismissAll()} />
              <View style={{ height: space.sm }} />
              <Button label="Cambiar a recoger en sucursal" variant="ghost" onPress={() => setMode('pickup')} />
            </View>
          </View>
        ) : null}
        <View style={{ height: space.sm }} />
        <ModeCard title="Recoger en sucursal" subtitle={branch.address} selected={mode === 'pickup'} onPress={() => setMode('pickup')} />

        <Text style={[styles.section, { marginTop: space.xl }]}>Tus datos</Text>
        <TextField label="Nombre" value={name} onChangeText={setName} autoCapitalize="words" error={errors.name} />
        <TextField
          label="Celular"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="10 dígitos"
          error={errors.phone}
          hint={mode === 'delivery' ? 'El repartidor te llamará a este número cuando llegue.' : 'Te avisamos si hay algún detalle con tu pedido.'}
        />

        {mode === 'delivery' ? (
          <View>
            <Text style={[styles.section, { marginTop: space.md }]}>¿Dónde te lo llevamos?</Text>
            <Button
              label={locating === 'gps' ? 'Buscando tu ubicación…' : '📍 Usar mi ubicación actual'}
              variant="honey"
              disabled={locating !== null}
              onPress={useGps}
            />
            <Text style={styles.or}>o escribe tu dirección</Text>
            <TextField label="Calle y número" value={street} onChangeText={editAddress(setStreet)} error={errors.street} />
            <TextField label="Colonia o barrio" value={colonia} onChangeText={editAddress(setColonia)} error={errors.colonia} />
            <TextField
              label="Referencias (opcional)"
              value={references}
              onChangeText={setReferences}
              placeholder="Ej.: portón negro, junto a la tienda"
              multiline
            />
            <Button
              label={locating === 'address' ? 'Verificando…' : 'Verificar mi dirección'}
              variant="ghost"
              disabled={locating !== null}
              onPress={verifyAddress}
            />

            {locError ? <Text style={styles.bad}>{locError}</Text> : null}
            {check ? (
              <View style={[styles.result, check.mode === 'free_delivery' ? styles.resultOk : styles.resultBad]}>
                <Text style={[styles.resultText, { color: check.mode === 'free_delivery' ? colors.success : colors.danger }]}>
                  {deliveryMessage(check, branch.delivery.radiusKm)}
                </Text>
                {check.mode === 'pickup_only' ? (
                  <View style={{ marginTop: space.md }}>
                    <Button label="Cambiar a recoger en sucursal" variant="ghost" onPress={() => setMode('pickup')} />
                  </View>
                ) : null}
              </View>
            ) : errors.point ? (
              <Text style={styles.bad}>{errors.point}</Text>
            ) : null}

            <View style={styles.gatedBox}>
              <Pressable
                onPress={() => setGated((g) => !g)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: gated }}
                style={styles.gatedToggle}
              >
                <View style={[styles.check, gated && styles.checkOn]}>{gated ? <Text style={styles.checkMark}>✓</Text> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modeTitle}>Vivo en fraccionamiento o privada con caseta</Text>
                  <Text style={styles.modeSub}>Así el repartidor llega directo y tu pedido no se retrasa en la entrada.</Text>
                </View>
              </Pressable>
              {gated ? (
                <View style={{ marginTop: space.lg }}>
                  <AccessForm value={access} onChange={setAccess} error={errors.community} allowPass={!server} />
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={styles.pickupBox}>
            <Text style={styles.modeTitle}>Pasa por tu pedido a</Text>
            <Text style={styles.modeSub}>{branch.address}</Text>
            <Text style={styles.modeSub}>Tel. {phoneDisplay(branch.phone)}</Text>
            {branch.hours ? <Text style={styles.modeSub}>Horario: {branch.hours}</Text> : null}
          </View>
        )}

        {activeReward ? (
          <View>
            <Text style={[styles.section, { marginTop: space.xl }]}>Tu recompensa</Text>
            <View style={[styles.result, styles.resultOk, { flexDirection: 'row', alignItems: 'center', marginTop: 0 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.resultText, { color: colors.success }]}>
                  🎁 {activeReward.reward.name}
                  {activeReward.choice ? ` · ${activeReward.choice}` : ''}
                </Text>
                <Text style={styles.modeSub}>
                  Va gratis en este pedido. Se descuentan {formatPoints(activeReward.reward.points)} puntos cuando se aprueba tu pago.
                </Text>
              </View>
              <Pressable onPress={clearReward} hitSlop={10}>
                <Text style={styles.remove}>Quitar</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <Text style={[styles.section, { marginTop: space.xl }]}>Cupón</Text>
        {coupon ? (
          <View style={[styles.result, styles.resultOk, { flexDirection: 'row', alignItems: 'center' }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.resultText, { color: colors.success }]}>
                {coupon.code} aplicado: −{formatMXN(coupon.discount)}
              </Text>
              <Text style={styles.modeSub}>{coupon.description}</Text>
            </View>
            <Pressable
              onPress={() => {
                setCoupon(null);
                setCouponInput('');
              }}
              hitSlop={10}
            >
              <Text style={styles.remove}>Quitar</Text>
            </Pressable>
          </View>
        ) : (
          <View>
            <TextField
              label="¿Tienes un código?"
              value={couponInput}
              onChangeText={setCouponInput}
              autoCapitalize="characters"
              autoCorrect={false}
              error={couponError ?? undefined}
              hint={TEST_MODE ? 'Modo de prueba: puedes probar PRUEBA10 o TEDDY20.' : undefined}
            />
            <Button label={checkingCoupon ? 'Revisando…' : 'Aplicar cupón'} variant="ghost" disabled={checkingCoupon} onPress={() => void applyCode()} />
          </View>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.sumRow}>
          <Text style={styles.sumSmall}>Subtotal</Text>
          <Text style={styles.sumSmall}>{formatMXN(subtotal)}</Text>
        </View>
        {discount > 0 ? (
          <View style={styles.sumRow}>
            <Text style={styles.sumSmall}>Descuento</Text>
            <Text style={[styles.sumSmall, { color: colors.success }]}>−{formatMXN(discount)}</Text>
          </View>
        ) : null}
        <View style={styles.sumRow}>
          <Text style={styles.sumSmall}>Envío</Text>
          <Text style={styles.sumSmall}>{mode === 'delivery' ? 'Gratis' : '—'}</Text>
        </View>
        <View style={[styles.sumRow, { marginTop: space.xs }]}>
          <Text style={styles.sumLabel}>Total</Text>
          <Text style={styles.sumValue}>{formatMXN(total)}</Text>
        </View>
        {pointsEarned > 0 ? <Text style={styles.points}>⭐ Ganarás {formatPoints(pointsEarned)} puntos</Text> : null}
        {goneNames.length > 0 ? <Text style={styles.footerError}>Se agotó {goneNames[0]}. Regresa al pedido para quitarlo.</Text> : null}
        {submitMsg ? <Text style={styles.footerError}>{submitMsg}</Text> : null}
        <View style={{ height: space.sm }} />
        <Button label={`Continuar al pago · ${formatMXN(total)}`} onPress={submit} disabled={!canPay} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginBottom: space.md },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.cream,
    padding: space.lg,
    minHeight: 72,
  },
  modeCardOn: { borderColor: colors.brown, backgroundColor: '#FBF8EF' },
  modeTitle: { fontSize: font.body, fontWeight: '800', color: colors.text },
  modeSub: { fontSize: font.small, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.tan,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.md,
  },
  radioOn: { borderColor: colors.brown },
  radioDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.brown },
  or: { textAlign: 'center', color: colors.textSoft, fontSize: font.small, fontWeight: '600', marginVertical: space.lg },
  bad: { color: colors.danger, fontSize: font.small, fontWeight: '600', marginTop: space.md, lineHeight: 20 },
  result: { borderRadius: radius.md, padding: space.md, marginTop: space.md, borderWidth: 1 },
  resultOk: { backgroundColor: '#EEF6EE', borderColor: '#BFDDBF' },
  resultBad: { backgroundColor: '#FBEDEC', borderColor: '#EBC3C0' },
  resultText: { fontSize: font.body - 1, fontWeight: '700', lineHeight: 22 },
  remove: { color: colors.danger, fontSize: font.body - 1, fontWeight: '700', marginLeft: space.md },
  gatedBox: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    padding: space.lg,
    marginTop: space.xl,
  },
  gatedToggle: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  check: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.tan,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.md,
  },
  checkOn: { backgroundColor: colors.brown, borderColor: colors.brown },
  checkMark: { color: colors.white, fontWeight: '800', fontSize: 15, lineHeight: 18 },
  pickupBox: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    padding: space.lg,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderTopColor: colors.cream,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumSmall: { fontSize: font.small + 1, color: colors.textSoft, fontWeight: '600' },
  sumLabel: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  sumValue: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  points: { fontSize: font.small, color: colors.brownMid, fontWeight: '700' },
  footerError: { color: colors.danger, fontSize: font.small, fontWeight: '700', marginTop: space.xs },
});
