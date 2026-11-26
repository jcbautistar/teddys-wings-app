import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/state/session';
import { Button, Logo, Notice, TextField } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

export default function LoginScreen() {
  const { signIn } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => setError(signIn(identifier, password));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: 'center', marginBottom: space.xl }}>
          <Logo size={120} />
          <Text style={styles.title}>¡Qué bueno verte!</Text>
          <Text style={styles.subtitle}>Entra para pedir tus alitas y juntar puntos.</Text>
        </View>

        <TextField
          label="Correo o celular"
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="tucorreo@ejemplo.com o 5512345678"
        />
        <TextField
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Mínimo 6 caracteres"
          onSubmitEditing={submit}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Entrar" onPress={submit} />

        <View style={{ height: space.lg }} />
        <Button label="Crear cuenta" variant="ghost" onPress={() => router.push('/register')} />

        <View style={{ height: space.xl }} />
        <Notice>
          Versión de prueba: tu cuenta se guarda solo en este teléfono. El acceso con Google y el código por SMS llegan
          cuando conectemos el servidor.
        </Notice>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.xl, flexGrow: 1 },
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginTop: space.lg },
  subtitle: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs, textAlign: 'center' },
  error: { color: colors.danger, fontSize: font.body - 1, marginBottom: space.lg, fontWeight: '600' },
});
