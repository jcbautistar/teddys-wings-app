import { Image } from 'expo-image';
import { View } from 'react-native';

import { SUPABASE } from '@/core/config';
import { driverPhotoUrl } from '@/core/drivers';
import { Icon } from '@/ui/Icon';
import { colors, ink, StyleSheet } from '@/ui/theme';

/** Foto del repartidor; mientras el dueño no sube una, un icono genérico. */
export function DriverAvatar({ photoPath, size = 48 }: { photoPath?: string; size?: number }) {
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: size / 2 }]}>
      {photoPath ? (
        <Image source={{ uri: driverPhotoUrl(SUPABASE.url, photoPath) }} style={{ width: size, height: size }} contentFit="cover" />
      ) : (
        <Icon name="bike" size={Math.round(size * 0.5)} color={ink.brown} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: colors.greige },
});
