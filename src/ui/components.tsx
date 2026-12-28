import { useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type StyleProp, type ViewStyle } from 'react-native';

import { splitLeadingEmoji } from './emoji-icons';
import { Icon } from './Icon';
import { colors, font, radius, space, TOUCH } from './theme';

export function Logo({ size = 72 }: { size?: number }) {
  return (
    <Image
      source={require('../../assets/images/logo.png')}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      accessibilityLabel="Teddy's Wings"
    />
  );
}

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'honey' | 'ghost' | 'danger';
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', disabled }: ButtonProps) {
  // Un emoji al inicio del texto se dibuja como icono vectorial.
  const { icon, rest } = splitLeadingEmoji(label);
  const textColor = disabled ? colors.textSoft : variant === 'primary' || variant === 'danger' ? colors.white : colors.brown;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'honey' && styles.buttonHoney,
        variant === 'ghost' && styles.buttonGhost,
        variant === 'danger' && styles.buttonDanger,
        disabled && styles.buttonDisabled,
        pressed && !disabled && { opacity: 0.85 },
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={textColor} /> : null}
      <Text
        style={[
          styles.buttonText,
          variant === 'primary' && { color: colors.white },
          variant === 'honey' && { color: colors.brown },
          variant === 'ghost' && { color: colors.brown },
          variant === 'danger' && { color: colors.white },
          disabled && { color: colors.textSoft },
        ]}
      >
        {rest}
      </Text>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; error?: string; hint?: string };

export function TextField({ label, error, hint, style, ...rest }: FieldProps) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#9A8F80"
        {...rest}
        style={[styles.input, error ? { borderColor: colors.danger } : null, style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Campo de contraseña con botón para ver lo que se escribe (importante para que nadie se equivoque al crearla). */
export function PasswordField({ label, error, hint, style, ...rest }: FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={styles.label}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor="#9A8F80"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={72}
          {...rest}
          secureTextEntry={!shown}
          style={[styles.input, { paddingRight: 92 }, error ? { borderColor: colors.danger } : null, style]}
        />
        <Pressable
          onPress={() => setShown((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          hitSlop={8}
          style={styles.reveal}
        >
          <Text style={styles.revealText}>{shown ? 'Ocultar' : 'Mostrar'}</Text>
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && { color: colors.white }]}>{label}</Text>
    </Pressable>
  );
}

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 20,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityLabel="Quitar uno"
        onPress={() => onChange(value - 1)}
        disabled={value <= min}
        style={[styles.stepBtn, value <= min && { opacity: 0.35 }]}
      >
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable
        accessibilityLabel="Agregar uno"
        onPress={() => onChange(value + 1)}
        disabled={value >= max}
        style={[styles.stepBtn, value >= max && { opacity: 0.35 }]}
      >
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    paddingHorizontal: space.xl,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: colors.brown },
  buttonHoney: { backgroundColor: colors.honey },
  buttonGhost: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.brown },
  buttonDanger: { backgroundColor: colors.danger },
  buttonDisabled: { backgroundColor: colors.greige, borderColor: colors.greige },
  buttonText: { fontSize: font.body, fontWeight: '700' },
  label: { fontSize: font.small, fontWeight: '700', color: colors.brown, marginBottom: space.xs },
  input: {
    minHeight: TOUCH,
    borderWidth: 1.5,
    borderColor: colors.greige,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    paddingHorizontal: space.lg,
    fontSize: font.body,
    color: colors.text,
  },
  reveal: { position: 'absolute', right: 0, top: 0, bottom: 0, paddingHorizontal: space.lg, justifyContent: 'center' },
  revealText: { fontSize: font.small, fontWeight: '800', color: colors.brownMid },
  error: { color: colors.danger, fontSize: font.small, marginTop: space.xs },
  hint: { color: colors.textSoft, fontSize: font.small, marginTop: space.xs },
  chip: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.sm,
    marginBottom: space.sm, // al bajar de renglón, los botones no quedan encimados
  },
  chipSelected: { backgroundColor: colors.brown },
  chipText: { fontSize: font.body - 1, fontWeight: '700', color: colors.brown },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 24, fontWeight: '700', color: colors.brown, lineHeight: 28 },
  stepValue: { minWidth: 40, textAlign: 'center', fontSize: font.h3, fontWeight: '700', color: colors.text },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: space.lg,
    borderWidth: 1,
    borderColor: colors.cream,
  },
  notice: { backgroundColor: colors.cream, borderRadius: radius.md, padding: space.md },
  noticeText: { color: colors.brown, fontSize: font.small, lineHeight: 20 },
});
