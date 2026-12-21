import { useRouter } from 'expo-router';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ROLE_LABEL } from '@/core/auth';
import { BUSINESS, TEST_MODE, getBranch, phoneDisplay } from '@/core/config';
import { useBranch } from '@/state/branch';
import { useCart } from '@/state/cart';
import { useSession } from '@/state/session';
import { Button, Card, Notice } from '@/ui/components';
import { DeleteAccount } from '@/ui/DeleteAccount';
import { GuestGate } from '@/ui/GuestGate';
import { colors, font, space } from '@/ui/theme';

function AccountScreenInner() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, staff, isDemo, signOut } = useSession();
  const { clear } = useCart();
  const { branch } = useBranch();

  const whatsapp = () => Linking.openURL(`https://wa.me/52${branch.phone}`);
  const call = () => Linking.openURL(`tel:+52${branch.phone}`);

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.lg, paddingBottom: space.xxl }}>
      <Text style={styles.title}>Mi cuenta</Text>

      <Card>
        <Text style={styles.name}>{user?.name}</Text>
        {user?.phone ? <Text style={styles.line}>Celular: {phoneDisplay(user.phone)}</Text> : null}
        {user?.email ? <Text style={styles.line}>Correo: {user.email}</Text> : null}
        {staff ? (
          <Text style={styles.role}>
            Cuenta de equipo: {ROLE_LABEL[staff.role]}
            {staff.branchId ? ` · ${getBranch(staff.branchId).name}` : ''}
          </Text>
        ) : null}
      </Card>

      <Text style={styles.section}>Sucursal</Text>
      <Card>
        <Text style={styles.name}>
          {BUSINESS.name} {branch.name}
        </Text>
        <Text style={styles.line}>{branch.address}</Text>
        <Text style={styles.line}>Tel. {phoneDisplay(branch.phone)}</Text>
        {branch.hours ? <Text style={styles.line}>Horario: {branch.hours}</Text> : null}
      </Card>
      <View style={{ height: space.md }} />
      <Button label="Cambiar sucursal" variant="ghost" onPress={() => router.push('/branch')} />
      <View style={{ height: space.md }} />
      <Button label="Quiero comer en la sucursal" variant="honey" onPress={() => router.push('/reservar')} />

      <View style={{ height: space.lg }} />
      <Button label="Escríbenos por WhatsApp" variant="honey" onPress={whatsapp} />
      <View style={{ height: space.md }} />
      <Button label="Llamar a la sucursal" variant="ghost" onPress={call} />

      {staff || (TEST_MODE && isDemo) ? (
        <View style={{ marginTop: space.xl }}>
          <Button label={staff ? '🧑‍🍳 Modo equipo' : '🧑‍🍳 Modo equipo (solo pruebas)'} variant="ghost" onPress={() => router.push('/staff')} />
        </View>
      ) : null}

      <View style={{ height: space.md }} />
      <Button label="Aviso de privacidad" variant="ghost" onPress={() => router.push('/aviso-privacidad')} />

      <View style={{ height: space.xl }} />
      <Button
        label="Cerrar sesión"
        variant="ghost"
        onPress={() => {
          clear();
          signOut();
        }}
      />

      {user && !isDemo ? (
        <View style={{ marginTop: space.md }}>
          {staff ? (
            <Text style={styles.line}>Las cuentas del equipo las elimina el dueño.</Text>
          ) : (
            <DeleteAccount />
          )}
        </View>
      ) : null}

      <View style={{ height: space.xl }} />
      <Notice>
        {isDemo
          ? 'Versión de prueba 1.0. Entraste sin cuenta: tus pedidos y puntos de prueba se guardan solo en este teléfono.'
          : TEST_MODE
            ? 'Versión de prueba 1.0. Tu cuenta, tus pedidos y tus puntos ya viven en el servidor. El pago con tarjeta todavía es simulado.'
            : 'Teddy\'s Wings'}
      </Notice>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginBottom: space.lg },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginTop: space.xl, marginBottom: space.md },
  name: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  line: { fontSize: font.body, color: colors.textSoft, marginTop: space.xs },
  role: { fontSize: font.body, color: colors.brown, fontWeight: '800', marginTop: space.sm },
});

export default function AccountScreen() {
  const { user } = useSession();
  if (!user) return <GuestGate icon="account" title="Mi cuenta" text="Crea tu cuenta o inicia sesión para guardar tus datos y hacer pedidos." />;
  return <AccountScreenInner />;
}
