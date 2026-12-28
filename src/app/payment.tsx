import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CASH_PAYMENTS_ENABLED, TEST_MODE, WEB_URL } from '@/core/config';
import { getProduct } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { computeTotals, rewardLine, toOrderLines } from '@/core/orders';
import { formatPoints } from '@/core/rewards';
import { cashInstruction, parseCashAmount, validateCashChangeFor, type PaymentMethod } from '@/core/payment';
import { buildPlaceRequest } from '@/core/server-orders';
import { useBranch } from '@/state/branch';
import { useCardProvider } from '@/state/card-provider';
import { useCart } from '@/state/cart';
import { useCheckout } from '@/state/checkout';
import { useOrders } from '@/state/orders';
import { useRewards } from '@/state/rewards';
import { Button, Card, Notice } from '@/ui/components';
import { CashFields } from '@/ui/CashFields';
import { openCheckout } from '@/ui/open-checkout';
import { Icon, IconLabel, type IconName } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

/** Identificador de este intento de pedido: si se reintenta por mala señal, el servidor no lo duplica. */
const newClientRef = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/**
 * Pantalla de pago. Dos formas de pagar:
 *  - Tarjeta: con Mercado Pago (cobro real) se crea el pedido "esperando pago" y se lleva al cliente a pagar; mientras el servidor
 *    esté en pruebas es simulada.
 *  - Efectivo: se paga al recibir. Primero el cliente dice su código y después entrega el dinero; el equipo marca "efectivo recibido".
 * Si la tarjeta no pasa, aquí mismo se ofrece pagar en efectivo.
 * El resto del flujo (crear pedido, puntos, limpiar carrito) ya es el real.
 */
export default function PaymentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { lines, subtotal, clear } = useCart();
  const { draft, setDraft, setAddition } = useCheckout();
  const { place, server } = useOrders();
  const provider = useCardProvider(server);
  const { branch } = useBranch();
  const { earnFromOrder, activeReward, redeemActive, pointsPer10 } = useRewards();
  const [declined, setDeclined] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [cashWith, setCashWith] = useState('');
  const [cashError, setCashError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const busy = useRef(false);
  const scroller = useRef<ScrollViewInstance>(null);
  // Un identificador por forma de pago: así, si la tarjeta falló y el cliente cambia a efectivo, no se le devuelve el pedido fallido.
  const clientRefs = useRef<Record<PaymentMethod, string>>({ card: newClientRef(), cash: newClientRef() });

  // Si la tarjeta falla, baja solo hasta la opción de pagar en efectivo para que no quede escondida detrás del botón.
  const cashOk = CASH_PAYMENTS_ENABLED;
  const showCashOffer = method === 'card' && cashOk && (declined || !!placeError);
  useEffect(() => {
    if (!showCashOffer) return;
    const t = setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 150);
    return () => clearTimeout(t);
  }, [showCashOffer]);

  if (!draft || lines.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>No hay nada que pagar</Text>
        <View style={{ height: space.lg }} />
        <Button label="Volver al menú" onPress={() => router.dismissAll()} />
      </View>
    );
  }

  const { total, pointsEarned } = computeTotals(subtotal, draft.discount, 0, pointsPer10, draft.mode === 'delivery' ? (draft.tip ?? 0) : 0);

  const createOrder = async (paidWith: PaymentMethod) => {
    if (busy.current) return; // evita crear el pedido dos veces con doble toque
    if (paidWith === 'cash') {
      const problem = validateCashChangeFor(total, cashWith);
      if (problem) {
        setCashError(problem);
        return;
      }
    }
    busy.current = true;
    setPlacing(true);
    setPlaceError(null);
    const reward = draft.addToOrderId ? null : activeReward; // se fija aquí: el canje se descuenta solo con el pedido hecho
    const cashChangeFor = paidWith === 'cash' ? (parseCashAmount(cashWith) ?? undefined) : undefined;
    const res = await place({
      // Con cuenta real el servidor vuelve a calcular todo; esta vista previa solo se usa en "Probar sin cuenta".
      preview: {
        mode: draft.mode,
        lines: [
          ...toOrderLines(lines, getProduct),
          ...(reward ? [rewardLine(reward.reward, reward.choice)] : []),
        ],
        reward: reward ? { id: reward.reward.id, name: reward.reward.name, points: reward.reward.points } : undefined,
        subtotal,
        discount: draft.discount,
        couponCode: draft.couponCode,
        deliveryFee: 0,
        tip: draft.mode === 'delivery' ? (draft.tip ?? 0) : 0,
        curbside: draft.mode === 'pickup' ? draft.curbside : undefined,
        scheduledFor: draft.scheduledFor,
        total,
        pointsEarned,
        contact: draft.contact,
        delivery: draft.delivery,
        paymentMethod: paidWith,
        cashChangeFor,
        paymentRef: paidWith === 'card' ? `SIM-${Date.now().toString(36).toUpperCase()}` : undefined,
      },
      request: buildPlaceRequest({
        clientRef: clientRefs.current[paidWith],
        branchId: branch.id,
        mode: draft.mode,
        lines,
        couponCode: draft.couponCode,
        reward: reward ? { id: reward.reward.id, choice: reward.choice } : null,
        contact: draft.contact,
        delivery: draft.delivery,
        payment: { method: paidWith, cashChangeFor },
        tip: draft.tip,
        curbside: draft.curbside,
        scheduledFor: draft.scheduledFor,
        addToOrderId: draft.addToOrderId,
      }),
      // Mercado Pago regresa al cliente a esta misma app web (en iOS/Android, a la dirección configurada).
      returnOrigin: Platform.OS === 'web' ? window.location.origin : WEB_URL || undefined,
    });
    if (!res.ok) {
      busy.current = false;
      setPlacing(false);
      setPlaceError(res.message);
      // Sin señal se reintenta con el mismo identificador (no se duplica); con cualquier otro error se empieza un intento nuevo.
      if (!res.network) clientRefs.current[paidWith] = newClientRef();
      return;
    }
    const order = res.order;
    if (!draft.addToOrderId) redeemActive(order.id);
    // Tarjeta simulada: los puntos se dan al aprobarse; con Mercado Pago, al confirmarse el pago; en efectivo, al entregar.
    if (paidWith === 'card' && !res.checkoutUrl) earnFromOrder(subtotal - draft.discount, order.id);
    clear();
    setDraft(null);
    setAddition(null);
    router.dismissAll();
    router.push({ pathname: '/order/[id]', params: { id: order.id } });
    // Tarjeta real: el pedido ya existe "esperando pago"; ahora se lleva al cliente a pagar en Mercado Pago.
    if (res.checkoutUrl) setTimeout(() => void openCheckout(res.checkoutUrl!), 200);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroller} contentContainerStyle={{ padding: space.lg, paddingBottom: 220 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={styles.small}>{draft.mode === 'delivery' ? 'A domicilio' : 'Recoger en sucursal'}</Text>
          <Text style={styles.total}>{formatMXN(total)}</Text>
          <Text style={styles.small}>
            {draft.mode === 'delivery' && draft.delivery
              ? `${draft.delivery.street}, ${draft.delivery.colonia}`
              : branch.address}
          </Text>
          {draft.addToOrderId ? (
            <Text style={[styles.small, { marginTop: space.sm }]}>➕ Se agrega a tu pedido anterior. Sin costo de envío.</Text>
          ) : null}
          {activeReward && !draft.addToOrderId ? (
            <IconLabel icon="gift" textStyle={[styles.small, { marginTop: space.sm }]}>
              {activeReward.reward.name}
              {activeReward.choice ? ` (${activeReward.choice})` : ''} gratis · −{formatPoints(activeReward.reward.points)} puntos
            </IconLabel>
          ) : null}
          {pointsEarned > 0 ? (
            <IconLabel icon="star" textStyle={[styles.small, { marginTop: space.sm }]}>
              Ganarás {formatPoints(pointsEarned)} puntos
              {method === 'cash' ? ' cuando recibas tu pedido' : provider === 'mercadopago' ? ' cuando se confirme tu pago' : ''}
            </IconLabel>
          ) : null}
        </Card>

        {cashOk ? (
          <>
            <Text style={styles.section}>¿Cómo vas a pagar?</Text>
            <PayOption
              icon="card"
              title="Tarjeta"
              subtitle="Pago seguro con Mercado Pago"
              selected={method === 'card'}
              onPress={() => setMethod('card')}
            />
            <PayOption
              icon="cash"
              title="Efectivo"
              subtitle={draft.mode === 'delivery' ? 'Pagas al repartidor cuando llegue' : 'Pagas en sucursal cuando recojas'}
              selected={method === 'cash'}
              onPress={() => setMethod('cash')}
            />
          </>
        ) : null}

        <View style={{ height: space.lg }} />
        {method === 'cash' ? (
          <View>
            <CashFields
              total={total}
              value={cashWith}
              onChange={(v) => {
                setCashWith(v);
                setCashError(null);
              }}
              error={cashError}
            />
            <Notice>{cashInstruction(draft.mode)}</Notice>
          </View>
        ) : provider === 'mercadopago' ? (
          <Notice>
            Te llevamos a Mercado Pago para pagar de forma segura con tu tarjeta. Cuando se confirme tu pago, tu pedido pasa a la
            cocina. Si no se completa, no se te cobra nada.
          </Notice>
        ) : provider === null ? (
          <Notice>Cargando las formas de pago…</Notice>
        ) : TEST_MODE ? (
          <Notice>
            Modo de prueba: todavía no se cobra ninguna tarjeta. Puedes simular que el pago sale bien o que es rechazado.
          </Notice>
        ) : (
          <Notice>El pago con tarjeta aún no está disponible. Puedes pagar en efectivo al recibir.</Notice>
        )}

        {placeError ? (
          <Text style={styles.declined} accessibilityRole="alert">
            {placeError}
          </Text>
        ) : null}
        {declined && method === 'card' ? (
          <Text style={styles.declined}>El pago fue rechazado. Revisa tu tarjeta o intenta con otra. Tu pedido sigue aquí.</Text>
        ) : null}
        {showCashOffer ? (
          <View style={styles.cashOffer} testID="cash-offer">
            <Text style={styles.cashOfferTitle}>¿No te pasa la tarjeta?</Text>
            <Text style={styles.cashOfferText}>Paga en efectivo cuando recibas tu pedido. Tu pedido sigue aquí.</Text>
            <Button
              label="Mejor pagar en efectivo"
              variant="ghost"
              onPress={() => {
                setMethod('cash');
                setDeclined(false);
                setPlaceError(null);
              }}
            />
          </View>
        ) : null}
      </ScrollView>

      {method === 'cash' ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          <Button
            label={placing ? 'Haciendo tu pedido…' : `Hacer pedido · pagas ${formatMXN(total)} en efectivo`}
            onPress={() => createOrder('cash')}
            disabled={placing}
          />
        </View>
      ) : provider === 'mercadopago' ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          <Button
            label={placing ? 'Abriendo el pago…' : `Pagar con tarjeta · ${formatMXN(total)}`}
            onPress={() => createOrder('card')}
            disabled={placing}
          />
        </View>
      ) : provider !== null && TEST_MODE ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          <Button
            label={placing ? 'Haciendo tu pedido…' : `Simular pago aprobado · ${formatMXN(total)}`}
            onPress={() => createOrder('card')}
            disabled={placing}
          />
          <View style={{ height: space.md }} />
          <Button label="Simular pago rechazado" variant="ghost" onPress={() => setDeclined(true)} disabled={placing} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function PayOption({
  icon,
  title,
  subtitle,
  selected,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${subtitle}`}
      style={[styles.pay, selected && styles.payOn]}
    >
      <Icon name={icon} size={30} color={ink.brown} />
      <View style={{ flex: 1 }}>
        <Text style={styles.payTitle}>{title}</Text>
        <Text style={styles.paySub}>{subtitle}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <Text style={styles.radioCheck}>✓</Text> : null}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  small: { fontSize: font.body - 1, color: colors.textSoft },
  total: { fontSize: 44, fontWeight: '800', color: colors.brown, marginVertical: space.xs },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginTop: space.xl, marginBottom: space.md },
  pay: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.cream,
    padding: space.lg,
    marginBottom: space.md,
    minHeight: 72,
  },
  payOn: { borderColor: colors.brown },
  payEmoji: { fontSize: 30, marginRight: space.md },
  payTitle: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  paySub: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.tan, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.brown, borderColor: colors.brown },
  radioCheck: { color: colors.white, fontWeight: '800', fontSize: 15, lineHeight: 18 },
  cashOffer: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.cream,
    padding: space.lg,
    marginTop: space.lg,
  },
  cashOfferTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  cashOfferText: { fontSize: font.body - 1, color: colors.textSoft, marginTop: 2, marginBottom: space.md, lineHeight: 22 },
  declined: { color: colors.danger, fontSize: font.body - 1, fontWeight: '700', marginTop: space.lg, lineHeight: 24 },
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
});
