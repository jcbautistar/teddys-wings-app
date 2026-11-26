import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { validateRegistration, type FieldErrors } from '@/core/validation';
import { useSession } from '@/state/session';
import { Button, Logo, TextField } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

export default function RegisterScreen() {
  const { signUp } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    const input = { name, email, phone, password };
    const found = validateRegistration(input);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    setFormError(signUp(input));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginBottom: space.lg }}>
          <Logo size={88} />
          <Text style={styles.title}>Crea tu cuenta</Text>
          <Text style={styles.subtitle}>Es rápido y juntas puntos desde tu primer pedido.</Text>
        </View>

        <TextField label="Tu nombre" value={name} onChangeText={setName} autoCapitalize="words" error={errors.name} />
        <TextField
          label="Celular"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="10 dígitos"
          error={errors.phone ?? errors.contact}
          hint="Lo usamos para avisarte cuando tu repartidor llegue."
        />
        <TextField
          label="Correo (opcional si pusiste celular)"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          error={errors.email}
        />
        <TextField
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Mínimo 6 caracteres"
          error={errors.password}
        />

        {formError ? <Text style={styles.error}>{formError}</Text> : null}

        <Button label="Crear cuenta" onPress={submit} />
        <View style={{ height: space.lg }} />
        <Button label="Ya tengo cuenta" variant="ghost" onPress={() => router.back()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.xl, flexGrow: 1 },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown, marginTop: space.md },
  subtitle: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs, textAlign: 'center' },
  error: { color: colors.danger, fontSize: font.body - 1, marginBottom: space.lg, fontWeight: '600' },
});
