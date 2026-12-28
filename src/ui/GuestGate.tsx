import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/ui/components';
import { Icon, type IconName } from '@/ui/Icon';
import { colors, font, ink, space, StyleSheet } from '@/ui/theme';

/** Pantalla para quien está viendo la app sin cuenta: el menú es libre, pero esto necesita cuenta. */
export function GuestGate({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.box, { paddingTop: insets.top + space.xxl }]}>
      <View style={styles.iconWrap}>
        <Icon name={icon} size={52} color={ink.brown} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
      <View style={{ height: space.lg }} />
      <Button label="Crear mi cuenta" onPress={() => router.push('/register')} />
      <View style={{ height: space.sm }} />
      <Button label="Ya tengo cuenta, iniciar sesión" variant="ghost" onPress={() => router.push('/login')} />
      <View style={{ height: space.sm }} />
      <Button label="Aviso de privacidad" variant="ghost" onPress={() => router.push('/privacidad')} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, paddingHorizontal: space.lg, alignItems: 'stretch' },
  iconWrap: { alignSelf: 'center', width: 96, height: 96, borderRadius: 48, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: font.h2, fontWeight: '800', color: colors.brown, textAlign: 'center', marginTop: space.md },
  text: { fontSize: font.body, color: colors.textSoft, textAlign: 'center', marginTop: space.sm, lineHeight: 24 },
});
