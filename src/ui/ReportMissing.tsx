import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { REPORT_RESULT_TEXT, reportableItems } from '@/core/issues';
import type { Order } from '@/core/orders';
import { useOrderIssue } from '@/state/issues';
import { supabase } from '@/state/supabase';
import { Button, Chip } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

/** Cocina: marca qué producto de este pedido se agotó y se le avisa al cliente para que elija. */
export function ReportMissing({ order }: { order: Order }) {
  const issue = useOrderIssue(order.id, true);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (order.status !== 'received' && order.status !== 'preparing') return null;

  if (issue && issue.status === 'open') {
    return <Text style={styles.waiting}>⏳ Esperando respuesta del cliente: sin {issue.missing.join(', ')}</Text>;
  }
  if (issue && issue.status === 'swap') {
    return <Text style={styles.waiting}>📞 El cliente quiere cambiar {issue.missing.join(', ')}: llámalo.</Text>;
  }
  if (issue && issue.status === 'continued') {
    return <Text style={styles.waiting}>✅ El cliente aceptó seguir sin {issue.missing.join(', ')}.</Text>;
  }

  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" hitSlop={8} style={{ marginTop: space.md }}>
        <Text style={styles.link}>Se agotó un producto de este pedido</Text>
      </Pressable>
    );
  }

  const toggle = (n: string) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));
  const send = async () => {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc('report_missing', { p_order: order.id, p_items: picked });
    setBusy(false);
    if (error) return setMsg('No se pudo avisar. Inténtalo de nuevo.');
    const r = String(data);
    setMsg(REPORT_RESULT_TEXT[r] ?? REPORT_RESULT_TEXT.invalid);
    if (r === 'ok') setOpen(false);
  };

  return (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.q}>¿Qué se agotó?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: space.xs }}>
        {reportableItems(order.lines).map((n) => (
          <Chip key={n} label={n} selected={picked.includes(n)} onPress={() => toggle(n)} />
        ))}
      </View>
      <View style={{ height: space.sm }} />
      <Button label={busy ? 'Avisando…' : 'Avisar al cliente'} onPress={() => void send()} disabled={busy || picked.length === 0} />
      <Pressable onPress={() => setOpen(false)} hitSlop={8} style={{ marginTop: space.sm }}>
        <Text style={styles.link}>Cerrar</Text>
      </Pressable>
      {msg ? <Text style={styles.msg}>{msg}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: font.small + 1, fontWeight: '800', color: colors.brown, textDecorationLine: 'underline' },
  q: { fontSize: font.body, fontWeight: '800', color: colors.text },
  waiting: { fontSize: font.small + 1, fontWeight: '700', color: colors.text, marginTop: space.md },
  msg: { fontSize: font.small + 1, fontWeight: '700', color: colors.textSoft, marginTop: space.sm },
});
