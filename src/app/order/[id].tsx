import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { accessMethodLabel, cleanAccess, validateAccess, type AccessInfo } from '@/core/access';
import { TEST_MODE, getBranch, phoneDisplay } from '@/core/config';
import { mapsPlaceUrl } from '@/core/maps';
import { formatMXN } from '@/core/money';
import { awaitingPayment, isActive, nextStatus, ORDER_FLOW, orderStatusText, paymentFailed, statusEmoji, statusLabel, statusMotion } from '@/core/orders';
import { describeCar, formatEta } from '@/core/curbside';
import { scheduledLabel } from '@/core/scheduled';
import { cashInstruction, cashPending, changeDue, isCash } from '@/core/payment';
import { formatPoints } from '@/core/rewards';
import { useCheckout } from '@/state/checkout';
import { useOrders } from '@/state/orders';
import { useNow } from '@/state/use-now';
import { ADD_WINDOW_MINUTES, additionSecondsLeft, canAddToOrder, formatCountdown } from '@/core/addition';
import { AddTip } from '@/ui/AddTip';
import { AccessForm } from '@/ui/AccessForm';
import { AnimatedEmoji } from '@/ui/AnimatedEmoji';
import { Button, Card } from '@/ui/components';
import { IssueForCustomer } from '@/ui/IssueForCustomer';
import { RateOrder } from '@/ui/RateOrder';
import { TrackingCard } from '@/ui/TrackingCard';
import { SwitchToCash } from '@/ui/SwitchToCash';
import { openCheckout } from '@/ui/open-checkout';
import { IconLabel } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

export default function OrderScreen() {
  const { id, pago, propina } = useLocalSearchParams<{ id: string; pago?: string; propina?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { orders, server, advance, setAccess, checkPayment, markArrived } = useOrders();
  const { setAddition } = useCheckout();
  const now = useNow(1000);
  const [arriving, setArriving] = useState(false);
  const [arriveError, setArriveError] = useState(false);
  const order = orders.find((o) => o.id === id);
  const orderId = order?.id;
  const pending = !!order && awaitingPayment(order);
  const [checking, setChecking] = useState(false);

  // Mientras falta el pago, le preguntamos al servidor cada pocos segundos (y al regresar de Mercado Pago).
  useEffect(() => {
    if (!pending || !orderId) return;
    void checkPayment(orderId);
    const timer = setInterval(() => void checkPayment(orderId), 5000);
    return () => clearInterval(timer);
  }, [pending, orderId, checkPayment]);

  const reviewPayment = async () => {
    if (!orderId) return;
    setChecking(true);
    await checkPayment(orderId);
    setChecking(false);
  };

  const [editingAccess, setEditingAccess] = useState(false);
  const [accessDraft, setAccessDraft] = useState<AccessInfo>({ community: '', method: 'meet_at_gate' });
  const [accessError, setAccessError] = useState<string | undefined>();

  if (!order) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>No encontramos ese pedido.</Text>
        <View style={{ height: space.lg }} />
        <Button label="Ir al menú" onPress={() => router.dismissAll()} />
      </View>
    );
  }

  const branch = getBranch(order.branchId);
  const flow = ORDER_FLOW[order.mode];
  const current = flow.indexOf(order.status);
  const cancelled = order.status === 'cancelled';
  const failedPayment = paymentFailed(order);
  const delivered = order.status === 'delivered';
  const active = isActive(order);
  const next = nextStatus(order.mode, order.status);
  const whatsapp = () =>
    Linking.openURL(`https://wa.me/52${branch.phone}?text=${encodeURIComponent(`Hola, tengo una duda sobre mi pedido ${order.number}`)}`);
  const call = () => Linking.openURL(`tel:+52${branch.phone}`);

  const access = order.delivery?.access;
  const startEditAccess = () => {
    setAccessDraft(access ?? { community: '', method: 'meet_at_gate' });
    setAccessError(undefined);
    setEditingAccess(true);
  };
  const saveAccess = () => {
    const errs = validateAccess(accessDraft);
    if (errs.community) {
      setAccessError(errs.community);
      return;
    }
    setAccess(order.id, cleanAccess(accessDraft));
    setEditingAccess(false);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }} keyboardShouldPersistTaps="handled">
      <Text style={styles.number}>Pedido {order.number}</Text>

      {pending ? (
        <View style={styles.hero}>
          <AnimatedEmoji key="pago" emoji="💳" motion="wiggle" size={64} />
          <Text style={styles.status}>{orderStatusText(order)}</Text>
        </View>
      ) : !cancelled ? (
        <View style={styles.hero}>
          <AnimatedEmoji
            key={order.status}
            emoji={statusEmoji(order.status, order.mode)}
            motion={statusMotion(order.status, order.mode)}
            size={64}
          />
          <Text style={styles.status}>{orderStatusText(order)}</Text>
        </View>
      ) : (
        <Text style={styles.status}>{orderStatusText(order)}</Text>
      )}

      {pending ? (
        <View style={styles.cashBox}>
          <IconLabel icon="card" textStyle={styles.cashTitle}>Falta tu pago con tarjeta: {formatMXN(order.total)}</IconLabel>
          <Text style={styles.cashLine}>
            {pago === 'error'
              ? 'El pago no se aprobó. Puedes intentarlo otra vez con el botón de abajo; no se te ha cobrado.'
              : pago === 'ok'
                ? 'Gracias. Estamos confirmando tu pago, tarda solo unos segundos.'
                : 'Tu pedido pasa a la cocina en cuanto se aprueba el pago. Si ya pagaste, esta pantalla se actualiza sola.'}
          </Text>
          <Text style={styles.cashLine}>Si no pagas en 45 minutos, el pedido se cancela y no se cobra nada.</Text>
          <View style={{ height: space.md }} />
          {order.checkoutUrl ? <Button label="Pagar con tarjeta" onPress={() => void openCheckout(order.checkoutUrl!)} /> : null}
          <View style={{ height: space.sm }} />
          <Button label={checking ? 'Revisando…' : 'Ya pagué, revisar mi pago'} variant="ghost" disabled={checking} onPress={() => void reviewPayment()} />
          <View style={{ height: space.sm }} />
          <SwitchToCash order={order} />
        </View>
      ) : null}

      {failedPayment ? (
        <View style={styles.cashBox}>
          <Text style={styles.cashTitle}>El pago no se completó</Text>
          <Text style={styles.cashLine}>
            Tu pedido no se envió a la cocina y no se te cobró. Si ves un cargo en tu tarjeta, escríbenos por WhatsApp con tu número de pedido y lo resolvemos.
          </Text>
          <View style={{ height: space.md }} />
          <SwitchToCash order={order} />
          <View style={{ height: space.sm }} />
          <Button label="Volver al menú" variant="ghost" onPress={() => router.dismissAll()} />
        </View>
      ) : null}

      {cancelled && !failedPayment ? (
        <View style={styles.cashBox} testID="cancelled-note">
          <Text style={styles.cashTitle}>Tu pedido fue cancelado</Text>
          <Text style={styles.cashLine}>
            Si tienes dudas, escríbenos por WhatsApp con tu número de pedido. Si ya habías pagado con tarjeta, te devolvemos tu dinero:
            escríbenos y lo resolvemos.
          </Text>
        </View>
      ) : null}

      {delivered ? (
        <View style={styles.thanks}>
          <Text style={styles.thanksTitle}>¡Gracias por tu pedido, {order.contact.name.split(' ')[0]}! 🧡</Text>
          <Text style={styles.thanksText}>
            Esperamos que lo hayas disfrutado. Tu opinión nos ayuda muchísimo.
          </Text>
          <Text style={styles.thanksSmall}>Sucursal {branch.name}</Text>
        </View>
      ) : null}
      {server && canAddToOrder(order, now) ? (
        <View style={styles.addBox}>
          <Text style={styles.addTitle}>¿Se te olvidó algo?</Text>
          <Text style={styles.addText}>
            Puedes agregar productos a este pedido durante {formatCountdown(additionSecondsLeft(order.createdAt, now))} min más (tienes {ADD_WINDOW_MINUTES} minutos desde que lo hiciste). Se cobra aparte y sale junto con tu pedido, sin costo de envío.
          </Text>
          <View style={{ height: space.sm }} />
          <Button
            label="➕ Agregar algo a mi pedido"
            variant="honey"
            onPress={() => {
              setAddition({
                orderId: order.id,
                number: order.number,
                mode: order.mode,
                contact: order.contact,
                delivery: order.delivery
                  ? { street: order.delivery.street, colonia: order.delivery.colonia, references: order.delivery.references, point: order.delivery.point, distanceKm: order.delivery.distanceKm, pinned: order.delivery.pinned, access: order.delivery.access }
                  : undefined,
              });
              router.dismissTo('/(tabs)/menu');
            }}
          />
        </View>
      ) : null}
      {order.parentNumber ? (
        <View style={styles.addBox}>
          <Text style={styles.addText}>➕ Esto es una adición a tu pedido {order.parentNumber}. Usa el mismo código de entrega.</Text>
        </View>
      ) : null}
      {delivered ? <RateOrder order={order} /> : null}
      {server && (order.status === 'received' || order.status === 'preparing' || order.status === 'cancelled') ? <IssueForCustomer order={order} enabled={server} /> : null}

      {active && !pending ? (
        <View style={styles.codeBox}>
          <Text style={styles.codeTitle}>Tu código de {order.mode === 'delivery' ? 'entrega' : 'recolección'}</Text>
          <Text style={styles.code} accessibilityLabel={`Código ${order.handoffCode.split('').join(' ')}`}>
            {order.handoffCode}
          </Text>
          <Text style={styles.codeHelp}>
            {order.mode === 'delivery'
              ? 'Díselo al repartidor cuando te entregue tu pedido. Así sabemos que lo recibiste tú.'
              : 'Díselo al equipo en sucursal cuando pases por tu pedido.'}
          </Text>
        </View>
      ) : null}

      {order.scheduledFor && active ? (
        <View style={styles.cashBox}>
          <IconLabel icon="clock" textStyle={styles.cashTitle}>Pedido programado</IconLabel>
          <Text style={styles.cashLine}>Lo tendremos listo {scheduledLabel(order.scheduledFor, new Date(), getBranch(order.branchId).schedule)}.</Text>
        </View>
      ) : null}

      {order.curbside && active && !pending ? (
        <View style={styles.cashBox}>
          <Text style={styles.cashTitle}>🚗 Pick up en auto</Text>
          <Text style={styles.cashLine}>
            {describeCar(order.curbside)} · llegas {formatEta(order.curbside.etaAt, getBranch(order.branchId).schedule.utcOffsetHours)}
          </Text>
          {order.curbside.arrivedAt ? (
            <IconLabel icon="check" textStyle={styles.cashLine}>Ya avisaste que llegaste. En un momento te lo llevamos a tu auto.</IconLabel>
          ) : (
            <View style={{ marginTop: space.sm }}>
              <Button
                label={arriving ? 'Avisando…' : 'Ya llegué'}
                disabled={arriving}
                onPress={async () => {
                  setArriving(true);
                  setArriveError(false);
                  const ok = await markArrived(order.id);
                  setArriving(false);
                  setArriveError(!ok);
                }}
              />
              {arriveError ? <Text style={styles.cashLine}>No pudimos avisar. Inténtalo otra vez o llámanos.</Text> : null}
            </View>
          )}
        </View>
      ) : null}

      {isCash(order) && active ? (
        <View style={styles.cashBox}>
          <IconLabel icon="cash" textStyle={styles.cashTitle}>Pagas en efectivo: {formatMXN(order.total)}</IconLabel>
          <Text style={styles.cashLine}>
            {order.cashChangeFor
              ? `Pagas con ${formatMXN(order.cashChangeFor)} · te llevamos ${formatMXN(changeDue(order.total, order.cashChangeFor))} de cambio.`
              : 'Pago justo, sin cambio.'}
          </Text>
          <Text style={styles.cashLine}>{cashPending(order) ? cashInstruction(order.mode) : '✅ Efectivo recibido.'}</Text>
        </View>
      ) : null}

      {!cancelled && !pending && order.mode === 'delivery' && order.delivery ? <TrackingCard order={order} /> : null}
      {!cancelled && !pending && order.mode === 'delivery' ? <AddTip order={order} tipId={propina} /> : null}

      {!cancelled && !pending && !(order.mode === 'delivery' && order.delivery) ? (
        <View style={styles.timeline}>
          {flow.map((step, i) => {
            const done = i <= current;
            const isCurrent = i === current;
            return (
              <View key={step} style={styles.step}>
                <View style={[styles.emojiCol, !done && { opacity: 0.35 }]}>
                  <AnimatedEmoji
                    emoji={statusEmoji(step, order.mode)}
                    motion={statusMotion(step, order.mode)}
                    size={24}
                    active={isCurrent && !delivered}
                  />
                </View>
                <Text style={[styles.stepLabel, done && { color: ink.brown, fontWeight: '800' }]}>{statusLabel(step, order.mode)}</Text>
              </View>
            );
          })}
        </View>
      ) : null}

      <Card>
        {order.mode === 'delivery' && order.delivery ? (
          <View>
            <Text style={styles.cardTitle}>Entrega a domicilio</Text>
            <Text style={styles.line}>
              {order.delivery.street}, {order.delivery.colonia}
            </Text>
            {order.delivery.references ? <Text style={styles.line}>Referencias: {order.delivery.references}</Text> : null}
            {order.delivery.pinned ? (
              <View style={{ marginTop: space.sm }}>
                <IconLabel icon="pin" textStyle={styles.line}>Marcaste tu puerta en el mapa.</IconLabel>
                <Pressable onPress={() => Linking.openURL(mapsPlaceUrl(order.delivery!.point))} accessibilityRole="link" hitSlop={8}>
                  <Text style={styles.link}>Ver en Google Maps</Text>
                </Pressable>
              </View>
            ) : null}
            <Text style={[styles.line, { marginTop: space.sm }]}>
              Tu repartidor te llamará al {phoneDisplay(order.contact.phone)} cuando llegue.
            </Text>
          </View>
        ) : (
          <View>
            <Text style={styles.cardTitle}>Recoger en sucursal</Text>
            <Text style={styles.line}>{branch.address}</Text>
            {branch.hours ? <Text style={styles.line}>Horario: {branch.hours}</Text> : null}
            <Text style={[styles.line, { marginTop: space.sm }]}>A nombre de {order.contact.name}.</Text>
          </View>
        )}
      </Card>

      {order.mode === 'delivery' ? (
        <View style={{ marginTop: space.md }}>
          <Card>
            <Text style={styles.cardTitle}>Acceso al fraccionamiento</Text>
            {editingAccess ? (
              <View style={{ marginTop: space.sm }}>
                <AccessForm value={accessDraft} onChange={setAccessDraft} error={accessError} allowPass={!server} />
                <Button label="Guardar" onPress={saveAccess} />
                <View style={{ height: space.sm }} />
                <Button label="Cancelar" variant="ghost" onPress={() => setEditingAccess(false)} />
              </View>
            ) : access ? (
              <View>
                <Text style={styles.line}>{access.community}</Text>
                <Text style={styles.line}>{accessMethodLabel(access.method)}</Text>
                {access.notes ? <Text style={styles.line}>{access.notes}</Text> : null}
                {access.passUri ? (
                  <Image source={{ uri: access.passUri }} style={styles.pass} resizeMode="contain" accessibilityLabel="Tu pase de acceso" />
                ) : access.method === 'qr_pass' ? (
                  <Text style={[styles.line, { marginTop: space.sm }]}>Aún no adjuntas tu pase. Puedes hacerlo cuando el repartidor vaya en camino.</Text>
                ) : null}
                {active ? (
                  <View style={{ marginTop: space.md }}>
                    <Button label={access.method === 'qr_pass' ? 'Adjuntar o cambiar pase' : 'Cambiar datos de acceso'} variant="ghost" onPress={startEditAccess} />
                  </View>
                ) : null}
              </View>
            ) : (
              <View>
                <Text style={styles.line}>
                  {active
                    ? '¿Vives en fraccionamiento o privada con caseta? Cuéntanos cómo entrar para que tu pedido llegue más rápido.'
                    : 'Sin datos de acceso.'}
                </Text>
                {active ? (
                  <View style={{ marginTop: space.md }}>
                    <Button label="Agregar datos de acceso" variant="honey" onPress={startEditAccess} />
                  </View>
                ) : null}
              </View>
            )}
          </Card>
        </View>
      ) : null}

      <Text style={styles.section}>Tu pedido</Text>
      <Card>
        {order.lines.map((l, i) => (
          <View key={`${l.name}-${i}`} style={[styles.item, i > 0 && styles.itemBorder]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemName}>
                {l.quantity} × {l.name}
              </Text>
              {l.details.map((d) => (
                <Text key={d} style={styles.detail}>
                  {d}
                </Text>
              ))}
              {l.note ? <Text style={[styles.detail, { fontStyle: 'italic' }]}>“{l.note}”</Text> : null}
            </View>
            <Text style={[styles.itemPrice, l.isReward && { color: ink.success }]}>
              {l.isReward ? 'Gratis' : formatMXN(l.unitPrice * l.quantity)}
            </Text>
          </View>
        ))}
        <View style={styles.totals}>
          <View style={styles.sumRow}>
            <Text style={styles.detail}>Subtotal</Text>
            <Text style={styles.detail}>{formatMXN(order.subtotal)}</Text>
          </View>
          {order.discount > 0 ? (
            <View style={styles.sumRow}>
              <Text style={styles.detail}>Cupón {order.couponCode}</Text>
              <Text style={[styles.detail, { color: ink.success }]}>−{formatMXN(order.discount)}</Text>
            </View>
          ) : null}
          <View style={styles.sumRow}>
            <Text style={styles.detail}>Pago</Text>
            <Text style={styles.detail}>{isCash(order) ? 'Efectivo al recibir' : 'Tarjeta'}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text style={styles.detail}>Envío</Text>
            <Text style={styles.detail}>{order.mode === 'delivery' ? 'Gratis' : '—'}</Text>
          </View>
          {order.tip ? (
            <View style={styles.sumRow}>
              <Text style={styles.detail}>Propina</Text>
              <Text style={styles.detail}>{formatMXN(order.tip)}</Text>
            </View>
          ) : null}
          <View style={[styles.sumRow, { marginTop: space.xs }]}>
            <Text style={styles.itemName}>Total</Text>
            <Text style={styles.total}>{formatMXN(order.total)}</Text>
          </View>
        </View>
      </Card>
      {order.pointsEarned > 0 ? <IconLabel icon="star" textStyle={styles.points}>Ganaste {formatPoints(order.pointsEarned)} puntos con este pedido</IconLabel> : null}
      {order.reward ? <IconLabel icon="gift" textStyle={styles.points}>Canjeaste {formatPoints(order.reward.points)} puntos por {order.reward.name}</IconLabel> : null}

      <View style={{ height: space.xl }} />
      <Button label="¿Dudas? Escríbenos por WhatsApp" variant="honey" onPress={whatsapp} />
      <View style={{ height: space.md }} />
      <Button label="Llamar a la sucursal" variant="ghost" onPress={call} />

      {TEST_MODE && !server && next ? (
        <View style={{ marginTop: space.xl }}>
          <Button label={`Avanzar a "${statusLabel(next, order.mode)}" (solo pruebas)`} variant="ghost" onPress={() => void advance(order.id)} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  addBox: { backgroundColor: '#FFF1CC', borderRadius: radius.lg, padding: space.lg, marginTop: space.lg, borderWidth: 1, borderColor: colors.honey },
  addTitle: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  addText: { fontSize: font.body, color: colors.text, marginTop: space.xs },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  number: { fontSize: font.body, fontWeight: '700', color: colors.textSoft },
  hero: { alignItems: 'center', paddingVertical: space.lg },
  status: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginBottom: space.md, textAlign: 'center' },
  thanks: {
    backgroundColor: '#FFF6E0',
    borderColor: colors.honey,
    borderWidth: 2,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.xl,
  },
  thanksTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  thanksText: { fontSize: font.body - 1, color: colors.text, marginTop: space.sm, lineHeight: 22 },
  thanksSmall: { fontSize: font.small, color: colors.textSoft, textAlign: 'center', marginTop: space.sm },
  cashBox: { backgroundColor: '#FFF6E0', borderColor: colors.honey, borderWidth: 1.5, borderRadius: radius.lg, padding: space.lg, marginTop: space.md },
  cashTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  cashLine: { fontSize: font.body - 1, color: colors.textSoft, marginTop: space.xs, lineHeight: 22 },
  codeBox: {
    backgroundColor: colors.brown,
    borderRadius: radius.lg,
    padding: space.lg,
    alignItems: 'center',
    marginBottom: space.xl,
  },
  codeTitle: { color: colors.cream, fontSize: font.body - 1, fontWeight: '700' },
  code: { color: colors.honey, fontSize: 52, fontWeight: '800', letterSpacing: 12, marginVertical: space.xs },
  codeHelp: { color: colors.cream, fontSize: font.small, textAlign: 'center', lineHeight: 20 },
  timeline: { marginBottom: space.xl },
  step: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.xs },
  emojiCol: {
    width: 74,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.sm,
  },
  stepLabel: { flex: 1, fontSize: font.body, color: colors.textSoft },
  cardTitle: { fontSize: font.h3, fontWeight: '800', color: colors.text, marginBottom: space.xs },
  line: { fontSize: font.body - 1, color: colors.textSoft, lineHeight: 22 },
  link: { fontSize: font.body - 1, color: colors.brown, fontWeight: '800', textDecorationLine: 'underline', marginTop: 2 },
  pass: { width: '100%', height: 220, marginTop: space.md, borderRadius: radius.md, backgroundColor: colors.cream },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginTop: space.xl, marginBottom: space.md },
  item: { flexDirection: 'row', paddingVertical: space.md },
  itemBorder: { borderTopWidth: 1, borderTopColor: colors.cream },
  itemName: { fontSize: font.body, fontWeight: '700', color: colors.text },
  itemPrice: { fontSize: font.body, fontWeight: '700', color: colors.brownMid, marginLeft: space.md },
  detail: { fontSize: font.small, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  totals: { borderTopWidth: 1, borderTopColor: colors.cream, paddingTop: space.md },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  total: { fontSize: font.h2, fontWeight: '800', color: colors.brown },
  points: { fontSize: font.small + 1, color: colors.brownMid, fontWeight: '700', marginTop: space.md, textAlign: 'center' },
});
