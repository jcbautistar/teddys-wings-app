import { Linking, StyleSheet, Text, View } from 'react-native';

import { formatCoords, mapsDirectionsUrl, wazeUrl } from '@/core/maps';
import type { Order } from '@/core/orders';
import { Button } from '@/ui/components';
import { IconLabel } from '@/ui/Icon';
import { colors, font, radius, space } from '@/ui/theme';

/**
 * Para el repartidor: abre la ruta directo a la puerta del cliente en Google Maps o Waze (sin escribir nada).
 * Si el cliente marcó su puerta en el mapa se dice; si no (pedidos anteriores), se avisa que es aproximada.
 */
export function NavigateButtons({ delivery }: { delivery: NonNullable<Order['delivery']> }) {
  const go = (url: string) => void Linking.openURL(url);
  return (
    <View style={styles.box} testID="navigate-box">
      <IconLabel icon="pin" textStyle={styles.title}>Ubicación de entrega</IconLabel>
      <Text style={styles.line}>
        {delivery.pinned
          ? 'El cliente marcó su puerta en el mapa.'
          : 'Ubicación aproximada (GPS o dirección escrita): confirma con el cliente al llegar.'}
      </Text>
      <Text style={styles.coords} selectable>
        {formatCoords(delivery.point)}
      </Text>
      <View style={{ height: space.sm }} />
      <Button label="🗺️ Cómo llegar · Google Maps" variant="honey" onPress={() => go(mapsDirectionsUrl(delivery.point))} />
      <View style={{ height: space.sm }} />
      <Button label="Abrir en Waze" variant="ghost" onPress={() => go(wazeUrl(delivery.point))} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#EEF3F8', borderColor: '#C7D6E6', borderWidth: 1, borderRadius: radius.md, padding: space.md, marginTop: space.md },
  title: { fontSize: font.body, fontWeight: '800', color: colors.text },
  line: { fontSize: font.small + 1, color: colors.textSoft, marginTop: space.xs, lineHeight: 20 },
  coords: { fontSize: font.small, color: colors.textSoft, marginTop: 2 },
});
