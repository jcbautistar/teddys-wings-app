import { ScrollView, Text } from 'react-native';

import { useRewards } from '@/state/rewards';
import { useSession } from '@/state/session';
import { MemberCard } from '@/ui/MemberCard';
import { colors, font, space } from '@/ui/theme';

/** Tarjeta digital: se muestra en caja para sumar los puntos de lo que se consume en la sucursal. */
export default function CardScreen() {
  const { user, isDemo } = useSession();
  const { balance } = useRewards();
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}>
      <MemberCard name={user?.name ?? ''} code={isDemo ? undefined : user?.memberCode} balance={balance} size={240} />
      <Text style={{ color: colors.textSoft, fontSize: font.body, lineHeight: 24, marginTop: space.lg, textAlign: 'center' }}>
        Si comes en la sucursal, muéstrala al pagar: la escaneamos con la cámara del celular y te sumamos los puntos de tu compra.
      </Text>
    </ScrollView>
  );
}
