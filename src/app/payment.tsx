import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CASH_PAYMENTS_ENABLED, TEST_MODE, WEB_URL } from '@/core/config';
import { getProduct } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import { computeTotals, rewardLine, toOrderLines } from '@/core/orders';
import { formatPoints } from '@/core/rewards';
import { cashSuggestions, changeDue, parseCashAmount, validateCashChangeFor, type PaymentMethod } from '@/core/payment';
import { buildPlaceRequest } from '@/core/server-orders';
import { useBranch } from '@/state/branch';
import { useCardProvider } from '@/state/card-provider';
import { useCart } from '@/state/cart';
import { useCheckout } from '@/state/checkout';
import { useOrders } from '@/state/orders';
import { useRewards } from '@/state/rewards';
import { Button, Card, Chip, Notice, TextField } from '@/ui/components';
import { openCheckout } from '@/ui/open-checkout';
import { colors, font, radius, space } from '@/ui/theme';

/** Identificador de este intento de pedido: si se reintenta por mala señal, el servidor no lo duplica. */
const newClientRef = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/**
 * Pantalla de pago. Dos formas de pagar:
 *  - Tarjeta: con Mercado Pago (cobro real) se crea el pedido "esperando pago" y se lleva al cliente a pagar; mientras el servidor
 *    esté en pruebas es simulada.
 *  - Efectivo: se paga al recibir. El repartidor (o el encargado) marca que recibió el dinero ANTES de entregar.
 * El resto del flujo (crear pedido, puntos, limpiar carrito) ya es el real.
 */
export default function PaymentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { lines, subtotal, clear } = useCart();
  const { draft, setDraft } = useCheckout();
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
  const clientRef = useRef(newClientRef());

  if (!draft || lines.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>No hay nada que pagar</Text>
        <View style={{ height: space.lg }} />
        <Button label="Volver al menú" onPress={() => router.dismissAll()} />
      </View>
    );
  }

  const { total, pointsEarned } = computeTotals(subtotal, draft.discount, 0, pointsPer10);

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
    const reward = activeReward; // se fija aquí: el canje se descuenta solo con el pedido hecho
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
        total,
        pointsEarned,
        contact: draft.contact,
        delivery: draft.delivery,
        paymentMethod: paidWith,
        cashChangeFor,
        paymentRef: paidWith === 'card' ? `SIM-${Date.now().toString(36).toUpperCase()}` : undefined,
      },
      request: buildPlaceRequest({
        clientRef: clientRef.current,
        branchId: branch.id,
        mode: draft.mode,
        lines,
        couponCode: draft.couponCode,
        reward: reward ? { id: reward.reward.id, choice: reward.choice } : null,
        contact: draft.contact,
        delivery: draft.delivery,
        payment: { method: paidWith, cashChangeFor },
      }),
      // Mercado Pago regresa al cliente a esta misma app web (en iOS/Android, a la dirección configurada).
      returnOrigin: Platform.OS === 'web' ? window.location.origin : WEB_URL || undefined,
    });
    if (!res.ok) {
      busy.current = false;
      setPlacing(false);
      setPlaceError(res.message);
      return;
    }
    const order = res.order;
    redeemActive(order.id);
    // Tarjeta simulada: los puntos se dan al aprobarse; con Mercado Pago, al confirmarse el pago; en efectivo, al entregar.
    if (paidWith === 'card' && !res.checkoutUrl) earnFromOrder(subtotal - draft.discount, order.id);
    clear();
    setDraft(null);
    router.dismissAll();
    router.push({ pathname: '/order/[id]', params: { id: order.id } });
    // Tarjeta real: el pedido ya existe "esperando pago"; ahora se lleva al cliente a pagar en Mercado Pago.
    if (res.checkoutUrl) setTimeout(() => void openCheckout(res.checkoutUrl!), 200);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 200 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={styles.small}>{draft.mode === 'delivery' ? 'A domicilio' : 'Recoger en sucursal'}</Text>
          <Text style={styles.total}>{formatMXN(total)}</Text>
          <Text style={styles.small}>
            {draft.mode === 'delivery' && draft.delivery
              ? `${draft.delivery.street}, ${draft.delivery.colonia}`
              : branch.address}
          </Text>
          {activeReward ? (
            <Text style={[styles.small, { marginTop: space.sm }]}>
              🎁 {activeReward.reward.name}
              {activeReward.choice ? ` (${activeReward.choice})` : ''} gratis · −{formatPoints(activeReward.reward.points)} puntos
            </Text>
          ) : null}
          {pointsEarned > 0 ? (
            <Text style={[styles.small, { marginTop: space.sm }]}>
              ⭐ Ganarás {formatPoints(pointsEarned)} puntos
              {method === 'cash' ? ' cuando recibas tu pedido' : provider === 'mercadopago' ? ' cuando se confirme tu pago' : ''}
            </Text>
          ) : null}
        </Card>

        {CASH_PAYMENTS_ENABLED ? (
          <>
            <Text style={styles.section}>¿Cómo vas a pagar?</Text>
            <PayOption
              emoji="💳"
              title="Tarjeta"
              subtitle="Pago seguro con Mercado Pago"
              selected={method === 'card'}
              onPress={() => setMethod('card')}
            />
            <PayOption
              emoji="💵"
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
            <TextField
              label="¿Con cuánto vas a pagar? (opcional)"
              value={cashWith}
              onChangeText={(v) => {
                setCashWith(v.replace(/[^\d]/g, '').slice(0, 6));
                setCashError(null);
              }}
              keyboardType="number-pad"
              placeholder={`Ej. ${cashSuggestions(total)[0] ?? total}`}
              error={cashError ?? undefined}
              hint="Así llevamos tu cambio. Si lo dejas vacío, pagas el total justo."
            />
            <View style={styles.chips}>
              <Chip label="Justo" selected={cashWith === ''} onPress={() => { setCashWith(''); setCashError(null); }} />
              {cashSuggestions(total).map((b) => (
                <Chip
                  key={b}
                  label={`$${b}`}
                  selected={cashWith === String(b)}
                  onPress={() => {
                    setCashWith(String(b));
                    setCashError(null);
                  }}
                />
              ))}
            </View>
            {parseCashAmount(cashWith) !== null && !validateCashChangeFor(total, cashWith) ? (
              <Text style={styles.changeLine}>Tu cambio: {formatMXN(changeDue(total, parseCashAmount(cashWith) ?? undefined))}</Text>
            ) : null}
            <Notice>
              Ten tu efectivo listo. El repartidor (o el equipo en sucursal) lo recibe primero y después te pide tu código de
              4 dígitos para entregarte el pedido.
            </Notice>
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
  emoji,
  title,
  subtitle,
  selected,
  onPress,
}: {
  emoji: string;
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
      <Text style={styles.payEmoji}>{emoji}</Text>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.md },
  changeLine: { fontSize: font.body, fontWeight: '800', color: colors.brown, marginBottom: space.md },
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
