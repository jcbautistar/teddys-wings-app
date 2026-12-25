import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { useMenu } from '@/state/menu';
import { useOrderAlerts } from '@/state/order-alerts';
import { useOrders } from '@/state/orders';
import { useSession } from '@/state/session';
import { usePersistedState } from '@/state/storage';
import { Button, Chip, TextField } from '@/ui/components';
import { CancelOrder } from '@/ui/CancelOrder';
import { useDrivers } from '@/state/drivers';
import { DriverPicker } from '@/ui/DriverPicker';
import { TablesBoard } from '@/ui/TablesBoard';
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
  const { confirmHandoff, advance, server } = useOrders();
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
  // El repartidor asignado puede marcar su pedido «en camino» (el servidor lo vuelve a comprobar).
  const driverCanGo = server && staff?.role === 'driver' && !!order.driver && nextStep === 'on_the_way';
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

  return (
    <View style={styles.order}>
      <Text style={styles.orderTitle}>
        {order.number} · {order.mode === 'delivery' ? 'A domicilio' : 'Recoger en sucursal'}
      </Text>
      <Text style={styles.orderSub}>
        {order.contact.name} · {statusLabel(order.status, order.mode)}
      </Text>
      {order.delivery ? (
        <Text style={styles.orderSub}>
          {order.delivery.street}, {order.delivery.colonia}
          {order.delivery.references ? ` (${order.delivery.references})` : ''}
          {order.delivery.access ? ` · ${order.delivery.access.community}` : ''}
        </Text>
      ) : null}
      {order.delivery ? <NavigateButtons delivery={order.delivery} /> : null}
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

      {atCounter ? (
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

      {server && nextStep && (canAdvance || driverCanGo) ? (
        <View style={{ marginTop: space.md }}>
          <Button label={`Pasar a "${statusLabel(nextStep, order.mode)}"`} onPress={step} disabled={busy} />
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
        Suena cuando entra un pedido pagado o en efectivo, mientras la app esté abierta. Con «Repetir» activado vuelve a sonar cada 20 segundos hasta que alguien lo acepte. En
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
  const { staff, user } = useSession();
  const { drivers } = useDrivers(staff?.role === 'driver' ? (staff.branchId ?? undefined) : undefined, true);
  // El repartidor solo ve los pedidos que le asignaron (se reconoce por el correo con el que se dio de alta).
  const mine = staff?.role === 'driver' ? drivers?.find((d) => d.email && d.email === user?.email?.toLowerCase())?.id : undefined;
  const active = staffOrders.filter(isKitchenOrder).filter((o) => staff?.role !== 'driver' || (mine && o.driver?.id === mine));
  return (
    <View>
      <AlertSoundRow />
      <Text style={styles.help}>
        Aquí están los pedidos en curso. Cocina los pasa de <Text style={{ fontWeight: '800' }}>recibido</Text> a{' '}
        <Text style={{ fontWeight: '800' }}>preparando</Text> y a <Text style={{ fontWeight: '800' }}>listo</Text>. Al entregar, pídele al cliente su{' '}
        <Text style={{ fontWeight: '800' }}>código de 4 dígitos</Text> y tecléalo. Si el pedido es en{' '}
        <Text style={{ fontWeight: '800' }}>efectivo</Text>, con el código correcto recibe el dinero y toca «Efectivo recibido»: así se entrega. Para
        cancelar un pedido necesitas un <Text style={{ fontWeight: '800' }}>código del dueño</Text>.
      </Text>
      {TEST_MODE ? (
        <Text style={[styles.help, { fontStyle: 'italic' }]}>Prueba: el código del cliente aparece en la pantalla de su pedido (pestaña Pedidos).</Text>
      ) : null}
      {server ? <Text style={styles.live}>● En vivo: los pedidos nuevos aparecen solos.</Text> : null}
      {active.length === 0 ? <Text style={styles.empty}>No hay pedidos en curso.</Text> : active.map((o) => <DeliveryRow key={o.id} order={o} />)}
    </View>
  );
}

type StaffTab = 'soldout' | 'deliveries' | 'kitchen' | 'owner' | 'points' | 'tables';

export default function StaffScreen() {
  const insets = useSafeAreaInsets();
  const { staff, isDemo } = useSession();
  const { server } = useOrders();
  // El panel del dueño solo aparece con cuenta real de dueño (la base de datos además lo exige en cada cambio).
  // En la versión de pruebas (TEST_MODE) también se ve en "Probar sin cuenta" para poder revisarlo.
  const isOwner = (server && staff?.role === 'owner') || (TEST_MODE && isDemo);
  // Cocina: dueño, encargado y cocina con cuenta real; el repartidor no. En "Probar sin cuenta" se ve para enseñarla.
  const seesKitchen = server ? !!staff && staffSeesKitchen(staff.role) : true;
  // Se acuerda de la última pestaña: la tablet de cocina vuelve a abrir en "Cocina".
  const [saved, setTab] = usePersistedState<StaffTab>('tw:staff-tab', 'soldout');
  // Sumar puntos por compras en la sucursal: dueño y encargado con cuenta real.
  const canPoints = server && (staff?.role === 'owner' || staff?.role === 'manager');
  const work = useWorkBranch();
  // Los agotados los llevan dueño, encargado y cocina; el repartidor solo ve sus pedidos.
  const allowed: Record<StaffTab, boolean> = { owner: isOwner, kitchen: seesKitchen, soldout: seesKitchen, tables: seesKitchen, points: canPoints, deliveries: true };
  const tab: StaffTab = allowed[saved] ? saved : allowed.soldout ? 'soldout' : 'deliveries';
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
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.lg }}>
          {seesKitchen ? <Chip label="Cocina" selected={tab === 'kitchen'} onPress={() => setTab('kitchen')} /> : null}
          {seesKitchen ? <Chip label="Agotados" selected={tab === 'soldout'} onPress={() => setTab('soldout')} /> : null}
          <Chip label="Pedidos" selected={tab === 'deliveries'} onPress={() => setTab('deliveries')} />
          {server && seesKitchen ? <Chip label="Reservas" selected={tab === 'tables'} onPress={() => setTab('tables')} /> : null}
          {canPoints ? <Chip label="Mesa" selected={tab === 'points'} onPress={() => setTab('points')} /> : null}
          {isOwner ? <Chip label="Dueño" selected={tab === 'owner'} onPress={() => setTab('owner')} /> : null}
        </View>
        <AvailabilityProvider branchId={server && staff ? work.branchId : undefined}>
          {tab === 'kitchen' ? <KitchenBoard /> : tab === 'soldout' ? <SoldOutTab /> : tab === 'owner' ? <OwnerPanel /> : tab === 'points' ? <MemberPoints /> : tab === 'tables' ? <TablesBoard /> : <DeliveriesTab />}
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
  orderTitle: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  orderSub: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
});
