import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { getBranch } from '@/core/config';
import { dayLabel, groupByCustomer, localDay, momentLabel, spentIn, type HistoryOrder } from '@/core/history';
import { formatMXN } from '@/core/money';
import { statusLabel } from '@/core/orders';
import { isCash } from '@/core/payment';
import { loadCustomer, loadDay, searchOrders } from '@/state/history';
import { useWorkBranch } from '@/state/work-branch';
import { Button, Card, Chip, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

type Loaded = { key: string; orders: HistoryOrder[] | null };

/** Dueño → Historial: pedidos del día por cliente; al tocar un cliente o un pedido se abre todo su historial. */
export function HistorySection() {
  const { branchId } = useWorkBranch();
  const offset = getBranch(branchId).schedule.utcOffsetHours;
  const today = localDay(Date.now(), offset);
  const [day, setDay] = useState(today);
  const [query, setQuery] = useState('');
  const [customer, setCustomer] = useState<{ id: string; orderId?: string } | null>(null);
  const [data, setData] = useState<Loaded | null>(null);
  const [retry, setRetry] = useState(0);
  const searching = query.trim().length >= 2;
  const key = `${branchId}|${searching ? query.trim() : day}|${retry}`;

  useEffect(() => {
    let alive = true;
    const t = setTimeout(
      () => void (searching ? searchOrders(branchId, query) : loadDay(branchId, day, offset)).then((orders) => alive && setData({ key, orders })),
      searching ? 350 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key, branchId, searching, query, day, offset]);

  if (customer) return <CustomerHistory id={customer.id} openOrder={customer.orderId} onBack={() => setCustomer(null)} />;

  const ready = data?.key === key;
  const orders = ready ? data.orders : null;
  const groups = groupByCustomer(orders ?? []);
  return (
    <View>
      <TextField label="Buscar cliente (todos los días)" value={query} onChangeText={setQuery} placeholder="Nombre o celular" autoCorrect={false} />
      {!searching ? (
        <View style={styles.dayRow}>
          <Chip label="‹ Anterior" onPress={() => setDay(day - 1)} />
          <Text style={styles.day}>{dayLabel(day, today)}</Text>
          {day < today ? <Chip label="Siguiente ›" onPress={() => setDay(day + 1)} /> : <View style={{ width: 110 }} />}
        </View>
      ) : null}
      {!ready ? <Text style={styles.sub}>Cargando…</Text> : null}
      {ready && orders === null ? (
        <View>
          <Text style={styles.sub}>No pudimos cargar los pedidos. Revisa tu internet.</Text>
          <Button label="Intentar de nuevo" variant="ghost" onPress={() => setRetry(retry + 1)} />
        </View>
      ) : null}
      {orders ? (
        <Text style={styles.summary}>
          {orders.length === 0 ? (searching ? 'No encontramos pedidos con ese nombre o celular.' : 'No hubo pedidos este día.') : `${orders.length} ${orders.length === 1 ? 'pedido' : 'pedidos'} · ${groups.length} ${groups.length === 1 ? 'cliente' : 'clientes'} · ${formatMXN(spentIn(orders))}`}
        </Text>
      ) : null}
      {groups.map((g) => (
        <Card key={g.customerId} style={{ marginBottom: space.md }}>
          <Pressable onPress={() => setCustomer({ id: g.customerId })} accessibilityRole="button" accessibilityLabel={`Ver todo el historial de ${g.name}`}>
            <Text style={styles.name}>{g.name}</Text>
            <Text style={styles.link}>Ver todo su historial ›</Text>
          </Pressable>
          {g.orders.map((o) => (
            <Pressable key={o.id} onPress={() => setCustomer({ id: g.customerId, orderId: o.id })} accessibilityRole="button" style={styles.order}>
              <View style={{ flex: 1 }}>
                <Text style={styles.number}>{o.number}</Text>
                <Text style={styles.sub}>{momentLabel(o.createdAt, offset)} · {statusLabel(o.status, o.mode)}</Text>
              </View>
              <Text style={[styles.total, o.status === 'cancelled' && styles.cancelled]}>{formatMXN(o.total)}</Text>
            </Pressable>
          ))}
        </Card>
      ))}
    </View>
  );
}

function CustomerHistory({ id, openOrder, onBack }: { id: string; openOrder?: string; onBack: () => void }) {
  const [orders, setOrders] = useState<HistoryOrder[] | null | undefined>(undefined);
  const [open, setOpen] = useState<string | undefined>(openOrder);
  useEffect(() => {
    let alive = true;
    void loadCustomer(id).then((o) => alive && setOrders(o));
    return () => {
      alive = false;
    };
  }, [id]);
  const last = orders?.[0];
  const good = (orders ?? []).filter((o) => o.status !== 'cancelled');
  return (
    <View>
      <Button label="‹ Regresar a los pedidos" variant="ghost" onPress={onBack} />
      <View style={{ height: space.md }} />
      {orders === undefined ? <Text style={styles.sub}>Cargando…</Text> : null}
      {orders === null ? <Text style={styles.sub}>No pudimos cargar su historial. Revisa tu internet.</Text> : null}
      {last ? (
        <Card style={{ marginBottom: space.md }}>
          <Text style={styles.name}>{last.contact.name}</Text>
          {last.contact.phone ? (
            <Pressable onPress={() => void Linking.openURL(`tel:+52${last.contact.phone}`)} accessibilityRole="link" hitSlop={8}>
              <Text style={styles.link}>Llamar al {last.contact.phone}</Text>
            </Pressable>
          ) : null}
          <Text style={styles.summary}>
            {good.length} {good.length === 1 ? 'pedido' : 'pedidos'} · {formatMXN(spentIn(good))} en total
          </Text>
        </Card>
      ) : null}
      {orders?.map((o) => {
        const isOpen = open === o.id;
        const offset = getBranch(o.branchId).schedule.utcOffsetHours;
        return (
          <Card key={o.id} style={{ marginBottom: space.sm }}>
            <Pressable onPress={() => setOpen(isOpen ? undefined : o.id)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={styles.head}>
              <View style={{ flex: 1 }}>
                <Text style={styles.number}>{o.number} {isOpen ? '▲' : '▼'}</Text>
                <Text style={styles.sub}>{momentLabel(o.createdAt, offset)} · {getBranch(o.branchId).name}</Text>
                <Text style={styles.sub}>{o.mode === 'delivery' ? 'A domicilio' : 'Para recoger'} · {isCash(o) ? 'Efectivo' : 'Tarjeta'} · {statusLabel(o.status, o.mode)}</Text>
              </View>
              <Text style={[styles.total, o.status === 'cancelled' && styles.cancelled]}>{formatMXN(o.total)}</Text>
            </Pressable>
            {isOpen ? (
              <View style={styles.detail}>
                {o.lines.map((l, i) => (
                  <View key={`${l.name}-${i}`} style={{ marginBottom: space.sm }}>
                    <Text style={styles.line}>{l.quantity}× {l.name}</Text>
                    {l.details.map((d) => <Text key={d} style={styles.sub}>· {d}</Text>)}
                    {l.note ? <Text style={styles.sub}>Nota: {l.note}</Text> : null}
                  </View>
                ))}
                {o.delivery ? <Text style={styles.sub}>Entrega: {o.delivery.street}, {o.delivery.colonia}</Text> : null}
                {o.driver ? <Text style={styles.sub}>Lo llevó: {o.driver.name}</Text> : null}
                {o.couponCode ? <Text style={styles.sub}>Cupón: {o.couponCode}</Text> : null}
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  day: { fontSize: font.h3, fontWeight: '900', color: colors.brown, textTransform: 'capitalize', marginBottom: space.sm },
  summary: { fontSize: font.body, fontWeight: '800', color: colors.brown, marginVertical: space.sm },
  name: { fontSize: font.h3, fontWeight: '900', color: colors.text },
  link: { fontSize: font.small + 1, fontWeight: '800', color: colors.brown, textDecorationLine: 'underline', marginTop: 4, marginBottom: 4 },
  sub: { fontSize: font.small, color: colors.textSoft, marginTop: 2, lineHeight: 19 },
  order: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderTopWidth: 1, borderTopColor: colors.cream, marginTop: space.sm, paddingTop: space.sm },
  head: { flexDirection: 'row', alignItems: 'center' },
  number: { fontSize: font.body, fontWeight: '800', color: colors.text },
  total: { fontSize: font.body, fontWeight: '900', color: colors.brown, marginLeft: space.md },
  cancelled: { color: colors.textSoft, textDecorationLine: 'line-through' },
  detail: { backgroundColor: colors.paper, borderRadius: radius.md, padding: space.md, marginTop: space.md },
  line: { fontSize: font.body, fontWeight: '700', color: colors.text },
});
