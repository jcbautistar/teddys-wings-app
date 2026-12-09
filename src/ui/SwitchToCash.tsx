import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatMXN } from '@/core/money';
import type { Order } from '@/core/orders';
import { cashAllowed, canSwitchToCash, cashInstruction, parseCashAmount, validateCashChangeFor } from '@/core/payment';
import { useOrders } from '@/state/orders';
import { CashFields } from '@/ui/CashFields';
import { Button, Notice } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

/**
 * "¿Problemas con tu tarjeta? Pagar en efectivo". Pasa el MISMO pedido a efectivo (no hay que armarlo de nuevo). El servidor
 * primero cancela el cobro pendiente en Mercado Pago; si no puede confirmarlo, no cambia nada para que no se cobre dos veces.
 */
export function SwitchToCash({ order, onDone }: { order: Order; onDone?: () => void }) {
  const { switchToCash, server } = useOrders();
  const [open, setOpen] = useState(false);
  const [cashWith, setCashWith] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!server || !canSwitchToCash(order) || !cashAllowed(order.total)) return null;

  if (!open) {
    return <Button label="¿Problemas con tu tarjeta? Pagar en efectivo" variant="ghost" onPress={() => setOpen(true)} />;
  }

  const confirm = async () => {
    if (busy) return;
    const problem = validateCashChangeFor(order.total, cashWith);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setMsg(null);
    const res = await switchToCash(order.id, parseCashAmount(cashWith) ?? undefined);
    setBusy(false);
    if (res.ok) {
      onDone?.();
      return;
    }
    setMsg(res.message);
  };

  return (
    <View testID="switch-to-cash">
      <Text style={styles.title}>Pagar {formatMXN(order.total)} en efectivo</Text>
      <Text style={styles.text}>
        Cancelamos el pago con tarjeta (no se te cobra) y tu pedido sigue el mismo camino, pero pagas en efectivo.
      </Text>
      <View style={{ height: space.md }} />
      <CashFields
        total={order.total}
        value={cashWith}
        onChange={(v) => {
          setCashWith(v);
          setError(null);
        }}
        error={error}
      />
      <Notice>{cashInstruction(order.mode)}</Notice>
      {msg ? (
        <Text style={styles.error} accessibilityRole="alert">
          {msg}
        </Text>
      ) : null}
      <View style={{ height: space.md }} />
      <Button label={busy ? 'Cambiando…' : 'Confirmar: pagar en efectivo'} onPress={() => void confirm()} disabled={busy} />
      <View style={{ height: space.sm }} />
      <Button label="Mejor no" variant="ghost" onPress={() => setOpen(false)} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  text: { fontSize: font.body - 1, color: colors.textSoft, marginTop: space.xs, lineHeight: 22 },
  error: { color: colors.danger, fontSize: font.body - 1, fontWeight: '700', marginTop: space.md, lineHeight: 22 },
});
