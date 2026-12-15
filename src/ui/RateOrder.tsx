import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FEEDBACK_RESULT_TEXT, MAX_COMMENT, STAR_LABELS, cleanFeedback, ratableItems, validateFeedback } from '@/core/rating';
import type { Order } from '@/core/orders';
import { useOrders } from '@/state/orders';
import { supabase } from '@/state/supabase';
import { Button, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <View>
      <Text style={styles.q}>{label}</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => onChange(n)} accessibilityRole="radio" accessibilityLabel={`${n} estrellas`} accessibilityState={{ checked: value === n }} hitSlop={4}>
            <Text style={[styles.star, n <= value ? styles.starOn : styles.starOff]}>★</Text>
          </Pressable>
        ))}
      </View>
      {value > 0 ? <Text style={styles.starLabel}>{STAR_LABELS[value]}</Text> : null}
    </View>
  );
}

/** Después de entregado: calificar el pedido, al repartidor y los productos. Una sola vez por pedido. */
export function RateOrder({ order }: { order: Order }) {
  const { server } = useOrders();
  const items = ratableItems(order);
  const [done, setDone] = useState<boolean | null>(null);
  const [orderRating, setOrderRating] = useState(0);
  const [driverRating, setDriverRating] = useState(0);
  const [votes, setVotes] = useState<Record<string, boolean>>({});
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!server) return;
    let alive = true;
    void supabase
      .from('order_feedback')
      .select('order_id')
      .eq('order_id', order.id)
      .maybeSingle()
      .then(({ data }) => alive && setDone(!!data));
    return () => {
      alive = false;
    };
  }, [server, order.id]);

  if (!server || done === null) return null;
  if (done) {
    return (
      <View style={styles.box}>
        <Text style={styles.title}>Gracias por calificar tu pedido 🧡</Text>
      </View>
    );
  }

  const send = async () => {
    const input = {
      orderRating,
      driverRating: order.mode === 'delivery' && driverRating > 0 ? driverRating : undefined,
      comment,
      items: items.filter((n) => votes[n] !== undefined).map((name) => ({ name, up: votes[name] })),
    };
    const problem = validateFeedback(input, order.mode);
    if (problem) return setMsg(problem);
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc('submit_feedback', { p_order: order.id, ...cleanFeedback(input, order.mode) });
    setBusy(false);
    if (error) return setMsg('No pudimos enviar tu opinión. Inténtalo de nuevo en un momento.');
    const result = String(data);
    if (result === 'ok' || result === 'already') setDone(true);
    else setMsg(FEEDBACK_RESULT_TEXT[result] ?? FEEDBACK_RESULT_TEXT.invalid);
  };

  return (
    <View style={styles.box}>
      <Text style={styles.title}>¿Cómo estuvo tu pedido?</Text>
      <Text style={styles.sub}>Solo lo vemos nosotros; nos ayuda a mejorar.</Text>
      <View style={{ height: space.md }} />
      <Stars value={orderRating} onChange={setOrderRating} label="Tu pedido en general" />
      {order.mode === 'delivery' ? (
        <>
          <View style={{ height: space.md }} />
          <Stars value={driverRating} onChange={setDriverRating} label="Tu repartidor (opcional)" />
        </>
      ) : null}
      {items.length > 0 ? (
        <>
          <View style={{ height: space.md }} />
          <Text style={styles.q}>¿Qué tal estuvieron tus productos? (opcional)</Text>
          {items.map((name) => (
            <View key={name} style={styles.itemRow}>
              <Text style={styles.itemName} numberOfLines={2}>
                {name}
              </Text>
              {[true, false].map((up) => (
                <Pressable
                  key={String(up)}
                  onPress={() => setVotes((v) => ({ ...v, [name]: up }))}
                  accessibilityRole="button"
                  accessibilityLabel={`${up ? 'Me gustó' : 'No me gustó'}: ${name}`}
                  accessibilityState={{ selected: votes[name] === up }}
                  style={[styles.thumb, votes[name] === up && styles.thumbOn]}
                >
                  <Text style={styles.thumbText}>{up ? '👍' : '👎'}</Text>
                </Pressable>
              ))}
            </View>
          ))}
        </>
      ) : null}
      <View style={{ height: space.md }} />
      <TextField label="Comentarios (opcional)" value={comment} onChangeText={setComment} multiline maxLength={MAX_COMMENT} hint="Cuéntanos qué te gustó o qué podemos mejorar." />
      {msg ? <Text style={styles.error}>{msg}</Text> : null}
      <View style={{ height: space.sm }} />
      <Button label={busy ? 'Enviando…' : 'Enviar mi opinión'} onPress={() => void send()} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.white, borderRadius: radius.lg, padding: space.lg, marginTop: space.lg, borderWidth: 1, borderColor: colors.cream },
  title: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  sub: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2 },
  q: { fontSize: font.body, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  star: { fontSize: 40 },
  starOn: { color: colors.tan },
  starOff: { color: colors.greige },
  starLabel: { fontSize: font.small + 1, color: colors.textSoft, fontWeight: '700' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  itemName: { flex: 1, fontSize: font.body, color: colors.text },
  thumb: { width: 48, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.greige, alignItems: 'center', justifyContent: 'center' },
  thumbOn: { backgroundColor: colors.honey, borderColor: colors.tan },
  thumbText: { fontSize: 22 },
  error: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginTop: space.sm },
});
