import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DELETE_WORD, isDeleteConfirmed } from '@/core/account';
import { useSession } from '@/state/session';
import { Button, TextField } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

/**
 * "Eliminar mi cuenta" (lo exige la App Store). Pide escribir ELIMINAR antes de borrar; el servidor revisa que no haya un
 * pedido en curso. Cuando sale bien, la sesión se cierra sola y la app vuelve a la pantalla de entrada.
 */
export function DeleteAccount() {
  const { deleteAccount } = useSession();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setWord('');
    setMsg(null);
  };

  const submit = async () => {
    if (busy || !isDeleteConfirmed(word)) return;
    setBusy(true);
    setMsg(null);
    const problem = await deleteAccount();
    // Si salió bien, esta pantalla desaparece sola (ya no hay sesión).
    if (problem) {
      setMsg(problem);
      setBusy(false);
    }
  };

  if (!open) {
    return <Button label="Eliminar mi cuenta" variant="ghost" onPress={() => setOpen(true)} />;
  }

  return (
    <View style={styles.box} testID="delete-account">
      <Text style={styles.title}>Eliminar mi cuenta</Text>
      <Text style={styles.text}>
        Se borran para siempre tu cuenta, tu perfil y tus puntos. No se puede deshacer. Tus pedidos pasados se conservan solo como registro de ventas, sin tu nombre,
        celular ni domicilio.
      </Text>
      <View style={{ height: space.md }} />
      <TextField
        label={`Para confirmar, escribe ${DELETE_WORD}`}
        value={word}
        onChangeText={(v) => {
          setWord(v);
          setMsg(null);
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder={DELETE_WORD}
        error={msg ?? undefined}
      />
      <Button label={busy ? 'Eliminando…' : 'Eliminar mi cuenta para siempre'} variant="danger" onPress={() => void submit()} disabled={busy || !isDeleteConfirmed(word)} />
      <View style={{ height: space.sm }} />
      <Button label="Mejor no" variant="ghost" onPress={close} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#FBEDEC', borderColor: '#E7B9B5', borderWidth: 1.5, borderRadius: radius.md, padding: space.md },
  title: { fontSize: font.body, fontWeight: '800', color: colors.danger },
  text: { fontSize: font.small + 1, color: colors.textSoft, marginTop: space.xs, lineHeight: 20 },
});
