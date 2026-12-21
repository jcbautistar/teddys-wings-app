import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getBranch, reviewLink } from '@/core/config';
import { driverTitle } from '@/core/drivers';
import { DRIVER_TAGS, FEEDBACK_RESULT_TEXT, MAX_COMMENT, asksGoogleReview, STAR_LABELS, cleanFeedback, ratableItems, validateFeedback } from '@/core/rating';
import type { Order } from '@/core/orders';
import { useOrders } from '@/state/orders';
import { supabase } from '@/state/supabase';
import { Button, TextField } from '@/ui/components';
import { DriverAvatar } from '@/ui/DriverAvatar';
import { Bounce } from '@/ui/motion';
import { Icon } from '@/ui/Icon';
import { colors, font, radius, space } from '@/ui/theme';

function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <View>
      <Text style={styles.q}>{label}</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <Bounce
            key={n}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              onChange(n);
            }}
            accessibilityRole="radio"
            accessibilityLabel={`${n} estrellas`}
            accessibilityState={{ checked: value === n }}
            hitSlop={4}
          >
            <Icon name="star" size={42} color={n <= value ? colors.tan : colors.greige} filled={n <= value} />
          </Bounce>
        ))}
      </View>
      {value > 0 ? <Text style={styles.starLabel}>{STAR_LABELS[value]}</Text> : null}
    </View>
  );
}

/**
 * Después de entregado: una hoja desde abajo para calificar al repartidor (con su foto), el pedido y los productos.
 * Una sola vez por pedido. Con 4 o 5 estrellas al pedido se invita a calificar en Google.
 */
export function RateOrder({ order }: { order: Order }) {
  const { server, markReviewed } = useOrders();
  const insets = useSafeAreaInsets();
  const items = ratableItems(order);
  const [done, setDone] = useState<boolean | null>(null);
  const [savedRating, setSavedRating] = useState(0);
  const [open, setOpen] = useState(true);
  const [orderRating, setOrderRating] = useState(0);
  const [driverRating, setDriverRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [votes, setVotes] = useState<Record<string, boolean>>({});
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const branch = getBranch(order.branchId);
  const hasDriver = order.mode === 'delivery' && !!order.driver;

  useEffect(() => {
    if (!server) return;
    let alive = true;
    void supabase
      .from('order_feedback')
      .select('order_id, order_rating')
      .eq('order_id', order.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        setDone(!!data);
        setSavedRating(Number((data as { order_rating?: number } | null)?.order_rating) || 0);
      });
    return () => {
      alive = false;
    };
  }, [server, order.id]);

  if (!server || done === null) return null;

  if (done) {
    return (
      <View style={styles.box}>
        <Text style={styles.title}>Gracias por calificar tu pedido 🧡</Text>
        {asksGoogleReview(savedRating) ? (
          <>
            <Text style={styles.sub}>Nos alegra que te haya gustado. ¿Nos cuentas también en Google? Toma menos de un minuto.</Text>
            <View style={{ height: space.md }} />
            <Button
              label={order.reviewed ? '⭐ Calificar de nuevo en Google' : '⭐ Calificar en Google'}
              onPress={() => {
                markReviewed(order.id);
                void Linking.openURL(reviewLink(branch));
              }}
            />
          </>
        ) : null}
      </View>
    );
  }

  const toggleTag = (id: string) => setTags((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  const send = async () => {
    const input = {
      orderRating,
      driverRating: order.mode === 'delivery' && driverRating > 0 ? driverRating : undefined,
      driverTags: tags,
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
    if (result === 'ok' || result === 'already') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSavedRating(orderRating);
      setDone(true);
      setOpen(false);
    } else setMsg(FEEDBACK_RESULT_TEXT[result] ?? FEEDBACK_RESULT_TEXT.invalid);
  };

  return (
    <>
      <View style={styles.box}>
        <Text style={styles.title}>¿Cómo estuvo tu pedido?</Text>
        <View style={{ height: space.sm }} />
        <Button label="Calificar mi pedido" onPress={() => setOpen(true)} />
      </View>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Cerrar" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          <View style={styles.grabber} />
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {hasDriver ? (
              <View style={styles.driverRow}>
                <DriverAvatar photoPath={order.driver!.photoPath} size={64} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.sub}>{driverTitle(order.driver!.gender)}</Text>
                  <Text style={styles.title}>{order.driver!.name}</Text>
                </View>
              </View>
            ) : (
              <Text style={styles.title}>¿Cómo estuvo tu pedido?</Text>
            )}
            {hasDriver ? (
              <>
                <View style={{ height: space.md }} />
                <Stars value={driverRating} onChange={setDriverRating} label="¿Cómo fue su servicio? (opcional)" />
                {driverRating > 0 ? (
                  <View style={styles.tags}>
                    {DRIVER_TAGS.map((t) => (
                      <Pressable
                        key={t.id}
                        onPress={() => toggleTag(t.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: tags.includes(t.id) }}
                        style={[styles.tag, tags.includes(t.id) && styles.tagOn]}
                      >
                        <Text style={[styles.tagText, tags.includes(t.id) && { color: colors.white }]}>{t.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
            <View style={{ height: space.lg }} />
            <Stars value={orderRating} onChange={setOrderRating} label="Tu pedido en general" />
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
            <View style={{ height: space.sm }} />
            <Button label="Ahora no" variant="ghost" onPress={() => setOpen(false)} disabled={busy} />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(43,33,24,.45)' },
  sheet: { maxHeight: '88%', backgroundColor: colors.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: space.lg, paddingTop: space.sm },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.greige, marginBottom: space.md },
  driverRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  tag: { paddingHorizontal: 14, minHeight: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.greige, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  tagOn: { backgroundColor: colors.brown, borderColor: colors.brown },
  tagText: { fontSize: font.small + 1, fontWeight: '700', color: colors.brown },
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
