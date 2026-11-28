import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { validateProfile } from '@/core/auth';
import { useSession } from '@/state/session';
import { Button, Logo, TextField } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

/** Se muestra una sola vez, justo después de entrar por primera vez. */
export default function CompleteProfileScreen() {
  const { user, saveProfile, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [errors, setErrors] = useState<ReturnType<typeof validateProfile>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const found = validateProfile(name, phone);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const problem = await saveProfile(name, phone);
    setBusy(false);
    // Si salió bien, la pantalla cambia sola al menú.
    if (problem) setFormError(problem);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginBottom: space.lg }}>
          <Logo size={88} />
          <Text style={styles.title}>¡Casi listo!</Text>
          <Text style={styles.subtitle}>
            Dinos cómo te llamamos y tu celular para avisarte cuando tu pedido esté en camino.
          </Text>
          {user?.email ? <Text style={styles.email}>{user.email}</Text> : null}
        </View>

        <TextField
          label="Tu nombre"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setErrors((e) => ({ ...e, name: undefined }));
          }}
          autoCapitalize="words"
          autoComplete="name"
          error={errors.name}
        />
        <TextField
          label="Celular"
          value={phone}
          onChangeText={(v) => {
            setPhone(v);
            setErrors((e) => ({ ...e, phone: undefined }));
          }}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholder="10 dígitos"
          error={errors.phone}
          hint="Solo lo usamos para tus pedidos."
        />

        {formError ? <Text style={styles.error}>{formError}</Text> : null}

        <Button label={busy ? 'Guardando…' : 'Guardar y entrar'} onPress={submit} disabled={busy} />
        <View style={{ height: space.lg }} />
        <Button label="No soy yo, salir" variant="ghost" onPress={() => void signOut()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.xl, flexGrow: 1 },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown, marginTop: space.md },
  subtitle: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs, textAlign: 'center' },
  email: { fontSize: font.small, color: colors.brownMid, marginTop: space.sm, fontWeight: '700' },
  error: { color: colors.danger, fontSize: font.body - 1, marginBottom: space.lg, fontWeight: '600' },
});
