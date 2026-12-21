import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { getBranch } from '@/core/config';
import { STATUS_TEXT, whenLabel, type TableRequest } from '@/core/reservation';
import { answerTable, useTableRequests } from '@/state/tables';
import { useWorkBranch } from '@/state/work-branch';
import { Button, Card } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

function Row({ r, now, onDone }: { r: TableRequest; now: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const offset = getBranch(r.branchId).schedule.utcOffsetHours;
  const answer = async (s: 'confirmed' | 'declined') => {
    setBusy(true);
    const ok = await answerTable(r.id, s);
    setBusy(false);
    setErr(!ok);
    if (ok) onDone();
  };
  return (
    <Card>
      <Text style={styles.when}>{whenLabel(r.wantedAt, now, offset)} · {r.partySize} {r.partySize === 1 ? 'persona' : 'personas'}</Text>
      <Text style={styles.line}>{r.name}</Text>
      <Pressable onPress={() => void Linking.openURL(`tel:+52${r.phone}`)} accessibilityRole="link" hitSlop={8}>
        <Text style={styles.phone}>Llamar al {r.phone} · toca para llamar</Text>
      </Pressable>
      {r.note ? <Text style={styles.line}>Nota: {r.note}</Text> : null}
      {r.status === 'pending' ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          <Button label="Confirmar" onPress={() => void answer('confirmed')} disabled={busy} />
          <Button label="No hay lugar a esa hora" variant="ghost" onPress={() => void answer('declined')} disabled={busy} />
        </View>
      ) : (
        <Text style={styles.status}>{STATUS_TEXT[r.status]}</Text>
      )}
      {err ? <Text style={styles.error}>No se pudo guardar. Inténtalo de nuevo.</Text> : null}
    </Card>
  );
}

/** Modo equipo → Reservas: quién quiere comer en la sucursal, para confirmar o avisar que no hay lugar. */
export function TablesBoard() {
  const { branchId } = useWorkBranch();
  const { list, reload } = useTableRequests(true, 'branch', branchId);
  const now = Date.now();
  const upcoming = (list ?? []).filter((r) => r.status !== 'cancelled' && Date.parse(r.wantedAt) > now - 2 * 3600_000);
  const pending = upcoming.filter((r) => r.status === 'pending');
  const rest = upcoming.filter((r) => r.status !== 'pending');
  return (
    <View>
      <Text style={styles.help}>Solicitudes para comer en {getBranch(branchId).name}. Confirma o avisa que no hay lugar; el cliente lo ve en su app.</Text>
      {list === null ? <Text style={styles.help}>Cargando…</Text> : null}
      {list && upcoming.length === 0 ? <Text style={styles.help}>No hay solicitudes por ahora.</Text> : null}
      {pending.length > 0 ? <Text style={styles.section}>Por responder ({pending.length})</Text> : null}
      {pending.map((r) => <Row key={r.id} r={r} now={now} onDone={reload} />)}
      {rest.length > 0 ? <Text style={styles.section}>Respondidas</Text> : null}
      {rest.map((r) => <Row key={r.id} r={r} now={now} onDone={reload} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  help: { fontSize: font.small, color: colors.textSoft, marginBottom: space.md, lineHeight: 20 },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginVertical: space.sm },
  when: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  line: { fontSize: font.body, color: colors.text, marginTop: 2 },
  phone: { fontSize: font.body, color: colors.brown, fontWeight: '700', textDecorationLine: 'underline', marginTop: 4 },
  status: { fontSize: font.body, fontWeight: '800', color: colors.brown, marginTop: space.sm },
  error: { color: colors.danger, fontSize: font.small, marginTop: space.sm, fontWeight: '700' },
});
