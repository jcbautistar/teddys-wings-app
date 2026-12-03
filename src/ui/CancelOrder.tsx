import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CANCEL_CODE_LENGTH, CANCEL_REASONS, CANCEL_TEXT, cancelNeedsCode, cleanCancelCode } from '@/core/cancel';
import { isActive, type Order } from '@/core/orders';
import { useOrders } from '@/state/orders';
import { useSession } from '@/state/session';
import { Button, Chip, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

/**
 * Cancelar un pedido desde Modo equipo. El dueño cancela directo (eligiendo el motivo); el resto del equipo tiene que
 * pedirle al dueño un código para ESE pedido (lo genera en Modo equipo → Dueño → Cancelaciones). La regla la hace cumplir
 * la base de datos; aquí solo se pide el código y se explica.
 */
export function CancelOrder({ order }: { order: Order }) {
  const { cancelOrder, server } = useOrders();
  const { staff } = useSession();
  const needsCode = server && cancelNeedsCode(staff?.role);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isActive(order)) return null;

  if (!open) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Cancelar pedido ${order.number}`}
        hitSlop={8}
        style={styles.openLink}
      >
        <Text style={styles.openText}>Cancelar pedido</Text>
      </Pressable>
    );
  }

  const close = () => {
    setOpen(false);
    setReason(null);
    setCode('');
    setMsg(null);
  };

  const submit = async () => {
    if (busy) return;
    if (!reason) {
      setMsg(CANCEL_TEXT.bad_reason);
      return;
    }
    setBusy(true);
    const r = await cancelOrder(order.id, code, reason);
    setBusy(false);
    if (r === 'ok') return; // el pedido sale de la lista solo
    setMsg(CANCEL_TEXT[r]);
  };

  return (
    <View style={styles.box} testID={`cancel-${order.number}`}>
      <Text style={styles.title}>Cancelar el pedido {order.number}</Text>
      <Text style={styles.help}>
        {needsCode
          ? 'Para cancelar necesitas un código del dueño. Pídeselo y dile el número del pedido; sirve solo para este pedido y vence en 15 minutos.'
          : 'El cliente verá su pedido como cancelado. Si ya pagó con tarjeta, recuerda reembolsarlo en Mercado Pago.'}
      </Text>
      <Text style={styles.label}>Motivo</Text>
      <View style={styles.chips}>
        {CANCEL_REASONS.map((r) => (
          <Chip
            key={r}
            label={r}
            selected={reason === r}
            onPress={() => {
              setReason(r);
              setMsg(null);
            }}
          />
        ))}
      </View>
      {needsCode ? (
        <TextField
          label="Código del dueño"
          value={code}
          onChangeText={(v) => {
            setCode(cleanCancelCode(v));
            setMsg(null);
          }}
          keyboardType="number-pad"
          maxLength={CANCEL_CODE_LENGTH}
          placeholder={`${CANCEL_CODE_LENGTH} dígitos`}
          error={msg ?? undefined}
        />
      ) : msg ? (
        <Text style={styles.error}>{msg}</Text>
      ) : null}
      <Button
        label={busy ? 'Cancelando…' : 'Cancelar pedido'}
        variant="danger"
        onPress={submit}
        disabled={busy || !reason || (needsCode && code.length !== CANCEL_CODE_LENGTH)}
      />
      <View style={{ height: space.sm }} />
      <Button label="No cancelar" variant="ghost" onPress={close} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  openLink: { alignSelf: 'flex-start', marginTop: space.md, paddingVertical: space.xs },
  openText: { fontSize: font.small + 1, fontWeight: '700', color: colors.danger, textDecorationLine: 'underline' },
  box: { backgroundColor: '#FBEDEC', borderColor: '#E7B9B5', borderWidth: 1.5, borderRadius: radius.md, padding: space.md, marginTop: space.md },
  title: { fontSize: font.body, fontWeight: '800', color: colors.danger },
  help: { fontSize: font.small + 1, color: colors.textSoft, marginTop: space.xs, lineHeight: 20 },
  label: { fontSize: font.small + 1, fontWeight: '800', color: colors.text, marginTop: space.md, marginBottom: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.md },
  error: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginBottom: space.sm },
});
