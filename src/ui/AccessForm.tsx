import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { ACCESS_METHODS, type AccessInfo } from '@/core/access';

import { Button, TextField } from './components';
import { colors, font, radius, space } from './theme';

type Props = {
  value: AccessInfo;
  onChange: (next: AccessInfo) => void;
  error?: string;
  /** false = no se puede adjuntar la captura del pase (con cuenta real todavía no se sube al servidor). */
  allowPass?: boolean;
};

/**
 * Datos para entrar a un fraccionamiento o privada con caseta.
 * Se usa en "Finalizar pedido" y también desde el pedido ya pagado
 * (muchos pases QR se generan cuando el repartidor ya va en camino).
 */
export function AccessForm({ value, onChange, error, allowPass = true }: Props) {
  const [pickError, setPickError] = useState<string | null>(null);

  const pickPass = async () => {
    setPickError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (!result.canceled && result.assets[0]) onChange({ ...value, passUri: result.assets[0].uri });
    } catch {
      setPickError('No pudimos abrir tus fotos. Revisa el permiso de fotos en los ajustes de tu teléfono.');
    }
  };

  return (
    <View>
      <TextField
        label="Nombre del fraccionamiento o privada"
        value={value.community}
        onChangeText={(community) => onChange({ ...value, community })}
        autoCapitalize="words"
        error={error}
      />

      <Text style={styles.label}>¿Cómo entra el repartidor?</Text>
      {ACCESS_METHODS.map((m) => {
        const on = value.method === m.id;
        return (
          <Pressable
            key={m.id}
            onPress={() => onChange({ ...value, method: m.id })}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[styles.method, on && styles.methodOn]}
          >
            <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>{m.title}</Text>
              <Text style={styles.methodSub}>{m.subtitle}</Text>
            </View>
          </Pressable>
        );
      })}

      {value.method === 'qr_pass' && !allowPass ? (
        <View style={styles.pass}>
          <Text style={styles.passHint}>Cuando el repartidor vaya en camino, te escribirá o te llamará para que le mandes tu pase de acceso.</Text>
        </View>
      ) : null}

      {value.method === 'qr_pass' && allowPass ? (
        <View style={styles.pass}>
          {value.passUri ? (
            <View>
              <Image source={{ uri: value.passUri }} style={styles.preview} resizeMode="contain" accessibilityLabel="Captura de tu pase de acceso" />
              <View style={{ height: space.md }} />
              <Button label="Cambiar captura" variant="ghost" onPress={pickPass} />
              <Pressable onPress={() => onChange({ ...value, passUri: undefined })} hitSlop={10} style={{ alignSelf: 'center', padding: space.md }}>
                <Text style={styles.remove}>Quitar captura</Text>
              </Pressable>
            </View>
          ) : (
            <View>
              <Button label="📎 Adjuntar captura del pase" variant="honey" onPress={pickPass} />
              <Text style={styles.passHint}>
                Si tu pase se vence pronto, puedes adjuntarlo después desde “Estado del pedido”, cuando el repartidor ya vaya en camino.
              </Text>
            </View>
          )}
          {pickError ? <Text style={styles.remove}>{pickError}</Text> : null}
        </View>
      ) : null}

      <View style={{ height: space.md }} />
      <TextField
        label="Casa o torre (opcional)"
        value={value.notes ?? ''}
        onChangeText={(notes) => onChange({ ...value, notes })}
        placeholder="Ej.: casa 14, calle Encino"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: font.body - 1, fontWeight: '700', color: colors.text, marginBottom: space.sm },
  method: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.cream,
    padding: space.md,
    minHeight: 64,
    marginBottom: space.sm,
  },
  methodOn: { borderColor: colors.brown, backgroundColor: '#FBF8EF' },
  methodTitle: { fontSize: font.body - 1, fontWeight: '800', color: colors.text },
  methodSub: { fontSize: font.small, color: colors.textSoft, marginTop: 2, lineHeight: 19 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.tan,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.md,
  },
  radioOn: { borderColor: colors.brown },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.brown },
  pass: { marginTop: space.sm },
  passHint: { fontSize: font.small, color: colors.textSoft, marginTop: space.sm, lineHeight: 20 },
  preview: { width: '100%', height: 220, borderRadius: radius.md, backgroundColor: colors.cream },
  remove: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700', marginTop: space.sm },
});
