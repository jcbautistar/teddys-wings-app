import { useState } from 'react';
import { Text, View } from 'react-native';

import { PIECE_KINDS, type PieceKind } from '@/core/piece-stock';
import { useAvailability } from '@/state/availability';
import { Button, Chip, TextField } from '@/ui/components';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

/** Inventario por piezas (Modo equipo → Agotados): se escribe cuántas hay y la app las va restando con cada pedido. */
export function PieceStockBox() {
  return (
    <View>
      <Text style={styles.title}>¿Cuántas piezas tienes?</Text>
      <Text style={styles.help}>
        Escribe las que hay y se restan solas con cada pedido de la app. Lo que vendas en mostrador réstalo con los botones. Cuando ya no alcance ni para una orden, se marca
        agotado solo.
      </Text>
      {PIECE_KINDS.map((k) => (
        <KindRow key={k.id} kind={k.id} label={k.label} />
      ))}
    </View>
  );
}

function KindRow({ kind, label }: { kind: PieceKind; label: string }) {
  const { stock, setStock, adjustStock } = useAvailability();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = stock[kind];

  const run = async (action: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const ok = await action();
    setBusy(false);
    if (ok) setText('');
    else setError('No se pudo guardar. Revisa tu internet o que tu cuenta sea de cocina, encargado o dueño.');
  };

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={styles.name}>{label}</Text>
        <Text style={[styles.count, now !== undefined && now < 6 && { color: ink.danger }]}>{now === undefined ? 'Sin contar' : `${now} piezas`}</Text>
      </View>
      <TextField label="Cantidad que hay ahora" value={text} onChangeText={(v) => setText(v.replace(/\D/g, '').slice(0, 5))} keyboardType="number-pad" placeholder="Ej.: 200" />
      <Button label={busy ? 'Guardando…' : 'Guardar cantidad'} variant="honey" disabled={busy || text === ''} onPress={() => void run(() => setStock(kind, Number(text)))} />
      {now !== undefined ? (
        <View style={styles.chips}>
          {[-6, -12, -24, -32, 6, 12].map((d) => (
            <Chip key={d} label={d > 0 ? `+${d}` : `−${-d}`} onPress={() => void run(() => adjustStock(kind, d))} />
          ))}
          <Chip label="Dejar de contar" onPress={() => void run(() => setStock(kind, null))} />
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.h3, fontWeight: '800', color: colors.brown },
  help: { fontSize: font.small + 1, color: colors.textSoft, lineHeight: 20, marginTop: space.xs, marginBottom: space.md },
  box: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.cream, padding: space.lg, marginBottom: space.md },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: space.md },
  name: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  count: { fontSize: font.h3, fontWeight: '900', color: colors.success },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md },
  error: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginTop: space.sm },
});
