import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OTP_LENGTH, RESEND_SECONDS, cleanEmail, cleanOtp, isOtpComplete } from '@/core/auth';
import { TEST_MODE } from '@/core/config';
import { useSession } from '@/state/session';
import { Button, Logo, Notice, TextField } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

export default function LoginScreen() {
  const { requestCode, verifyCode, startDemo } = useSession();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const sending = useRef(false);

  // Cuenta regresiva para poder pedir otro código.
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const sendCode = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const problem = await requestCode(email);
    sending.current = false;
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    setCode('');
    setWait(RESEND_SECONDS);
    setStep('code');
  };

  const confirm = async (value: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const problem = await verifyCode(email, value);
    sending.current = false;
    setBusy(false);
    if (problem) setError(problem);
    // Si entró, la pantalla cambia sola (el menú reemplaza al inicio de sesión).
  };

  const onCodeChange = (text: string) => {
    const clean = cleanOtp(text);
    setCode(clean);
    setError(null);
    // El teclado de iPhone sugiere el código del correo: al completarse, entra solo.
    if (isOtpComplete(clean)) void confirm(clean);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginBottom: space.xl }}>
          <Logo size={120} />
          {step === 'email' ? (
            <>
              <Text style={styles.title}>¡Qué bueno verte!</Text>
              <Text style={styles.subtitle}>Escribe tu correo y te mandamos un código. Sin contraseñas.</Text>
            </>
          ) : (
            <>
              <Text style={styles.title}>Revisa tu correo</Text>
              <Text style={styles.subtitle}>
                Te mandamos un código de {OTP_LENGTH} dígitos a {cleanEmail(email)}.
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
              textContentType="emailAddress"
              keyboardType="email-address"
              placeholder="tucorreo@ejemplo.com"
              onSubmitEditing={sendCode}
              returnKeyType="send"
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? 'Enviando…' : 'Enviar código'} onPress={sendCode} disabled={busy} />
          </>
        ) : (
          <>
            <TextField
              label="Código"
              value={code}
              onChangeText={onCodeChange}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={OTP_LENGTH + 2}
              placeholder={'0'.repeat(OTP_LENGTH)}
              autoFocus
              style={styles.codeInput}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? 'Entrando…' : 'Entrar'} onPress={() => confirm(code)} disabled={busy || !isOtpComplete(code)} />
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
  codeInput: { fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: '800' },
});
