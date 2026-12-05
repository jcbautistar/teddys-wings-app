import { useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';

import { MemberPoints } from '@/ui/MemberPoints';
import { space } from '@/ui/theme';

/** Se abre cuando el equipo escanea el QR de un cliente con la cámara del celular. */
export default function ScanScreen() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg }} keyboardShouldPersistTaps="handled">
      <MemberPoints initialCode={typeof c === 'string' ? c : ''} />
    </ScrollView>
  );
}
