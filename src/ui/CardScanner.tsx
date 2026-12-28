import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';

import { parseMemberCode } from '@/core/member';
import { Button } from '@/ui/components';
import { colors, font, radius, space, StyleSheet } from '@/ui/theme';

/** Botón que abre la cámara dentro de la app y lee el QR de la tarjeta de puntos del cliente. */
export function CardScanner({ onCode }: { onCode: (code: string) => void }) {
  const [permission, request] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const found = useRef(false); // la cámara lee el mismo código muchas veces por segundo

  const start = async () => {
    setMsg(null);
    const p = permission?.granted ? permission : await request();
    if (!p.granted) {
      setMsg('Para escanear, permite que la app use la cámara. Mientras, puedes escribir el código.');
      return;
    }
    found.current = false;
    setOpen(true);
  };

  if (!open) {
    return (
      <View style={{ marginBottom: space.lg }}>
        <Button label="Escanear tarjeta del cliente" onPress={() => void start()} />
        {msg ? <Text style={styles.msg}>{msg}</Text> : null}
        {msg && Platform.OS !== 'web' && permission && !permission.canAskAgain ? (
          <View style={{ marginTop: space.sm }}>
            <Button label="Abrir ajustes del teléfono" variant="ghost" onPress={() => void Linking.openSettings()} />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ marginBottom: space.lg }}>
      <View style={styles.frame}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onMountError={() => {
            setOpen(false);
            setMsg('No pudimos abrir la cámara. Escribe el código de la tarjeta.');
          }}
          onBarcodeScanned={({ data }) => {
            if (found.current) return;
            const code = parseMemberCode(data);
            if (!code) {
              setMsg('Ese QR no es de una tarjeta Teddy’s Wings.');
              return;
            }
            found.current = true;
            setOpen(false);
            setMsg(null);
            onCode(code);
          }}
        />
        <View pointerEvents="none" style={styles.target} />
      </View>
      <Text style={styles.hint}>{msg ?? 'Apunta al QR que el cliente muestra en «Mi tarjeta».'}</Text>
      <Button label="Cerrar cámara" variant="ghost" onPress={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  target: { width: '62%', aspectRatio: 1, borderRadius: radius.lg, borderWidth: 4, borderColor: colors.honey },
  hint: { textAlign: 'center', fontSize: font.body - 1, color: colors.textSoft, marginVertical: space.md },
  msg: { fontSize: font.small + 1, fontWeight: '600', color: colors.danger, marginTop: space.sm, lineHeight: 20 },
});
