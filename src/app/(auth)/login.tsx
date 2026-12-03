import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TEST_MODE } from '@/core/config';
import { cleanEmail } from '@/core/auth';
import { useSession } from '@/state/session';
import { Button, Logo, PasswordField, TextField } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

export default function LoginScreen() {
  const { signIn, startDemo } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const submit = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const result = await signIn(email, password);
    sending.current = false;
    setBusy(false);
    if (result.unconfirmed) {
      // Creó su cuenta pero nunca escribió el código del correo: lo llevamos a hacerlo.
      router.push({ pathname: '/register', params: { confirm: cleanEmail(email) } });
      return;
    }
    if (result.error) setError(result.error);
    // Si entró, la pantalla cambia sola (el menú reemplaza al inicio de sesión).
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginBottom: space.xl }}>
          <Logo size={120} />
          <Text style={styles.title}>¡Qué bueno verte!</Text>
          <Text style={styles.subtitle}>Entra con tu correo y tu contraseña.</Text>
        </View>

        <TextField
          label="Tu correo"
          value={email}
          onChangeText={(t) => {
            setEmail(t);
            setError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          keyboardType="email-address"
          placeholder="tucorreo@ejemplo.com"
          returnKeyType="next"
        />
        <PasswordField
          label="Contraseña"
          value={password}
          onChangeText={(t) => {
            setPassword(t);
            setError(null);
          }}
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label={busy ? 'Entrando…' : 'Entrar'} onPress={submit} disabled={busy} />
        <View style={{ height: space.md }} />
        <Button label="¿Olvidaste tu contraseña?" variant="ghost" onPress={() => router.push('/forgot-password')} />

        <View style={styles.divider} />
        <Text style={styles.newHere}>¿Primera vez aquí?</Text>
        <Button label="Crear cuenta" variant="honey" onPress={() => router.push('/register')} />
        <View style={{ height: space.md }} />
        <Button label="Aviso de privacidad" variant="ghost" onPress={() => router.push('/privacidad')} />

        {TEST_MODE ? (
          <View style={{ marginTop: space.xl }}>
            <Button label="Probar sin cuenta (solo pruebas)" variant="ghost" onPress={startDemo} />
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.xl, flexGrow: 1 },
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginTop: space.lg },
  subtitle: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs, textAlign: 'center' },
  error: { color: colors.danger, fontSize: font.body - 1, marginBottom: space.lg, fontWeight: '600' },
  divider: { height: 1, backgroundColor: colors.cream, marginVertical: space.xl },
  newHere: { fontSize: font.body, color: colors.textSoft, textAlign: 'center', marginBottom: space.md },
});
