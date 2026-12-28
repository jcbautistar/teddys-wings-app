import { StyleSheet, Text, View } from 'react-native';

import { usePushHealth } from '@/state/push';
import { Button } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

/** Solo aparece si este equipo tiene apagadas las notificaciones: sin ellas no se entera de un pedido con la pantalla bloqueada. */
export function PushHealth() {
  const { state, fix } = usePushHealth();
  if (state !== 'off') return null;
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Las notificaciones están apagadas</Text>
      <Text style={styles.text}>Sin ellas, este equipo no avisa de pedidos nuevos cuando está bloqueado o en otra app.</Text>
      <Button label="Activar notificaciones" variant="danger" onPress={fix} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#FBEDEC', borderColor: colors.danger, borderWidth: 1.5, borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg },
  title: { fontSize: font.h3, fontWeight: '900', color: colors.danger },
  text: { fontSize: font.small + 1, color: colors.text, lineHeight: 21, marginTop: space.xs, marginBottom: space.md },
});
