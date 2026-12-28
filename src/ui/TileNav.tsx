import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/ui/Icon';
import { colors, font, radius, space } from '@/ui/theme';

export type Tile<T extends string> = { id: T; label: string; icon: IconName; badge?: number };

/** Botones en cuadrícula, con icono y espacio entre ellos (3 por renglón; si son 4, de 2 en 2). */
export function TileNav<T extends string>({ tiles, selected, onSelect }: { tiles: Tile<T>[]; selected?: T; onSelect: (id: T) => void }) {
  return (
    <View style={styles.grid}>
      {tiles.map((t) => {
        const on = t.id === selected;
        return (
          <Pressable
            key={t.id}
            onPress={() => onSelect(t.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.badge ? `${t.label}, ${t.badge} pendientes` : t.label}
            style={({ pressed }) => [styles.tile, tiles.length % 3 === 1 && tiles.length < 6 && styles.half, on && styles.tileOn, pressed && { opacity: 0.8 }]}
          >
            <Icon name={t.icon} size={24} color={on ? colors.honey : colors.brown} />
            <Text style={[styles.label, on && { color: colors.white }]} numberOfLines={2}>
              {t.label}
            </Text>
            {t.badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{t.badge > 99 ? '99+' : t.badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: {
    flexGrow: 1, flexBasis: '28%', maxWidth: 190, minHeight: 84, paddingHorizontal: 4, paddingVertical: space.md, gap: 6,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.cream,
  },
  half: { flexBasis: '40%', maxWidth: 260 },
  tileOn: { backgroundColor: colors.brown, borderColor: colors.brown },
  label: { fontSize: font.small - 1, fontWeight: '800', color: colors.brown, textAlign: 'center' },
  badge: { position: 'absolute', top: 6, right: 6, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.white, fontSize: 12, fontWeight: '900' },
});
