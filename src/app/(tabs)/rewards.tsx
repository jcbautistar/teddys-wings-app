import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canRedeem, formatPoints } from '@/core/rewards';
import { useRewards } from '@/state/rewards';
import { Button, Card, Chip, Notice } from '@/ui/components';
import { rewardImage } from '@/ui/reward-images';
import { useSession } from '@/state/session';
import { GuestGate } from '@/ui/GuestGate';
import { Icon, IconLabel } from '@/ui/Icon';
import { colors, font, ink, radius, space, StyleSheet, surface } from '@/ui/theme';

const REASONS: Record<string, string> = {
  purchase: 'Compra',
  redeem: 'Canje',
  welcome: 'Bienvenida',
  adjust: 'Ajuste',
  visit: 'Compra en sucursal',
};

function RewardsScreenInner() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { balance, ledger, addTestPoints, canAddTestPoints, activeReward, selectReward, clearReward, catalog, catalogLoading, pointsPer10 } = useRewards();
  // Recompensa que está eligiendo su opción (aderezo, refresco…).
  const [choosing, setChoosing] = useState<string | null>(null);

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.xl, paddingBottom: space.xxl }}>
      <Text style={styles.title}>Mis puntos</Text>

      <View style={styles.balanceCard}>
        <Text style={styles.balance}>{formatPoints(balance)}</Text>
        <Text style={styles.balanceLabel}>puntos disponibles</Text>
        <Text style={styles.rule}>Ganas {formatPoints(pointsPer10)} puntos por cada $10 de comida.</Text>
      </View>

      <View style={{ marginBottom: space.lg }}>
        <Button label="Mi tarjeta con QR" variant="honey" onPress={() => router.navigate('/tarjeta')} />
      </View>

      {activeReward ? (
        <View style={styles.active}>
          <IconLabel icon="gift" textStyle={styles.activeTitle}>Tu recompensa está lista</IconLabel>
          <Text style={styles.activeText}>
            {activeReward.reward.name}
            {activeReward.choice ? ` · ${activeReward.choice}` : ''} va gratis en tu siguiente pedido. Los{' '}
            {formatPoints(activeReward.reward.points)} puntos se descuentan cuando se aprueba tu pago.
          </Text>
          <View style={{ height: space.md }} />
          <Button label="Pedir ahora" onPress={() => router.navigate('/menu')} />
          <Pressable onPress={clearReward} hitSlop={10} style={{ alignSelf: 'center', padding: space.md }}>
            <Text style={styles.cancel}>Quitar recompensa</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.section}>Lo que puedes canjear</Text>
      {catalogLoading ? <Text style={styles.empty}>Cargando recompensas…</Text> : null}
      {catalog.map((reward) => {
        const ok = canRedeem(balance, reward);
        const pct = Math.min(1, balance / reward.points);
        const selected = activeReward?.reward.id === reward.id;
        return (
          <View key={reward.id} style={{ marginBottom: space.md }}>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {rewardImage(reward) ? (
                  <Image source={rewardImage(reward)} style={styles.rewardImg} accessibilityLabel={reward.name} />
                ) : (
                  <View style={[styles.rewardImg, styles.rewardImgEmpty]}>
                    <Icon name="gift" size={28} color={ink.brown} />
                  </View>
                )}
                <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[styles.rewardName, { flex: 1, paddingRight: space.sm }]}>{reward.name}</Text>
                  <Text style={styles.rewardPts}>{formatPoints(reward.points)} pts</Text>
                </View>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }, ok && { backgroundColor: surface.success }]} />
              </View>
              <Text style={[styles.rewardSub, ok && { color: ink.success, fontWeight: '700' }]}>
                {selected ? 'Seleccionada para tu siguiente pedido' : ok ? '¡Ya te alcanza!' : `Te faltan ${formatPoints(reward.points - balance)} puntos`}
              </Text>

              {ok && !selected ? (
                <View style={{ marginTop: space.md }}>
                  {choosing === reward.id && reward.choices ? (
                    <View>
                      <Text style={styles.choiceTitle}>{reward.choiceLabel ?? 'Elige una opción'}</Text>
                      <View style={styles.choices}>
                        {reward.choices.map((c) => (
                          <Chip
                            key={c}
                            label={c}
                            onPress={() => {
                              if (selectReward(reward.id, c)) setChoosing(null);
                            }}
                          />
                        ))}
                      </View>
                      <Pressable onPress={() => setChoosing(null)} hitSlop={10} style={{ padding: space.sm }}>
                        <Text style={styles.cancel}>Cancelar</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Button
                      label="Canjear"
                      variant="honey"
                      onPress={() => {
                        if (reward.choices) setChoosing(reward.id);
                        else selectReward(reward.id);
                      }}
                    />
                  )}
                </View>
              ) : null}
            </Card>
          </View>
        );
      })}

      <Notice>Tus puntos se suman cuando se aprueba tu pago. Elige tu recompensa aquí y se agrega gratis a tu siguiente pedido; solo se descuentan los puntos cuando el pago sale bien.</Notice>

      <Text style={[styles.section, { marginTop: space.xl }]}>Movimientos</Text>
      {ledger.length === 0 ? (
        <Text style={styles.empty}>Aún no tienes movimientos. Tu primer pedido te dará puntos.</Text>
      ) : (
        ledger.slice(0, 30).map((e) => (
          <View key={e.id} style={styles.entry}>
            <View style={{ flex: 1 }}>
              <Text style={styles.entryTitle}>{e.note ?? REASONS[e.reason]}</Text>
              <Text style={styles.entryDate}>{new Date(e.at).toLocaleDateString('es-MX')}</Text>
            </View>
            <Text style={[styles.entryDelta, { color: e.delta >= 0 ? ink.success : ink.danger }]}>
              {e.delta >= 0 ? '+' : ''}
              {formatPoints(e.delta)}
            </Text>
          </View>
        ))
      )}

      {canAddTestPoints ? (
        <View style={{ marginTop: space.xl }}>
          <Button label="+1,000 puntos de prueba (solo modo de prueba)" variant="ghost" onPress={() => addTestPoints(1000)} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rewardImg: { width: 64, height: 64, borderRadius: radius.md, marginRight: space.md, backgroundColor: colors.cream },
  rewardImgEmpty: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown, marginBottom: space.lg },
  balanceCard: {
    backgroundColor: colors.brown,
    borderRadius: radius.lg,
    padding: space.xl,
    alignItems: 'center',
    marginBottom: space.xl,
  },
  balance: { fontSize: 56, fontWeight: '800', color: colors.honey, lineHeight: 64 },
  balanceLabel: { fontSize: font.body, color: colors.cream, fontWeight: '600' },
  rule: { fontSize: font.small, color: colors.cream, marginTop: space.md, textAlign: 'center' },
  active: {
    backgroundColor: '#EEF6EE',
    borderColor: '#BFDDBF',
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.lg,
    marginBottom: space.xl,
  },
  activeTitle: { fontSize: font.h3, fontWeight: '800', color: colors.success },
  activeText: { fontSize: font.body - 1, color: colors.text, marginTop: space.xs, lineHeight: 22 },
  cancel: { color: colors.danger, fontSize: font.small + 1, fontWeight: '700' },
  choiceTitle: { fontSize: font.body - 1, fontWeight: '700', color: colors.text, marginBottom: space.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm },
  section: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginBottom: space.md },
  rewardName: { flex: 1, fontSize: font.body, fontWeight: '700', color: colors.text },
  rewardPts: { fontSize: font.body, fontWeight: '800', color: colors.brownMid },
  track: { height: 10, backgroundColor: colors.cream, borderRadius: 5, marginTop: space.md, overflow: 'hidden' },
  fill: { height: 10, backgroundColor: colors.tan, borderRadius: 5 },
  rewardSub: { fontSize: font.small, color: colors.textSoft, marginTop: space.sm },
  empty: { fontSize: font.body - 1, color: colors.textSoft },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.cream,
  },
  entryTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
  entryDate: { fontSize: font.small, color: colors.textSoft },
  entryDelta: { fontSize: font.h3, fontWeight: '800' },
});

export default function RewardsScreen() {
  const { user } = useSession();
  if (!user) return <GuestGate icon="star" title="Tus puntos" text="Crea tu cuenta para juntar puntos con cada pedido y canjearlos por comida gratis." />;
  return <RewardsScreenInner />;
}
