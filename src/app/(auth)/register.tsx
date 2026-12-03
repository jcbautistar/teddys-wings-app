import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  OTP_LENGTH,
  RATE_LIMIT_MESSAGE,
  RESEND_SECONDS,
  MIN_PASSWORD,
  cleanEmail,
  cleanOtp,
  isOtpComplete,
  validateRegistration,
  type RegistrationErrors,
} from '@/core/auth';
import { useSession } from '@/state/session';
import { Button, Logo, Notice, PasswordField, TextField } from '@/ui/components';
import { useCountdown } from '@/ui/use-countdown';
import { colors, font, space } from '@/ui/theme';

/**
 * Crear cuenta en 2 pasos: (1) nombre, celular, correo y contraseña; (2) código de 6 dígitos que llega al correo,
 * para comprobar que el correo es de verdad suyo. También se llega aquí desde "Entrar" si su correo quedó sin confirmar.
 */
export default function RegisterScreen() {
  const { signUp, confirmEmail, resendConfirmation } = useSession();
  const { confirm } = useLocalSearchParams<{ confirm?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<'form' | 'code'>(confirm ? 'code' : 'form');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(confirm ?? '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, startWait] = useCountdown();
  const sending = useRef(false);

  // Llegó desde "Entrar" con el correo sin confirmar: mandamos un código nuevo de una vez.
  useEffect(() => {
    if (!confirm) return;
    let alive = true;
    startWait(RESEND_SECONDS);
    void resendConfirmation(confirm).then((problem) => {
      if (alive && problem && problem !== RATE_LIMIT_MESSAGE) setError(problem);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm]);

  const submitForm = async () => {
    if (sending.current) return;
    const found = validateRegistration({ name, phone, email, password });
    setErrors(found);
    setError(null);
    if (Object.keys(found).length > 0) return;
    sending.current = true;
    setBusy(true);
    const result = await signUp({ name, phone, email, password });
    sending.current = false;
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.needsCode) {
      setCode('');
      startWait(RESEND_SECONDS);
      setStep('code');
    }
    // Si no pide código (confirmación apagada en el servidor), la pantalla cambia sola al menú.
  };

  const submitCode = async (value: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const problem = await confirmEmail(email, value);
    sending.current = false;
    setBusy(false);
    if (problem) setError(problem);
    // Si salió bien, la pantalla cambia sola (el menú reemplaza a esta pantalla).
  };

  const onCodeChange = (text: string) => {
    const clean = cleanOtp(text);
    setCode(clean);
    setError(null);
    // El teclado de iPhone sugiere el código del correo: al completarse, confirma solo.
    if (isOtpComplete(clean)) void submitCode(clean);
  };

  const resend = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const problem = await resendConfirmation(email);
    sending.current = false;
    setBusy(false);
    if (problem) setError(problem);
    else startWait(RESEND_SECONDS);
  };

  const goLogin = () => (router.canGoBack() ? router.back() : router.replace('/login'));

  const clear = (field: keyof RegistrationErrors) => setErrors((e) => ({ ...e, [field]: undefined }));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginBottom: space.xl }}>
          <Logo size={96} />
          {step === 'form' ? (
            <>
              <Text style={styles.title}>Crea tu cuenta</Text>
              <Text style={styles.subtitle}>Te toma un minuto. Después te mandamos un código a tu correo para confirmar que es tuyo.</Text>
            </>
          ) : (
            <>
              <Text style={styles.title}>Confirma tu correo</Text>
              <Text style={styles.subtitle}>
                Te mandamos un código de {OTP_LENGTH} dígitos a {cleanEmail(email)}. Escríbelo aquí para comprobar que el correo es tuyo.
              </Text>
            </>
          )}
        </View>

        {step === 'form' ? (
          <>
            <TextField
              label="Tu nombre"
              value={name}
              onChangeText={(v) => {
                setName(v);
                clear('name');
              }}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              error={errors.name}
            />
            <TextField
              label="Celular"
              value={phone}
              onChangeText={(v) => {
                setPhone(v);
                clear('phone');
              }}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              placeholder="10 dígitos"
              error={errors.phone}
              hint="Solo lo usamos para tus pedidos."
            />
            <TextField
              label="Correo"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                clear('email');
                setError(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="username"
              keyboardType="email-address"
              placeholder="tucorreo@ejemplo.com"
              error={errors.email}
            />
            <PasswordField
              label="Crea tu contraseña"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                clear('password');
              }}
              autoComplete="new-password"
              textContentType="newPassword"
              hint={`Mínimo ${MIN_PASSWORD} caracteres.`}
              error={errors.password}
              onSubmitEditing={submitForm}
              returnKeyType="go"
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? 'Creando cuenta…' : 'Crear cuenta'} onPress={submitForm} disabled={busy} />
            <Text style={styles.legal}>
              Al crear tu cuenta aceptas que usemos tus datos como dice nuestro{' '}
              <Text style={styles.legalLink} onPress={() => router.push('/privacidad')} accessibilityRole="link">
                aviso de privacidad
              </Text>
              .
            </Text>
            <View style={{ height: space.md }} />
            <Button label="Ya tengo cuenta · Entrar" variant="ghost" onPress={goLogin} />
          </>
        ) : (
          <>
            <TextField
              label="Código de confirmación"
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
            <Button
              label={busy ? 'Confirmando…' : 'Confirmar y entrar'}
              onPress={() => submitCode(code)}
              disabled={busy || !isOtpComplete(code)}
            />
            <View style={{ height: space.md }} />
            <Button
              label={wait > 0 ? `Pedir otro código en ${wait} s` : 'Pedir otro código'}
              variant="ghost"
              onPress={resend}
              disabled={busy || wait > 0}
            />
            <View style={{ height: space.sm }} />
            <Button
              label="Me equivoqué de correo"
              variant="ghost"
              onPress={() => {
                setStep('form');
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
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginTop: space.lg },
  subtitle: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs, textAlign: 'center' },
  error: { color: colors.danger, fontSize: font.body - 1, marginBottom: space.lg, fontWeight: '600' },
  codeInput: { fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: '800' },
  legal: { fontSize: font.small + 1, color: colors.textSoft, textAlign: 'center', marginTop: space.md, lineHeight: 20 },
  legalLink: { color: colors.brown, fontWeight: '800', textDecorationLine: 'underline' },
});
