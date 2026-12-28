import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { getBranch } from '@/core/config';
import { momentLabel } from '@/core/history';
import { formatMXN } from '@/core/money';
import { formatPoints } from '@/core/rewards';
import { parseTableSales, saleFlags, type TableSale } from '@/core/table-sales';
import { supabase } from '@/state/supabase';
import { useWorkBranch } from '@/state/work-branch';
import { Button, Card, Chip, Notice } from '@/ui/components';
import { colors, font, space, StyleSheet } from '@/ui/theme';

type Loaded = { key: string; sales: TableSale[] | null; now: number };

/** Dueño → Puntos en mesa: quién sumó puntos, a quién y con qué ticket; avisa lo que se repite y permite anularlo. */
export function TableSalesSection() {
  const { branchId } = useWorkBranch();
  const offset = getBranch(branchId).schedule.utcOffsetHours;
  const [data, setData] = useState<Loaded | null>(null);
  const [round, setRound] = useState(0);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const key = `${branchId}|${round}`;

  useEffect(() => {
    let alive = true;
    void supabase.rpc('owner_table_sales', { p_branch: branchId }).then(
      ({ data: rows, error }) => alive && setData({ key, sales: error ? null : parseTableSales(rows), now: Date.now() }),
      () => alive && setData({ key, sales: null, now: Date.now() }),
    );
    return () => {
      alive = false;
    };
  }, [key, branchId]);

  const voidSale = async (id: string) => {
    if (busy) return;
    setBusy(true);
    const { data: r, error } = await supabase.rpc('owner_void_table_sale', { p_sale: id });
    setBusy(false);
    setAsking(null);
    setMsg(!error && (r === 'ok' || r === 'already') ? 'Anulado. Se ajustaron los puntos del cliente.' : 'No pudimos anularlo. Inténtalo de nuevo.');
    setRound(round + 1);
  };

  const sales = data?.sales ?? null;
  const flags = sales && data ? saleFlags(sales, data.now) : new Map<string, string[]>();
  const shown = (sales ?? []).filter((s) => !onlyFlagged || flags.has(s.id));

  return (
    <View>
      <Notice>Compara el número de ticket y el total con tus recibos de Loyverse. Si no cuadran, anula el registro y se quitan los puntos.</Notice>
      {msg ? <Text style={styles.msg}>{msg}</Text> : null}
      {!data ? <Text style={styles.sub}>Cargando…</Text> : null}
      {data && !sales ? (
        <View>
          <Text style={styles.sub}>No pudimos cargar los registros. Revisa tu internet.</Text>
          <Button label="Intentar de nuevo" variant="ghost" onPress={() => setRound(round + 1)} />
        </View>
      ) : null}
      {sales ? (
        <View style={styles.filters}>
          <Chip label={`Todos (${sales.length})`} selected={!onlyFlagged} onPress={() => setOnlyFlagged(false)} />
          <Chip label={`Por revisar (${flags.size})`} selected={onlyFlagged} onPress={() => setOnlyFlagged(true)} />
        </View>
      ) : null}
      {sales && shown.length === 0 ? (
        <Text style={styles.sub}>{onlyFlagged ? 'Nada fuera de lo normal en los últimos 30 días.' : 'No se han sumado puntos en mesa en los últimos 30 días.'}</Text>
      ) : null}
      {shown.map((s) => (
        <View key={s.id} style={{ marginBottom: space.md }}>
          <Card>
            <View style={styles.row}>
              <Text style={styles.name}>{s.customer}</Text>
              <Text style={[styles.points, s.voided && styles.crossed]}>+{formatPoints(s.pointsEarned)} pts</Text>
            </View>
            <Text style={styles.line}>
              Ticket {s.ticket} · {formatMXN(s.toPay)}
            </Text>
            <Text style={styles.sub}>
              {momentLabel(s.at, offset)} · lo registró {s.staff}
            </Text>
            {s.rewardName ? <Text style={styles.sub}>Canjeó: {s.rewardName} (−{formatPoints(s.pointsSpent)} pts)</Text> : null}
            {(flags.get(s.id) ?? []).map((f) => (
              <Text key={f} style={styles.flag}>
                ⚠️ {f}
              </Text>
            ))}
            {s.voided ? (
              <Text style={styles.flag}>Anulado</Text>
            ) : asking === s.id ? (
              <View style={{ marginTop: space.md, gap: space.sm }}>
                <Button label={busy ? 'Anulando…' : 'Sí, quitar estos puntos'} variant="danger" disabled={busy} onPress={() => void voidSale(s.id)} />
                <Button label="No" variant="ghost" disabled={busy} onPress={() => setAsking(null)} />
              </View>
            ) : (
              <Text accessibilityRole="button" onPress={() => setAsking(s.id)} style={styles.void}>
                Anular
              </Text>
            )}
          </Card>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  name: { flex: 1, fontSize: font.h3, fontWeight: '800', color: colors.brown },
  points: { fontSize: font.h3, fontWeight: '900', color: colors.success },
  crossed: { textDecorationLine: 'line-through', color: colors.textSoft },
  line: { fontSize: font.body, fontWeight: '700', color: colors.text, marginTop: space.xs },
  sub: { fontSize: font.small + 1, color: colors.textSoft, lineHeight: 21, marginTop: space.xs },
  flag: { fontSize: font.small + 1, fontWeight: '800', color: colors.danger, marginTop: space.sm },
  void: { fontSize: font.body - 1, fontWeight: '800', color: colors.danger, textDecorationLine: 'underline', paddingTop: space.md, alignSelf: 'flex-start' },
  msg: { fontSize: font.body - 1, fontWeight: '700', color: colors.brown, marginTop: space.md },
});
