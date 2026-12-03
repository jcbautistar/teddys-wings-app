import { StyleSheet, Text, View } from 'react-native';

import { formatMXN } from '@/core/money';
import { cashSuggestions, changeDue, parseCashAmount, validateCashChangeFor } from '@/core/payment';
import { Chip, TextField } from '@/ui/components';
import { colors, font, space } from '@/ui/theme';

/**
 * "¿Con cuánto vas a pagar?" (opcional): campo, billetes sugeridos y cambio. Lo usan la pantalla de pago y el cambio de
 * tarjeta a efectivo, para que se vean y funcionen igual.
 */
export function CashFields({
  total,
  value,
  onChange,
  error,
}: {
  total: number;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}) {
  const set = (v: string) => onChange(v.replace(/[^\d]/g, '').slice(0, 6));
  const suggestions = cashSuggestions(total);
  const amount = parseCashAmount(value);
  return (
    <View>
      <TextField
        label="¿Con cuánto vas a pagar? (opcional)"
        value={value}
        onChangeText={set}
        keyboardType="number-pad"
        placeholder={`Ej. ${suggestions[0] ?? total}`}
        error={error ?? undefined}
        hint="Así llevamos tu cambio. Si lo dejas vacío, pagas el total justo."
      />
      <View style={styles.chips}>
        <Chip label="Justo" selected={value === ''} onPress={() => set('')} />
        {suggestions.map((b) => (
          <Chip key={b} label={`$${b}`} selected={value === String(b)} onPress={() => set(String(b))} />
        ))}
      </View>
      {amount !== null && !validateCashChangeFor(total, value) ? (
        <Text style={styles.changeLine}>Tu cambio: {formatMXN(changeDue(total, amount))}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.md },
  changeLine: { fontSize: font.body, fontWeight: '800', color: colors.brown, marginBottom: space.md },
});
