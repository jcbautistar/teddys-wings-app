import { Linking, Pressable, Text, View } from 'react-native';

import { Icon } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet, TOUCH } from '@/ui/theme';

/** Llamada normal o WhatsApp (nunca SMS). `who` completa la frase para lectores de pantalla: "al cliente", "a Daniela". */
export function ContactButtons({ phone, who, message }: { phone: string; who: string; message: string }) {
  return (
    <View style={styles.row}>
      <Pressable onPress={() => void Linking.openURL(`tel:+52${phone}`)} accessibilityRole="button" accessibilityLabel={`Llamar ${who}`} style={[styles.btn, styles.call]}>
        <Icon name="phone" size={20} color={ink.white} />
        <Text style={styles.text}>Llamar</Text>
      </Pressable>
      <Pressable
        onPress={() => void Linking.openURL(`https://wa.me/52${phone}?text=${encodeURIComponent(message)}`)}
        accessibilityRole="button"
        accessibilityLabel={`Mandar WhatsApp ${who}`}
        style={[styles.btn, styles.whats]}
      >
        <Icon name="message" size={20} color={ink.white} />
        <Text style={styles.text}>WhatsApp</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, marginTop: space.md },
  btn: { flex: 1, minHeight: TOUCH, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  call: { backgroundColor: colors.brown },
  whats: { backgroundColor: colors.success },
  text: { color: colors.white, fontSize: font.body, fontWeight: '800' },
});
