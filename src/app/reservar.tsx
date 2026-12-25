import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRANCHES, getBranch } from '@/core/config';
import { PARTY_MAX, STATUS_TEXT, dayOptions, timeOptions, validateTable, whenLabel } from '@/core/reservation';
import { isClosedAt } from '@/core/closure';
import { useClosure } from '@/state/closure';
import { useBranch } from '@/state/branch';
import { useSession } from '@/state/session';
import { cancelTable, requestTable, useTableRequests } from '@/state/tables';
import { Button, Card, Chip, Notice, TextField } from '@/ui/components';
import { Icon } from '@/ui/Icon';
import { colors, font, radius, space } from '@/ui/theme';

/** "Quiero comer en el establecimiento": día, hora y personas. La sucursal confirma. */
export default function ReservarScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useSession();
  const { branch: current } = useBranch();
  const open = BRANCHES.filter((b) => !b.comingSoon);
  const [branchId, setBranchId] = useState(open.some((b) => b.id === current.id) ? current.id : open[0]?.id);
  const branch = getBranch(branchId);
  const now = Date.now();
  const { closure } = useClosure(branch.id);
  // Los días que el dueño cerró no se ofrecen.
  const allDays = useMemo(() => dayOptions(now, branch.schedule), [branch.schedule]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = allDays.filter((d) => timeOptions(d, now, branch.schedule).some((t) => !isClosedAt(closure, t.at)));
  const [dayKey, setDayKey] = useState<string | null>(null);
  const day = days.find((d) => d.key === dayKey) ?? days[0];
  const times = day ? timeOptions(day, now, branch.schedule) : [];
  const [at, setAt] = useState<number | null>(null);
  const [party, setParty] = useState(2);
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { list, reload } = useTableRequests(!!user, 'mine');

  const send = async () => {
    const form = { name, phone, party, at, note };
    const problem = validateTable(form);
    if (problem) return setMsg({ ok: false, text: problem });
    setBusy(true);
    const err = await requestTable(branch.id, form);
    setBusy(false);
    if (err) return setMsg({ ok: false, text: err });
    setMsg({ ok: true, text: 'Listo, mandamos tu solicitud. Te avisamos aquí en cuanto la sucursal responda.' });
    setAt(null);
    setNote('');
    void reload();
  };

  const mine = (list ?? []).filter((r) => r.status === 'pending' || r.status === 'confirmed' || Date.parse(r.wantedAt) > now - 86400000);

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>Pide tu lugar para comer en la sucursal. La sucursal te confirma por aquí; no tiene costo.</Text>

      {open.length > 1 ? (
        <View style={styles.row}>
          {open.map((b) => (
            <Chip key={b.id} label={b.name} selected={b.id === branch.id} onPress={() => { setBranchId(b.id); setAt(null); }} />
          ))}
        </View>
      ) : null}

      <Text style={styles.label}>¿Qué día?</Text>
      {days.length === 0 ? <Notice>Por ahora no hay horarios disponibles. Escríbenos por WhatsApp.</Notice> : null}
      <View style={styles.row}>
        {days.map((d) => (
          <Chip key={d.key} label={d.label} selected={d.key === day?.key} onPress={() => { setDayKey(d.key); setAt(null); }} />
        ))}
      </View>

      <Text style={styles.label}>¿A qué hora?</Text>
      <View style={styles.row}>
        {times.map((t) => (
          <Chip key={t.at} label={t.label} selected={at === t.at} onPress={() => setAt(t.at)} />
        ))}
      </View>

      <Text style={styles.label}>¿Cuántas personas?</Text>
      <View style={styles.stepper}>
        <Pressable onPress={() => setParty((p) => Math.max(1, p - 1))} accessibilityRole="button" accessibilityLabel="Menos personas" style={styles.stepBtn}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.party}>{party}</Text>
        <Pressable onPress={() => setParty((p) => Math.min(PARTY_MAX, p + 1))} accessibilityRole="button" accessibilityLabel="Más personas" style={styles.stepBtn}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
      </View>

      <View style={{ height: space.md }} />
      <TextField label="Tu nombre" value={name} onChangeText={setName} />
      <TextField label="Tu celular (10 dígitos)" value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" />
      <TextField label="Algo que debamos saber (opcional)" value={note} onChangeText={setNote} maxLength={200} hint="Por ejemplo: silla para bebé." />

      {msg ? (
        <View style={{ marginBottom: space.md }}>
          {msg.ok ? <Notice>{msg.text}</Notice> : <Text style={styles.error}>{msg.text}</Text>}
        </View>
      ) : null}
      <Button label={busy ? 'Enviando…' : 'Pedir mi lugar'} onPress={() => void send()} disabled={busy || days.length === 0} />

      {mine.length > 0 ? (
        <View style={{ marginTop: space.xl }}>
          <Text style={styles.section}>Mis solicitudes</Text>
          {mine.map((r) => (
            <Card key={r.id}>
              <View style={styles.reqHead}>
                <Icon name={r.status === 'confirmed' ? 'check' : 'clock'} size={20} color={r.status === 'confirmed' ? colors.success : colors.brown} />
                <Text style={styles.reqTitle}>{STATUS_TEXT[r.status]}</Text>
              </View>
              <Text style={styles.reqLine}>
                {getBranch(r.branchId).name} · {whenLabel(r.wantedAt, now, getBranch(r.branchId).schedule.utcOffsetHours)} · {r.partySize} {r.partySize === 1 ? 'persona' : 'personas'}
              </Text>
              {r.status === 'pending' || r.status === 'confirmed' ? (
                <View style={{ marginTop: space.sm }}>
                  <Button label="Cancelar solicitud" variant="ghost" onPress={() => void cancelTable(r.id).then(reload)} />
                </View>
              ) : null}
            </Card>
          ))}
        </View>
      ) : null}
      <View style={{ height: space.lg }} />
      <Button label="Volver" variant="ghost" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: font.body, color: colors.textSoft, marginBottom: space.md, lineHeight: 24 },
  label: { fontSize: font.body, fontWeight: '800', color: colors.brown, marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  stepBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 28, fontWeight: '800', color: colors.brown },
  party: { fontSize: font.h1, fontWeight: '900', color: colors.brown, minWidth: 40, textAlign: 'center' },
  error: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700' },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginBottom: space.sm },
  reqHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  reqTitle: { fontSize: font.body, fontWeight: '800', color: colors.brown },
  reqLine: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 4 },
});
