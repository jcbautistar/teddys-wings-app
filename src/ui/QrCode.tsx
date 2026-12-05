import QRCode from 'qrcode';
import { useMemo } from 'react';
import { View } from 'react-native';

/** Código QR dibujado con cuadritos (sin librerías nativas, funciona igual en iPhone, Android y web). */
export function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const rows = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = qr.modules.size;
    const data = qr.modules.data;
    const out: boolean[][] = [];
    for (let r = 0; r < n; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < n; c++) row.push(!!data[r * n + c]);
      out.push(row);
    }
    return out;
  }, [value]);

  const quiet = 2; // margen blanco en cuadritos
  const total = rows.length + quiet * 2;
  const cell = size / total;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Código QR de tu tarjeta Teddy's Wings"
      style={{ width: size, height: size, backgroundColor: '#FFFFFF', padding: quiet * cell }}
    >
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', height: cell }}>
          {row.map((on, c) => (
            <View key={c} style={{ width: cell, height: cell, backgroundColor: on ? '#2B1B12' : '#FFFFFF' }} />
          ))}
        </View>
      ))}
    </View>
  );
}
