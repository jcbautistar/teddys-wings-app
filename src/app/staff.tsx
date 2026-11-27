import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { stockSections } from '@/core/availability';
import { TEST_MODE } from '@/core/config';
import { isActive, statusLabel, type HandoffResult, type Order } from '@/core/orders';
import { useAvailability } from '@/state/availability';
import { useOrders } from '@/state/orders';
import { Button, Chip, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

/**
 * MODO EQUIPO (prototipo). Hoy corre en este teléfono para probar el flujo; con el servidor será
 * una app/pantalla para el personal de la sucursal y los repartidores, con su propia cuenta.
 */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const RESULT_TEXT: Record<Exclude<HandoffResult, 'ok'>, string> = {
  wrong: 'Ese código no coincide. Pídeselo de nuevo al cliente.',
  not_ready: 'Este pedido todavía no está listo ni en camino.',
  closed: 'Este pedido ya está cerrado.',
};

function SoldOutTab() {
  const { soldOut, isSoldOut, toggle, clearAll } = useAvailability();
  const [query, setQuery] = useState('');
  const q = norm(query.trim());
  const sections = stockSections()
    .map((s) => ({ ...s, items: s.items.filter((i) => !q || norm(i.name).includes(q)) }))
    .filter((s) => s.items.length > 0);

  return (
    <View>
      <Text style={styles.help}>
        Toca un producto para marcarlo como <Text style={{ fontWeight: '800' }}>agotado</Text>. Los clientes ya no podrán pedirlo.
        Vuelve a tocarlo para reactivarlo.
      </Text>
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
              return (
                <Pressable
                  key={item.key}
                  onPress={() => toggle(item.key)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: out }}
                  accessibilityLabel={`${item.name}: ${out ? 'agotado' : 'disponible'}`}
                  style={[styles.row, i > 0 && styles.rowBorder]}
                >
                  <Text style={[styles.rowName, out && { color: colors.textSoft, textDecorationLine: 'line-through' }]}>{item.name}</Text>
                  <Text style={[styles.pill, out ? styles.pillOut : styles.pillOk]}>{out ? 'Agotado' : 'Disponible'}</Text>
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

function DeliveryRow({ order }: { order: Order }) {
  const { confirmHandoff, advance } = useOrders();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const submit = () => {
    const r = confirmHandoff(order.id, code);
    setMsg(r === 'ok' ? null : RESULT_TEXT[r]);
    if (r === 'ok') setCode('');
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
          {order.delivery.access ? ` · ${order.delivery.access.community}` : ''}
        </Text>
      ) : null}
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
      <Button label="Confirmar entrega" onPress={submit} disabled={code.length !== 4} />
      {TEST_MODE ? (
        <View style={{ marginTop: space.sm }}>
          <Button label="Avanzar estado (solo pruebas)" variant="ghost" onPress={() => advance(order.id)} />
        </View>
      ) : null}
    </View>
  );
}

function DeliveriesTab() {
  const { orders } = useOrders();
  const active = orders.filter(isActive);
  return (
    <View>
      <Text style={styles.help}>
        Cuando entregues el pedido, pídele su <Text style={{ fontWeight: '800' }}>código de 4 dígitos</Text> al cliente y tecléalo aquí. Si coincide, el
        pedido se marca como entregado y al cliente le aparece el agradecimiento.
      </Text>
      {TEST_MODE ? (
        <Text style={[styles.help, { fontStyle: 'italic' }]}>Prueba: el código del cliente aparece en la pantalla de su pedido (pestaña Pedidos).</Text>
      ) : null}
      {active.length === 0 ? <Text style={styles.empty}>No hay pedidos en curso.</Text> : active.map((o) => <DeliveryRow key={o.id} order={o} />)}
    </View>
  );
}

export default function StaffScreen() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<'soldout' | 'deliveries'>('soldout');
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', marginBottom: space.lg }}>
          <Chip label="Agotados" selected={tab === 'soldout'} onPress={() => setTab('soldout')} />
          <Chip label="Entregas" selected={tab === 'deliveries'} onPress={() => setTab('deliveries')} />
        </View>
        {tab === 'soldout' ? <SoldOutTab /> : <DeliveriesTab />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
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
  orderTitle: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  orderSub: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
});
