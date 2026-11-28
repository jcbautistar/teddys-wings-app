import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MIN_PASSWORD, OTP_LENGTH, RESEND_SECONDS, cleanEmail, cleanOtp, isOtpComplete, validatePassword } from '@/core/auth';
import { useSession } from '@/state/session';
import { Button, Logo, Notice, PasswordField, TextField } from '@/ui/components';
import { useCountdown } from '@/ui/use-countdown';
import { colors, font, space } from '@/ui/theme';

/** Recuperar contraseña: (1) correo; (2) código de 6 dígitos + contraseña nueva. Al terminar, entra a la app. */
export default function ForgotPasswordScreen() {
  const { requestPasswordReset, resetPassword } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, startWait] = useCountdown();
  const sending = useRef(false);

  const sendCode = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const problem = await requestPasswordReset(email);
    sending.current = false;
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    setCode('');
    startWait(RESEND_SECONDS);
    setStep('reset');
  };

  const submit = async () => {
    if (sending.current) return;
    setError(null);
    const weak = validatePassword(password);
    setPasswordError(weak ?? undefined);
    if (weak) return;
    sending.current = true;
    setBusy(true);
    const problem = await resetPassword(email, code, password);
    sending.current = false;
    setBusy(false);
    if (problem) setError(problem);
    // Si salió bien, entra a la app y esta pantalla desaparece.
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginBottom: space.xl }}>
          <Logo size={96} />
          {step === 'email' ? (
            <>
              <Text style={styles.title}>Recupera tu contraseña</Text>
              <Text style={styles.subtitle}>Escribe tu correo y te mandamos un código para crear una contraseña nueva.</Text>
            </>
          ) : (
            <>
              <Text style={styles.title}>Revisa tu correo</Text>
              <Text style={styles.subtitle}>
                Si ese correo tiene cuenta, te mandamos un código de {OTP_LENGTH} dígitos a {cleanEmail(email)}.
              </Text>
            </>
          )}
        </View>

        {step === 'email' ? (
          <>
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
              onSubmitEditing={sendCode}
              returnKeyType="send"
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? 'Enviando…' : 'Enviar código'} onPress={sendCode} disabled={busy} />
            <View style={{ height: space.md }} />
            <Button label="Volver a Entrar" variant="ghost" onPress={goBack} />
          </>
        ) : (
          <>
            <TextField
              label="Código del correo"
              value={code}
              onChangeText={(t) => {
                setCode(cleanOtp(t));
                setError(null);
              }}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={OTP_LENGTH + 2}
              placeholder={'0'.repeat(OTP_LENGTH)}
              autoFocus
              style={styles.codeInput}
            />
            <PasswordField
              label="Contraseña nueva"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                setPasswordError(undefined);
                setError(null);
              }}
              autoComplete="new-password"
              textContentType="newPassword"
              hint={`Mínimo ${MIN_PASSWORD} caracteres.`}
              error={passwordError}
              onSubmitEditing={submit}
              returnKeyType="go"
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button
              label={busy ? 'Guardando…' : 'Cambiar contraseña y entrar'}
              onPress={submit}
              disabled={busy || !isOtpComplete(code) || password.length === 0}
            />
            <View style={{ height: space.md }} />
            <Button
              label={wait > 0 ? `Pedir otro código en ${wait} s` : 'Pedir otro código'}
              variant="ghost"
              onPress={sendCode}
              disabled={busy || wait > 0}
            />
            <View style={{ height: space.sm }} />
            <Button
              label="Cambiar correo"
              variant="ghost"
              onPress={() => {
                setStep('email');
                setError(null);
              }}
            />
            <View style={{ height: space.lg }} />
            <Notice>¿No lo ves? Revisa la carpeta de spam o promociones. El código dura unos minutos.</Notice>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.xl, flexGrow: 1 },
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginTop: space.lg, textAlign: 'center' },
  subtitle: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs, textAlign: 'center' },
  error: { color: colors.danger, fontSize: font.body - 1, marginBottom: space.lg, fontWeight: '600' },
  codeInput: { fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: '800' },
});
