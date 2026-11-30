import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatDistance } from '@/core/branches';
import { AUTO_BRANCH_KM, BRANCHES, BUSINESS, phoneDisplay } from '@/core/config';
import { useBranch } from '@/state/branch';
import { Button, Notice } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

/** Elegir sucursal a mano (o volver a buscar la más cercana con la ubicación). */
export default function BranchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { branch, source, detecting, notice, distances, choose, detect } = useBranch();

  const sorted = [...BRANCHES].sort((a, b) => (distances[a.id] ?? Infinity) - (distances[b.id] ?? Infinity));

  const useLocation = async () => {
    const result = await detect({ prompt: true, force: true });
    if (result === 'near') router.back();
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}>
      <Text style={styles.intro}>
        Elegimos sola la sucursal más cercana si estás a menos de {AUTO_BRANCH_KM} km. Si no, elígela tú.
      </Text>
      <Button label={detecting ? 'Buscando…' : '📍 Usar mi ubicación'} variant="honey" onPress={useLocation} disabled={detecting} />
      {notice ? (
        <View style={{ marginTop: space.md }}>
          <Notice>{notice}</Notice>
        </View>
      ) : null}

      <View style={{ height: space.lg }} />
      {sorted.map((b) => {
        const selected = b.id === branch.id && source !== 'default';
        const soon = !!b.comingSoon;
        const km = distances[b.id];
        return (
          <Pressable
            key={b.id}
            disabled={soon}
            onPress={() => {
              choose(b.id);
              router.back();
            }}
            accessibilityRole="button"
            accessibilityState={{ disabled: soon, selected }}
            accessibilityLabel={`${b.name}${soon ? ', próximamente' : ''}`}
            style={[styles.card, selected && styles.cardOn, soon && { opacity: 0.6 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>
                {BUSINESS.name} {b.name}
              </Text>
              {!soon ? <Text style={styles.line}>{b.address}</Text> : null}
              {!soon && b.hours ? <Text style={styles.line}>{b.hours}</Text> : null}
              {!soon && b.phone ? <Text style={styles.line}>Tel. {phoneDisplay(b.phone)}</Text> : null}
              {km !== undefined ? <Text style={styles.distance}>A {formatDistance(km)} de ti</Text> : null}
            </View>
            {soon ? <Text style={[styles.pill, styles.pillSoon]}>Próximamente</Text> : null}
            {selected ? <Text style={[styles.pill, styles.pillOn]}>✓ Tu sucursal</Text> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: font.body - 1, color: colors.textSoft, lineHeight: 22, marginBottom: space.lg },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.cream,
    padding: space.lg,
    marginBottom: space.md,
  },
  cardOn: { borderColor: colors.brown },
  name: { fontSize: font.h3, fontWeight: '800', color: colors.text },
  line: { fontSize: font.small + 1, color: colors.textSoft, marginTop: 2, lineHeight: 20 },
  distance: { fontSize: font.small + 1, color: colors.brownMid, fontWeight: '700', marginTop: space.xs },
  pill: { fontSize: font.small, fontWeight: '800', paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden', marginLeft: space.md },
  pillOn: { backgroundColor: '#EEF6EE', color: colors.success },
  pillSoon: { backgroundColor: colors.cream, color: colors.brownMid },
});
