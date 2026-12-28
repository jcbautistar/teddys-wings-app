import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { getBranch } from '@/core/config';
import { momentLabel } from '@/core/history';
import { MAX_ITEMS, URGENCIES, shoppingText, splitShopping, validateDraft, type ShoppingDraft, type ShoppingItem } from '@/core/shopping';
import { useSession } from '@/state/session';
import { sendShopping, setShoppingDone, useShopping } from '@/state/shopping';
import { useWorkBranch } from '@/state/work-branch';
import { Button, Card, Chip, TextField } from '@/ui/components';
import { Icon } from '@/ui/Icon';
import { colors, font, radius, space } from '@/ui/theme';

const EMPTY: ShoppingDraft = { name: '', qty: '', urgency: 'urgent' };

/** Modo equipo → Compras. La cocina arma y manda lo que falta; la lista completa solo la ven el dueño y el encargado. */
export function ShoppingTab() {
  const { staff } = useSession();
  const { branchId } = useWorkBranch();
  const canSee = staff?.role === 'owner' || staff?.role === 'manager';
  return (
    <View>
      {canSee ? <ShoppingList key={branchId} branchId={branchId} /> : null}
      <SendForm key={`f-${branchId}`} branchId={branchId} canSee={canSee} />
    </View>
  );
}

function SendForm({ branchId, canSee }: { branchId: string; canSee: boolean }) {
  const [draft, setDraft] = useState<ShoppingDraft>(EMPTY);
  const [list, setList] = useState<ShoppingDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const add = () => {
    const e = validateDraft(draft);
    setError(e);
    if (e) return;
    setSent(false);
    setList((l) => [...l, draft].slice(0, MAX_ITEMS));
    setDraft({ ...EMPTY, urgency: draft.urgency });
  };
  const send = async () => {
    if (busy) return;
    // Lo que quedó escrito sin tocar "Agregar" también se manda.
    const pending = draft.name.trim() ? draft : null;
    const e = pending ? validateDraft(pending) : null;
    setError(e);
    if (e) return;
    setBusy(true);
    const ok = await sendShopping(branchId, (pending ? [...list, pending] : list).slice(0, MAX_ITEMS));
    setBusy(false);
    if (!ok) return setError('No se pudo mandar. Revisa tu internet e inténtalo de nuevo.');
    setList([]);
    setDraft(EMPTY);
    setSent(true);
  };
  const count = list.length + (draft.name.trim() ? 1 : 0);

  return (
    <View>
      <Text style={styles.title}>¿Qué falta en {getBranch(branchId).name}?</Text>
      <Text style={styles.help}>
        {canSee ? 'Agrega artículos a la lista.' : 'Agrega los artículos y mándalos. Le llega un aviso al encargado y al dueño.'}
      </Text>
      <Card>
        <TextField label="Artículo" value={draft.name} onChangeText={(name) => { setDraft({ ...draft, name }); setError(null); }} placeholder="Ej.: aceite, servilletas, pan" maxLength={80} />
        <TextField label="Cantidad (opcional)" value={draft.qty} onChangeText={(qty) => setDraft({ ...draft, qty })} placeholder="Ej.: 2 bidones" maxLength={40} />
        <Text style={styles.label}>¿Para cuándo?</Text>
        <View style={styles.row}>
          {URGENCIES.map((u) => (
            <Chip key={u.id} label={u.label} selected={draft.urgency === u.id} onPress={() => setDraft({ ...draft, urgency: u.id })} />
          ))}
        </View>
        <View style={{ height: space.sm }} />
        <Button label="Agregar a la lista" variant="ghost" onPress={add} disabled={busy || list.length >= MAX_ITEMS} />
      </Card>

      {list.map((i, n) => (
        <View key={`${i.name}-${n}`} style={styles.item}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{i.name.trim()}{i.qty.trim() ? ` · ${i.qty.trim()}` : ''}</Text>
            <Text style={[styles.sub, i.urgency === 'urgent' && styles.urgent]}>{i.urgency === 'urgent' ? 'Urgente' : 'Próximos 3 días'}</Text>
          </View>
          <Pressable onPress={() => setList((l) => l.filter((_, x) => x !== n))} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Quitar ${i.name}`}>
            <Text style={styles.remove}>Quitar</Text>
          </Pressable>
        </View>
      ))}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {sent ? <Text style={styles.ok}>Lista enviada. Ya le avisamos al encargado y al dueño.</Text> : null}
      <View style={{ height: space.md }} />
      <Button label={busy ? 'Mandando…' : count > 0 ? `Mandar lista (${count})` : 'Mandar lista'} variant="honey" onPress={() => void send()} disabled={busy || count === 0} />
    </View>
  );
}

function ShoppingList({ branchId }: { branchId: string }) {
  const { items, failed, reload } = useShopping(branchId, true);
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState(false);
  const branch = getBranch(branchId);
  const mark = async (i: ShoppingItem, done: boolean) => {
    setError(!(await setShoppingDone(i.id, done)));
    await reload();
  };
  if (!items) return <Text style={styles.help}>{failed ? 'No pudimos cargar la lista. Revisa tu internet.' : 'Cargando la lista…'}</Text>;
  const { urgent, days3, done } = splitShopping(items);
  const open = urgent.length + days3.length;
  const row = (i: ShoppingItem) => (
    <View key={i.id} style={[styles.item, i.urgency === 'urgent' && !i.doneAt && styles.itemUrgent]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, i.doneAt && styles.nameDone]}>{i.name}{i.qty ? ` · ${i.qty}` : ''}</Text>
        <Text style={styles.sub}>{i.by ? `${i.by} · ` : ''}{momentLabel(i.createdAt, branch.schedule.utcOffsetHours)}</Text>
      </View>
      <Pressable onPress={() => void mark(i, !i.doneAt)} accessibilityRole="button" accessibilityLabel={i.doneAt ? `Regresar ${i.name} a la lista` : `Marcar ${i.name} como comprado`} style={[styles.check, i.doneAt && styles.checkUndo]}>
        {i.doneAt ? null : <Icon name="check" size={18} color={colors.white} />}
        <Text style={[styles.checkText, i.doneAt && { color: colors.brown }]}>{i.doneAt ? 'Regresar' : 'Comprado'}</Text>
      </Pressable>
    </View>
  );
  return (
    <View style={{ marginBottom: space.xl }}>
      <Text style={styles.title}>Lista de compras</Text>
      <Text style={styles.help}>{open === 0 ? 'No falta nada por ahora.' : `${open} por comprar en ${branch.name}. Solo la ven el dueño y el encargado.`}</Text>
      {urgent.length ? <Text style={[styles.section, styles.urgent]}>Urgente</Text> : null}
      {urgent.map(row)}
      {days3.length ? <Text style={styles.section}>Próximos 3 días</Text> : null}
      {days3.map(row)}
      {error ? <Text style={styles.error}>No se pudo guardar. Inténtalo de nuevo.</Text> : null}
      {open > 0 ? (
        <View style={{ marginTop: space.md }}>
          <Button label="Compartir lista" variant="ghost" onPress={() => void Share.share({ message: shoppingText(branch.name, items) }).catch(() => undefined)} />
        </View>
      ) : null}
      {done.length ? (
        <Pressable onPress={() => setShowDone((v) => !v)} accessibilityRole="button" style={{ paddingVertical: space.md }}>
          <Text style={styles.remove}>{showDone ? 'Ocultar lo comprado' : `Ver lo comprado esta semana (${done.length})`}</Text>
        </Pressable>
      ) : null}
      {showDone ? done.map(row) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.h2, fontWeight: '900', color: colors.brown },
  help: { fontSize: font.small + 1, color: colors.textSoft, lineHeight: 21, marginTop: space.xs, marginBottom: space.md },
  label: { fontSize: font.small + 1, fontWeight: '700', color: colors.brown, marginBottom: space.sm },
  section: { fontSize: font.h3, fontWeight: '900', color: colors.brown, marginTop: space.md, marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.cream, padding: space.md, marginTop: space.sm },
  itemUrgent: { borderColor: colors.danger, borderWidth: 1.5 },
  name: { fontSize: font.body, fontWeight: '800', color: colors.text },
  nameDone: { textDecorationLine: 'line-through', color: colors.textSoft },
  sub: { fontSize: font.small, color: colors.textSoft, marginTop: 2 },
  urgent: { color: colors.danger, fontWeight: '800' },
  remove: { fontSize: font.small + 1, fontWeight: '800', color: colors.brown, textDecorationLine: 'underline' },
  check: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.success },
  checkUndo: { backgroundColor: colors.cream },
  checkText: { color: colors.white, fontSize: font.small + 1, fontWeight: '800' },
  error: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginTop: space.md },
  ok: { color: colors.success, fontSize: font.body, fontWeight: '800', marginTop: space.md },
});
