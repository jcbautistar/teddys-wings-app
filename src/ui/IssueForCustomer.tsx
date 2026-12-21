import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { RESOLVE_RESULT_TEXT, issueOutcomeText, type IssueChoice } from '@/core/issues';
import type { Order } from '@/core/orders';
import { useOrderIssue } from '@/state/issues';
import { supabase } from '@/state/supabase';
import { Button } from '@/ui/components';
import { IconLabel } from '@/ui/Icon';
import { colors, font, radius, space } from '@/ui/theme';

/** Aviso al cliente: se agotó algo de su pedido y él decide qué hacer. */
export function IssueForCustomer({ order, enabled }: { order: Order; enabled: boolean }) {
  const issue = useOrderIssue(order.id, enabled);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!issue) return null;

  if (issue.status !== 'open') {
    const text = issueOutcomeText(issue);
    return text ? (
      <View style={styles.done}>
        <Text style={styles.doneText}>{text}</Text>
      </View>
    ) : null;
  }

  const choose = async (choice: IssueChoice) => {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.rpc('resolve_issue', { p_issue: issue.id, p_choice: choice });
    setBusy(false);
    if (error) return setMsg('No pudimos guardar tu elección. Inténtalo de nuevo.');
    if (String(data) !== 'ok') setMsg(RESOLVE_RESULT_TEXT[String(data)] ?? RESOLVE_RESULT_TEXT.invalid);
  };

  const paid = order.paymentState === 'paid';
  return (
    <View style={styles.box} accessibilityRole="alert">
      <IconLabel icon="alert" textStyle={styles.title}>Se nos agotó algo de tu pedido</IconLabel>
      <Text style={styles.text}>{issue.missing.join(', ')}</Text>
      <Text style={styles.small}>
        Tu pedido sigue esperando. ¿Qué prefieres?{paid ? ' Si eliges seguir o cancelar, te devolvemos lo que corresponda a tu tarjeta.' : ''}
      </Text>
      <View style={{ height: space.md }} />
      <Button label="Seguir sin ese producto" onPress={() => void choose('continue')} disabled={busy} />
      <View style={{ height: space.sm }} />
      <Button label="Quiero cambiarlo (que me contacten)" variant="ghost" onPress={() => void choose('swap')} disabled={busy} />
      <View style={{ height: space.sm }} />
      <Button label="Cancelar todo el pedido" variant="ghost" onPress={() => void choose('cancel')} disabled={busy} />
      {msg ? <Text style={styles.error}>{msg}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#FFF1CC', borderRadius: radius.lg, padding: space.lg, marginTop: space.lg, borderWidth: 1, borderColor: colors.honey },
  title: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  text: { fontSize: font.body, fontWeight: '700', color: colors.text, marginTop: space.xs },
  small: { fontSize: font.small + 1, color: colors.textSoft, marginTop: space.xs },
  error: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginTop: space.sm },
  done: { backgroundColor: colors.white, borderRadius: radius.lg, padding: space.md, marginTop: space.lg, borderWidth: 1, borderColor: colors.cream },
  doneText: { fontSize: font.body, color: colors.text, fontWeight: '700' },
});
