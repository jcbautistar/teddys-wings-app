import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { WEB_URL } from '@/core/config';
import { formatMXN } from '@/core/money';
import type { Order } from '@/core/orders';
import { isCash } from '@/core/payment';
import { ADD_TIP_OPTIONS, canAddTip, parseTipInput, TIP_NOTE } from '@/core/tip';
import { useOrders } from '@/state/orders';
import { Button, Chip, TextField } from '@/ui/components';
import { IconLabel } from '@/ui/Icon';
import { openCheckout } from '@/ui/open-checkout';
import { colors, font, radius, space, StyleSheet } from '@/ui/theme';

/**
 * Propina mientras llega el pedido. En efectivo se suma a lo que cobra el repartidor; con tarjeta es un cobro aparte en
 * Mercado Pago y solo se suma cuando se aprueba. `tipId` llega en la dirección al regresar del pago en la web.
 */
export function AddTip({ order, tipId }: { order: Order; tipId?: string }) {
  const { addTip, checkTip, server } = useOrders();
  const [choice, setChoice] = useState<number | 'other' | null>(null);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [waiting, setWaiting] = useState<string | null>(tipId ?? null);
  const cash = isCash(order);

  // Después de pagar, se pregunta unas cuantas veces hasta que Mercado Pago confirma.
  useEffect(() => {
    if (!waiting) return;
    let alive = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const state = await checkTip(waiting);
      if (!alive) return;
      tries += 1;
      if (state === 'paid') {
        setWaiting(null);
        setMsg({ ok: true, text: '¡Gracias! Tu propina ya se sumó al pedido.' });
      } else if (state === 'failed' || state === 'expired') {
        setWaiting(null);
        setMsg({ ok: false, text: 'La propina no se cobró. Puedes intentarlo otra vez.' });
      } else if (tries >= 8) {
        setWaiting(null);
        setMsg({ ok: false, text: 'Si pagaste la propina, se sumará sola en un momento. Si cerraste el pago, no se te cobró.' });
      } else timer = setTimeout(() => void ask(), 3000);
    };
    void ask();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [waiting, checkTip]);

  if (!server || (!canAddTip(order) && !msg && !waiting)) return null;

  const amount = choice === 'other' ? parseTipInput(other) : choice;
  const submit = async () => {
    if (busy || !amount) return;
    setBusy(true);
    setMsg(null);
    const r = await addTip(order.id, amount, cash, Platform.OS === 'web' ? window.location.origin : WEB_URL || undefined);
    setBusy(false);
    if (!r.ok) {
      setMsg({ ok: false, text: r.message });
      return;
    }
    setChoice(null);
    setOther('');
    if (r.checkoutUrl && r.tipId) {
      await openCheckout(r.checkoutUrl);
      if (Platform.OS !== 'web') setWaiting(r.tipId);
    } else {
      const lostChange = !!order.cashChangeFor && order.cashChangeFor < order.total + amount;
      setMsg({ ok: true, text: `¡Gracias! Ahora pagas ${formatMXN(order.total + amount)} en efectivo.${lostChange ? ' Ten listo el pago justo, porque ya no alcanza con lo que habías dicho.' : ''}` });
    }
  };

  return (
    <View style={styles.box}>
      <IconLabel icon="gift" textStyle={styles.title}>{order.tip ? `Llevas ${formatMXN(order.tip)} de propina` : '¿Le dejas propina a tu repartidor?'}</IconLabel>
      {waiting ? (
        <Text style={styles.text}>Confirmando el pago de tu propina…</Text>
      ) : canAddTip(order) ? (
        <>
          <Text style={styles.text}>{order.tip ? 'Puedes agregar más hasta que te entreguen.' : `Es opcional y puedes agregarla hasta que te entreguen. ${TIP_NOTE.replace('¡Gracias! ', '')}`}</Text>
          <View style={styles.chips}>
            {ADD_TIP_OPTIONS.map((v) => (
              <Chip key={v} label={formatMXN(v)} selected={choice === v} onPress={() => setChoice(choice === v ? null : v)} />
            ))}
            <Chip label="Otro monto" selected={choice === 'other'} onPress={() => setChoice(choice === 'other' ? null : 'other')} />
          </View>
          {choice === 'other' ? (
            <TextField label="¿Cuánto? ($)" value={other} onChangeText={setOther} keyboardType="number-pad" placeholder="Ej.: 40" error={amount === null ? 'El máximo es $500.' : undefined} />
          ) : null}
          {amount ? <Button label={busy ? 'Un momento…' : cash ? `Agregar ${formatMXN(amount)} en efectivo` : `Pagar ${formatMXN(amount)} con tarjeta`} onPress={() => void submit()} disabled={busy} /> : null}
        </>
      ) : null}
      {msg ? <Text style={[styles.msg, msg.ok ? styles.ok : styles.bad]}>{msg.text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#FFF6E0', borderColor: colors.honey, borderWidth: 1.5, borderRadius: radius.lg, padding: space.lg, marginVertical: space.md },
  title: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  text: { fontSize: font.body - 1, color: colors.textSoft, marginTop: space.xs, lineHeight: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md },
  msg: { fontSize: font.body - 1, fontWeight: '700', marginTop: space.sm, lineHeight: 22 },
  ok: { color: colors.success },
  bad: { color: colors.danger },
});
