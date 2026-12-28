import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { stockSections, type BranchStockView } from '@/core/availability';
import { loadOverrides } from '@/state/menu-admin';
import { TEST_MODE } from '@/core/config';
import { formatMXN } from '@/core/money';
import { isKitchenOrder, statusLabel, type HandoffResult, type Order } from '@/core/orders';
import { canCollectCash, cashPending, changeDue, isCash } from '@/core/payment';
import { staffSeesKitchen } from '@/core/new-orders';
import { nextKitchenStatus } from '@/core/server-orders';
import { AvailabilityProvider, useAvailability } from '@/state/availability';
import { useWorkBranch } from '@/state/work-branch';
import { BRANCHES, getBranch } from '@/core/config';
import { DRIVER_STEP_LABEL, DRIVER_STEP_TEXT, driverNextStep, driverStatusText } from '@/core/drivers';
import { awaitingAccept } from '@/core/new-orders';
import { useMenu } from '@/state/menu';
import { useOrderAlerts } from '@/state/order-alerts';
import { useOrders } from '@/state/orders';
import { useSession } from '@/state/session';
import { usePersistedState } from '@/state/storage';
import { Button, Chip, TextField } from '@/ui/components';
import { CancelOrder } from '@/ui/CancelOrder';
import { DriverPicker } from '@/ui/DriverPicker';
import { PushHealth } from '@/ui/PushHealth';
import { ShoppingTab } from '@/ui/ShoppingTab';
import { TileNav, type Tile } from '@/ui/TileNav';
import { PieceStockBox } from '@/ui/PieceStockBox';
import { KitchenBoard } from '@/ui/KitchenBoard';
import { MemberPoints } from '@/ui/MemberPoints';
import { NavigateButtons } from '@/ui/NavigateButtons';
import { OwnerPanel } from '@/ui/OwnerPanel';
import { colors, font, radius, space } from '@/ui/theme';

/**
 * MODO EQUIPO. Con cuenta de equipo (dueño, encargado, cocina o repartidor) trabaja con los pedidos reales de la
 * sucursal, en vivo: ver la comanda, avanzar el pedido, cobrar el efectivo y entregar con el código del cliente.
 * Quien entra con "Probar sin cuenta" lo usa solo en este teléfono, para enseñar el flujo.
 */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const RESULT_TEXT: Record<Exclude<HandoffResult, 'ok' | 'cash_pending'>, string> = {
  wrong: 'Ese código no coincide. Pídeselo de nuevo al cliente.',
  not_ready: 'Este pedido todavía no está listo ni en camino.',
  closed: 'Este pedido ya está cerrado.',
  locked: 'Demasiados intentos con un código equivocado. Espera 10 minutos o pídele al cliente que revise su código.',
  denied: 'No tienes permiso para entregar pedidos de esta sucursal.',
  cash_denied: 'La cocina no recibe efectivo: que cobre el repartidor, el encargado o el dueño.',
};

function SoldOutTab() {
  useMenu(); // vuelve a dibujar si el dueño cambia el menú
  const { manual: soldOut, isSoldOut, toggle, clearAll, error } = useAvailability();
  const { server } = useOrders();
  const { branchId: workBranch } = useWorkBranch();
  const [view, setView] = useState<BranchStockView | undefined>(undefined);
  // Cada sucursal tiene su menú: la lista de agotados muestra solo lo que esa sucursal vende, con sus nombres.
  useEffect(() => {
    let alive = true;
    setView(undefined);
    if (workBranch === BRANCHES[0].id) return;
    void loadOverrides(workBranch).then((r) => {
      if (!alive || !r.ok) return;
      setView({
        hidden: new Set(r.rows.filter((o) => o.active === false).map((o) => o.product_id)),
        names: new Map(r.rows.filter((o) => o.name).map((o) => [o.product_id, o.name as string])),
      });
    });
    return () => {
      alive = false;
    };
  }, [workBranch]);
  const [query, setQuery] = useState('');
  const q = norm(query.trim());
  const sections = stockSections(view)
    .map((s) => ({ ...s, items: s.items.filter((i) => !q || norm(i.name).includes(q)) }))
    .filter((s) => s.items.length > 0);

  return (
    <View>
      {server ? <PieceStockBox /> : null}
      <Text style={styles.help}>
        Toca un producto para marcarlo como <Text style={{ fontWeight: '800' }}>agotado</Text>. Los clientes ya no podrán pedirlo.
        Vuelve a tocarlo para reactivarlo.
      </Text>
      {error ? <Text style={styles.cashError}>{error}</Text> : null}
      <TextField label="Buscar" value={query} onChangeText={setQuery} placeholder="Ej.: diablo, sprite, kinder…" autoCorrect={false} />
      <View style={styles.summary}>
        <Text style={styles.summaryText}>{soldOut.length === 0 ? 'Todo disponible' : `${soldOut.length} agotado${soldOut.length === 1 ? '' : 's'}`}</Text>
        {soldOut.length > 0 ? (
          <Pressable onPress={clearAll} hitSlop={10} accessibilityRole="button">
            <Text style={styles.reactivate}>Reactivar todo</Text>
          </Pressable>
        ) : null}
      </View>

      {sections.map((s) => (
        <View key={s.id} style={{ marginTop: space.lg }}>
          <Text style={styles.sectionTitle}>{s.title}</Text>
          <View style={styles.box}>
            {s.items.map((item, i) => {
              const out = isSoldOut(item.key);
              const byStock = out && !soldOut.includes(item.key); // se acabó por piezas: se reactiva subiendo la cantidad
              return (
                <Pressable
                  key={item.key}
                  onPress={byStock ? undefined : () => toggle(item.key)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: out }}
                  accessibilityLabel={`${item.name}: ${out ? 'agotado' : 'disponible'}`}
                  style={[styles.row, i > 0 && styles.rowBorder]}
                >
                  <Text style={[styles.rowName, out && { color: colors.textSoft, textDecorationLine: 'line-through' }]}>{item.name}</Text>
                  <Text style={[styles.pill, out ? styles.pillOut : styles.pillOk]}>{byStock ? 'Sin piezas' : out ? 'Agotado' : 'Disponible'}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {sections.length === 0 ? <Text style={styles.help}>No encontramos nada con “{query}”.</Text> : null}
    </View>
  );
}

const ADVANCE_TEXT: Record<'invalid' | 'denied' | 'no_driver', string> = {
  no_driver: 'Primero asigna un repartidor para poder mandarlo en camino.',
  invalid: 'Ese pedido ya cambió de paso. Se actualizó la lista.',
  denied: 'No tienes permiso para avanzar pedidos de esta sucursal.',
};

function DeliveryRow({ order }: { order: Order }) {
  const { confirmHandoff, advance, driverStep, server } = useOrders();
  const { staff } = useSession();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [stepMsg, setStepMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // true = el código ya salió bien y falta recibir el efectivo (el servidor respondió 'cash_pending').
  const [codeOk, setCodeOk] = useState(false);
  const cash = isCash(order);
  const pending = cashPending(order);
  const atCounter = order.status === 'ready' || order.status === 'on_the_way';
  // Con cuenta real los permisos los decide el servidor; aquí solo se esconden los botones que no te tocan.
  const canCollect = !server || canCollectCash(staff?.role);
  const canAdvance = !server || staff?.role === 'owner' || staff?.role === 'manager' || staff?.role === 'kitchen';
  const nextStep = server ? nextKitchenStatus(order) : null;
  // El repartidor lleva su entrega solo: la toma, sale, avisa que llegó y entonces teclea el código (el servidor lo comprueba).
  const isDriver = server && staff?.role === 'driver';
  const mineNext = isDriver ? driverNextStep(order) : null;
  const showCode = atCounter && (!isDriver || !!order.driverArrivedAt);
  const change = changeDue(order.total, order.cashChangeFor);

  // Siempre se pide primero el código. Si el pedido es en efectivo y todavía no se cobra, con el código bueno pasa al cobro.
  const submit = async (cashReceived: boolean) => {
    if (busy) return;
    setBusy(true);
    const r = await confirmHandoff(order.id, code, cashReceived);
    setBusy(false);
    if (r === 'cash_pending') {
      setCodeOk(true);
      setMsg(null);
      return;
    }
    if (r === 'ok') {
      setCode('');
      setCodeOk(false);
      setMsg(null);
      return;
    }
    if (r === 'wrong') setCodeOk(false);
    setMsg(RESULT_TEXT[r]);
  };

  const step = async () => {
    if (busy) return;
    setBusy(true);
    const r = await advance(order.id);
    setBusy(false);
    setStepMsg(r === 'ok' ? null : ADVANCE_TEXT[r]);
  };

  const driverGo = async () => {
    if (busy || !mineNext) return;
    setBusy(true);
    const r = await driverStep(order.id, mineNext);
    setBusy(false);
    setStepMsg(r === 'ok' ? null : DRIVER_STEP_TEXT[r]);
  };

  return (
    <View style={[styles.order, isDriver && !!order.kitchenReadyAt && order.status === 'preparing' && styles.orderReady]}>
      <Text style={styles.orderTitle}>
        {order.number} · {order.mode === 'delivery' ? 'A domicilio' : 'Recoger en sucursal'}
      </Text>
      <Text style={styles.orderSub}>
        {order.contact.name} · {isDriver ? driverStatusText(order) : statusLabel(order.status, order.mode)}
      </Text>
      {order.mode === 'delivery' && order.contact.phone ? (
        <Pressable onPress={() => void Linking.openURL(`tel:+52${order.contact.phone}`)} accessibilityRole="link" hitSlop={8}>
          <Text style={styles.call}>Llamar al cliente: {order.contact.phone}</Text>
        </Pressable>
      ) : null}
      {order.delivery ? (
        <Text style={styles.orderSub}>
          {order.delivery.street}, {order.delivery.colonia}
          {order.delivery.references ? ` (${order.delivery.references})` : ''}
          {order.delivery.access ? ` · ${order.delivery.access.community}` : ''}
        </Text>
      ) : null}
      {order.delivery ? <NavigateButtons delivery={order.delivery} /> : null}
      {mineNext ? (
        <View style={{ marginTop: space.md }}>
          <Button label={busy ? 'Guardando…' : DRIVER_STEP_LABEL[mineNext]} variant={mineNext === 'take' ? 'primary' : 'honey'} onPress={() => void driverGo()} disabled={busy} />
        </View>
      ) : null}
      {isDriver && order.driver && order.status === 'received' ? <Text style={styles.cashHint}>Es tuyo. Te avisamos cuando la cocina lo tenga listo.</Text> : null}
      {canAdvance ? <DriverPicker order={order} /> : null}

      <View style={styles.ticket}>
        <Text style={styles.ticketTitle}>Comanda</Text>
        {order.lines.map((l, i) => (
          <View key={`${l.name}-${i}`} style={{ marginTop: space.xs }}>
            <Text style={styles.ticketLine}>
              {l.quantity}× {l.name}
              {l.isReward ? ' 🎁' : ''}
            </Text>
            {l.details.map((d) => (
              <Text key={d} style={styles.ticketDetail}>
                · {d}
              </Text>
            ))}
            {l.note ? <Text style={styles.ticketNote}>📝 {l.note}</Text> : null}
          </View>
        ))}
      </View>

      {order.tip ? <Text style={styles.paidLine}>🙌 Incluye propina para el repartidor: {formatMXN(order.tip)}</Text> : null}

      {cash ? (
        <View style={[styles.cashBox, !pending && styles.cashBoxDone]}>
          {pending ? (
            <>
              <Text style={styles.cashTitle}>💵 Cobrar en efectivo: {formatMXN(order.total)}</Text>
              <Text style={styles.cashLine}>
                {order.cashChangeFor
                  ? `Paga con ${formatMXN(order.cashChangeFor)} · lleva cambio de ${formatMXN(change)}`
                  : 'Paga justo, sin cambio.'}
              </Text>
              {!atCounter ? <Text style={styles.cashLine}>Se cobra al entregar, después de validar su código.</Text> : null}
            </>
          ) : (
            <Text style={styles.cashDone}>✅ Efectivo recibido · {formatMXN(order.total)}</Text>
          )}
        </View>
      ) : (
        <Text style={styles.paidLine}>💳 Pagado con tarjeta · {formatMXN(order.total)}</Text>
      )}

      {showCode ? (
        codeOk && pending ? (
          <View style={styles.codeOkBox}>
            <Text style={styles.codeOkTitle}>✅ Código correcto</Text>
            {canCollect ? (
              <>
                <Text style={styles.cashLine}>
                  {order.cashChangeFor
                    ? `Recibe ${formatMXN(order.total)} en efectivo (paga con ${formatMXN(order.cashChangeFor)}, entrega ${formatMXN(change)} de cambio).`
                    : `Recibe ${formatMXN(order.total)} en efectivo, sin cambio.`}
                </Text>
                <View style={{ height: space.sm }} />
                <Button label="Efectivo recibido · entregar pedido" variant="honey" onPress={() => submit(true)} disabled={busy} />
              </>
            ) : (
              <Text style={styles.cashLine}>El efectivo lo recibe el repartidor, el encargado o el dueño.</Text>
            )}
            <View style={{ height: space.sm }} />
            <Button label="Volver" variant="ghost" onPress={() => { setCodeOk(false); setMsg(null); }} disabled={busy} />
            {msg ? <Text style={styles.cashError}>{msg}</Text> : null}
          </View>
        ) : (
          <>
            <View style={{ height: space.md }} />
            <TextField
              label="Código que te dice el cliente"
              value={code}
              onChangeText={(v) => {
                setCode(v.replace(/\D/g, '').slice(0, 4));
                setMsg(null);
              }}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="4 dígitos"
              error={msg ?? undefined}
            />
            <Button label={pending ? 'Validar código' : 'Confirmar entrega'} onPress={() => submit(false)} disabled={code.length !== 4 || busy} />
            {pending ? <Text style={styles.cashHint}>Primero el código; después recibes el efectivo.</Text> : null}
          </>
        )
      ) : null}

      {server && nextStep && canAdvance ? (
        <View style={{ marginTop: space.md }}>
          {nextStep === 'on_the_way' ? <Text style={styles.cashHint}>El repartidor lo marca desde su teléfono cuando sale. Úsalo solo si él no puede.</Text> : null}
          <Button label={nextStep === 'on_the_way' ? 'Marcar que ya salió' : `Pasar a "${statusLabel(nextStep, order.mode)}"`} variant={nextStep === 'on_the_way' ? 'ghost' : 'primary'} onPress={step} disabled={busy} />
        </View>
      ) : null}
      {!server && TEST_MODE ? (
        <View style={{ marginTop: space.sm }}>
          <Button label="Avanzar estado (solo pruebas)" variant="ghost" onPress={step} />
        </View>
      ) : null}
      {stepMsg ? <Text style={styles.cashError}>{stepMsg}</Text> : null}
      <CancelOrder order={order} />
    </View>
  );
}

function AlertSoundRow() {
  const { available, enabled, setEnabled, repeat, setRepeat, test } = useOrderAlerts();
  if (!available) return null;
  return (
    <View style={styles.soundBox}>
      <Text style={styles.soundTitle}>🔔 Sonido de pedido nuevo</Text>
      <Text style={styles.soundText}>
        Con la app abierta suena cada pedido pagado o en efectivo; con el equipo bloqueado o en otra app llega como notificación. Con «Repetir» activado vuelve a sonar cada 20 segundos hasta que alguien lo acepte. En
        tablet o navegador, toca «Probar sonido» una vez para que se permita el audio y deja la pantalla encendida (en la pestaña Cocina se queda encendida sola).
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.sm }}>
        <Chip label="Activado" selected={enabled} onPress={() => setEnabled(true)} />
        <Chip label="Apagado" selected={!enabled} onPress={() => setEnabled(false)} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.xs }}>
        <Chip label="Repetir hasta aceptar" selected={repeat} onPress={() => setRepeat(true)} />
        <Chip label="Solo una vez" selected={!repeat} onPress={() => setRepeat(false)} />
      </View>
      <View style={{ marginTop: space.sm }}>
        <Button label="Probar sonido" variant="ghost" onPress={test} />
      </View>
    </View>
  );
}

function DeliveriesTab() {
  const { staffOrders, server } = useOrders();
  const { staff } = useSession();
  const isDriver = server && staff?.role === 'driver';
  const active = staffOrders.filter(isKitchenOrder);
  if (isDriver) {
    // El servidor solo le manda entregas a domicilio de su sucursal: las que nadie ha tomado y las suyas.
    const deliveries = active.filter((o) => o.mode === 'delivery');
    const mine = deliveries.filter((o) => o.driver);
    const free = deliveries.filter((o) => !o.driver);
    return (
      <View>
        <PushHealth />
        <Text style={styles.live}>● En vivo: las entregas nuevas aparecen solas.</Text>
        {deliveries.length === 0 ? <Text style={styles.empty}>No hay entregas por ahora. Te avisamos cuando entre una.</Text> : null}
        {mine.length > 0 ? <Text style={styles.sectionTitle}>Tus entregas ({mine.length})</Text> : null}
        {mine.map((o) => <DeliveryRow key={o.id} order={o} />)}
        {free.length > 0 ? <Text style={styles.sectionTitle}>Por tomar ({free.length})</Text> : null}
        {free.map((o) => <DeliveryRow key={o.id} order={o} />)}
      </View>
    );
  }
  return (
    <View>
      <PushHealth />
      <AlertSoundRow />
      <Text style={styles.help}>
        Aquí están los pedidos en curso. En los pedidos a domicilio, el <Text style={{ fontWeight: '800' }}>repartidor</Text> marca desde su teléfono cuándo sale, cuándo llega y
        entrega con el <Text style={{ fontWeight: '800' }}>código de 4 dígitos</Text> del cliente. Para recoger, pídele el código al cliente y tecléalo aquí. Para cancelar
        necesitas un <Text style={{ fontWeight: '800' }}>código del dueño</Text>.
      </Text>
      {TEST_MODE ? (
        <Text style={[styles.help, { fontStyle: 'italic' }]}>Prueba: el código del cliente aparece en la pantalla de su pedido (pestaña Pedidos).</Text>
      ) : null}
      {server ? <Text style={styles.live}>● En vivo: los pedidos nuevos aparecen solos.</Text> : null}
      {active.length === 0 ? <Text style={styles.empty}>No hay pedidos en curso.</Text> : active.map((o) => <DeliveryRow key={o.id} order={o} />)}
    </View>
  );
}

type StaffTab = 'soldout' | 'deliveries' | 'kitchen' | 'owner' | 'points' | 'shopping';

export default function StaffScreen() {
  const insets = useSafeAreaInsets();
  const { staff, isDemo } = useSession();
  const { server, staffOrders } = useOrders();
  // El panel del dueño solo aparece con cuenta real de dueño (la base de datos además lo exige en cada cambio).
  // En la versión de pruebas (TEST_MODE) también se ve en "Probar sin cuenta" para poder revisarlo.
  const isOwner = (server && staff?.role === 'owner') || (TEST_MODE && isDemo);
  // Cocina: dueño, encargado y cocina con cuenta real; el repartidor no. En "Probar sin cuenta" se ve para enseñarla.
  const seesKitchen = server ? !!staff && staffSeesKitchen(staff.role) : true;
  // Se acuerda de la última pestaña: la tablet de cocina vuelve a abrir en "Cocina".
  const [stored, setStored] = usePersistedState<StaffTab>('tw:staff-tab', 'soldout');
  const [picked, setPicked] = useState<StaffTab | null>(null); // lo que se eligió ahora manda sobre lo guardado
  const saved = picked ?? stored;
  const setTab = (t: StaffTab) => {
    setPicked(t);
    setStored(t);
  };
  // Sumar puntos por compras en la sucursal: dueño y encargado con cuenta real.
  const canPoints = server && (staff?.role === 'owner' || staff?.role === 'manager');
  const work = useWorkBranch();
  // Los agotados los llevan dueño, encargado y cocina; el repartidor solo ve sus pedidos.
  const allowed: Record<StaffTab, boolean> = { owner: isOwner, kitchen: seesKitchen, soldout: seesKitchen, shopping: server && seesKitchen, points: canPoints, deliveries: true };
  // Al tocar una notificación se abre directo la pestaña que toca.
  const { tab: asked, n: notice } = useLocalSearchParams<{ tab?: string; n?: string }>();
  useEffect(() => {
    if (asked === 'kitchen' || asked === 'deliveries' || asked === 'shopping') setPicked(asked);
  }, [asked, notice]);
  const tab: StaffTab = allowed[saved] ? saved : allowed.kitchen ? 'kitchen' : 'deliveries';
  const orders = staffOrders.filter(isKitchenOrder);
  const all: Tile<StaffTab>[] = [
    { id: 'kitchen', label: 'Cocina', icon: 'chef', badge: server ? awaitingAccept(orders) : 0 },
    { id: 'deliveries', label: 'Pedidos', icon: 'orders' },
    { id: 'soldout', label: 'Agotados', icon: 'soldout' },
    { id: 'shopping', label: 'Compras', icon: 'cart' },
    { id: 'points', label: 'Mesa', icon: 'qr' },
    { id: 'owner', label: 'Dueño', icon: 'owner' },
  ];
  const tiles = all.filter((t) => allowed[t.id]);
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }} keyboardShouldPersistTaps="handled">
        {server && staff ? (
          <View style={{ marginBottom: space.md }}>
            <Text style={styles.sectionTitle}>Sucursal: {getBranch(work.branchId).name}</Text>
            {work.canChoose && BRANCHES.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {BRANCHES.map((b) => (
                  <Chip key={b.id} label={b.name} selected={work.branchId === b.id} onPress={() => work.choose(b.id)} />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
        {tiles.length > 1 ? (
          <View style={{ marginBottom: space.xl }}>
            <TileNav tiles={tiles} selected={tab} onSelect={setTab} />
          </View>
        ) : null}
        <AvailabilityProvider branchId={server && staff ? work.branchId : undefined}>
          {tab === 'kitchen' ? <KitchenBoard /> : tab === 'soldout' ? <SoldOutTab /> : tab === 'owner' ? <OwnerPanel /> : tab === 'points' ? <MemberPoints /> : tab === 'shopping' ? <ShoppingTab /> : <DeliveriesTab />}
        </AvailabilityProvider>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  soundBox: { backgroundColor: '#FFF6E0', borderColor: colors.honey, borderWidth: 1.5, borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg },
  soundTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  soundText: { fontSize: font.small + 1, color: colors.textSoft, marginTop: space.xs, lineHeight: 20 },
  help: { fontSize: font.body - 1, color: colors.textSoft, lineHeight: 22, marginBottom: space.lg },
  empty: { fontSize: font.body, color: colors.textSoft, textAlign: 'center', paddingVertical: space.xl },
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryText: { fontSize: font.body, fontWeight: '800', color: colors.brown },
  reactivate: { fontSize: font.body - 1, fontWeight: '700', color: colors.danger },
  sectionTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginBottom: space.sm },
  box: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.cream, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingHorizontal: space.lg, paddingVertical: space.sm },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.cream },
  rowName: { flex: 1, fontSize: font.body, color: colors.text, fontWeight: '600' },
  pill: { fontSize: font.small, fontWeight: '800', paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden', marginLeft: space.md },
  pillOk: { backgroundColor: '#EEF6EE', color: colors.success },
  pillOut: { backgroundColor: '#FBEDEC', color: colors.danger },
  order: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.cream, padding: space.lg, marginBottom: space.md },
  cashBox: { backgroundColor: '#FFF6E0', borderColor: colors.honey, borderWidth: 1.5, borderRadius: radius.md, padding: space.md, marginTop: space.md },
  cashBoxDone: { backgroundColor: '#EEF6EE', borderColor: '#BFDDBF' },
  cashTitle: { fontSize: font.body, fontWeight: '800', color: colors.brown },
  cashLine: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2 },
  cashDone: { fontSize: font.body, fontWeight: '800', color: colors.success },
  cashError: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginTop: space.sm },
  cashHint: { color: colors.textSoft, fontSize: font.small + 1, marginTop: space.sm },
  codeOkBox: { backgroundColor: '#EEF6EE', borderColor: '#BFDDBF', borderWidth: 1.5, borderRadius: radius.md, padding: space.md, marginTop: space.md },
  codeOkTitle: { fontSize: font.body, fontWeight: '800', color: colors.success, marginBottom: space.xs },
  live: { fontSize: font.small + 1, color: colors.success, fontWeight: '700', marginBottom: space.md },
  paidLine: { fontSize: font.body - 1, color: colors.textSoft, fontWeight: '700', marginTop: space.md },
  ticket: { backgroundColor: colors.paper, borderRadius: radius.md, borderWidth: 1, borderColor: colors.cream, padding: space.md, marginTop: space.md },
  ticketTitle: { fontSize: font.small + 1, fontWeight: '800', color: colors.textSoft, textTransform: 'uppercase', letterSpacing: 0.5 },
  ticketLine: { fontSize: font.body, fontWeight: '800', color: colors.text },
  ticketDetail: { fontSize: font.small + 1, color: colors.textSoft, marginLeft: space.sm, lineHeight: 20 },
  ticketNote: { fontSize: font.small + 1, color: colors.brown, fontWeight: '700', marginLeft: space.sm, marginTop: 2 },
  orderReady: { borderColor: colors.success, borderWidth: 2.5 },
  call: { fontSize: font.body - 1, fontWeight: '800', color: colors.brown, textDecorationLine: 'underline', marginTop: space.sm },
  orderTitle: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  orderSub: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
});
