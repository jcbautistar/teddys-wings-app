import { StyleSheet, Text, View } from 'react-native';

import { formatMemberCode, memberUrl } from '@/core/member';
import { formatPoints } from '@/core/rewards';
import { colors, font, radius, space } from '@/ui/theme';
import { QrCode } from '@/ui/QrCode';

/** Tarjeta digital del cliente: el equipo la escanea con la cámara del celular para sumar los puntos de su compra. */
export function MemberCard({ name, code, balance, size = 220 }: { name: string; code?: string; balance?: number; size?: number }) {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return (
    <View style={styles.card}>
      <Text style={styles.brand}>TEDDY'S WINGS</Text>
      <Text style={styles.sub}>Tarjeta de puntos</Text>
      <View style={styles.qrBox}>
        {code ? (
          <QrCode value={memberUrl(code)} size={size} />
        ) : (
          <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={styles.wait}>Cargando tu tarjeta…</Text>
          </View>
        )}
      </View>
      {code ? <Text style={styles.code}>{formatMemberCode(code)}</Text> : null}
      <Text style={styles.name}>{first}</Text>
      {balance !== undefined ? <Text style={styles.balance}>{formatPoints(balance)} puntos</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.brown,
    borderRadius: radius.lg,
    padding: space.xl,
    alignItems: 'center',
  },
  brand: { color: colors.cream, fontSize: font.h3, fontWeight: '900', letterSpacing: 2 },
  sub: { color: colors.honey, fontSize: font.small, fontWeight: '700', marginBottom: space.lg },
  qrBox: { backgroundColor: colors.white, borderRadius: radius.md, padding: space.sm },
  code: { color: colors.white, fontSize: font.h2, fontWeight: '900', letterSpacing: 3, marginTop: space.lg },
  name: { color: colors.cream, fontSize: font.body, fontWeight: '700', marginTop: space.xs },
  balance: { color: colors.honey, fontSize: font.body, fontWeight: '800', marginTop: space.xs },
  wait: { color: colors.textSoft, fontSize: font.small },
});
