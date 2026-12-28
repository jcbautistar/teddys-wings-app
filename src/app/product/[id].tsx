import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Dimensions, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isChoiceSoldOut, isProductSoldOut, soldOutInSelection } from '@/core/availability';
import { getProduct, noteHintFor } from '@/core/menu-data';
import { formatMXN } from '@/core/money';
import {
  limitsFor,
  normalizeSelection,
  pieceSplit,
  splitHasRemainder,
  unitPrice,
  validateSelection,
  visibleGroups,
} from '@/core/options';
import type { OptionGroup, Selection } from '@/core/types';
import { leftMessage, piecesInCart, piecesOf, type PieceKind } from '@/core/piece-stock';
import { useAvailability } from '@/state/availability';
import { useCart } from '@/state/cart';
import { useMenu } from '@/state/menu';
import { Button, Stepper } from '@/ui/components';
import { useFlyToBag } from '@/ui/FlyToBag';
import { productImage } from '@/ui/product-images';
import { colors, font, ink, radius, space, StyleSheet } from '@/ui/theme';

function groupHint(group: OptionGroup, selection: Selection): string {
  const { min, max } = limitsFor(group, selection);
  if (group.limitBy && max === 0) return 'Elige primero el tamaño';
  if (min === max && min > 0) return `Elige ${min}`;
  // Salsas: de 1 hasta el máximo del tamaño (el reparto de piezas se explica debajo del título).
  if (group.limitBy && min === 1 && max > 1) return `Elige de 1 a ${max}`;
  if (min > 0) return `Obligatorio · hasta ${max}`;
  return max > 1 ? `Opcional · hasta ${max}` : 'Opcional';
}

export default function ProductScreen() {
  const { id, tipo } = useLocalSearchParams<{ id: string; tipo?: string }>();
  useMenu(); // vuelve a dibujar si el dueño cambia el menú
  const product = getProduct(String(id));
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { add, lines } = useCart();
  const fly = useFlyToBag();
  const { soldOut, stock } = useAvailability();
  // Desde la portada (Alitas o Boneless) llega con el tipo ya elegido.
  const [selection, setSelection] = useState<Selection>((): Selection =>
    tipo && product?.optionGroups.some((g) => g.id === 'tipo' && g.choices.some((c) => c.id === tipo)) ? { tipo: [tipo] } : {},
  );
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  if (!product) {
    return (
      <View style={styles.center}>
        <Text style={styles.name}>Ese producto ya no está en el menú.</Text>
        <View style={{ height: space.lg }} />
        <Button label="Volver al menú" onPress={() => router.back()} />
      </View>
    );
  }

  const groups = visibleGroups(product, selection);
  const productOut = isProductSoldOut(soldOut, product.id);
  const goneNow = soldOutInSelection(product, selection, soldOut);
  const soldMsgs = productOut ? ['Este producto está agotado por hoy.'] : goneNow.length > 0 ? [`Se agotó ${goneNow[0]}. Elige otra opción.`] : [];
  // Piezas que quedan para esta orden (descontando lo que ya va en el carrito).
  const kind = selection.tipo?.[0] as PieceKind | undefined;
  const left = kind && stock[kind] !== undefined ? stock[kind] - piecesInCart(lines, getProduct)[kind] : undefined;
  const wanted = piecesOf(product, selection);
  if (wanted && left !== undefined && wanted.pieces * quantity > left) soldMsgs.push(leftMessage(wanted.kind, Math.max(0, left)));
  const errors = [...soldMsgs, ...validateSelection(product, selection)];
  const total = unitPrice(product, selection) * quantity;

  const toggle = (group: OptionGroup, choiceId: string) => {
    if (isChoiceSoldOut(soldOut, group, choiceId)) return;
    const size = group.choices.find((c) => c.id === choiceId)?.pieces;
    if (size && left !== undefined && size > left && !(selection[group.id] ?? []).includes(choiceId)) return;
    const { max } = limitsFor(group, selection);
    const current = selection[group.id] ?? [];
    let next: string[];
    if (current.includes(choiceId)) {
      next = current.filter((c) => c !== choiceId);
    } else if (choiceId === group.noneChoiceId) {
      next = [choiceId]; // "Sin salsa" reemplaza a las salsas elegidas
    } else if (max === 1) {
      next = [choiceId]; // cambio directo, como un botón de radio
    } else if (group.noneChoiceId && current.includes(group.noneChoiceId)) {
      next = [choiceId]; // al elegir una salsa se quita "Sin salsa"
    } else if (current.length < max) {
      next = [...current, choiceId];
    } else {
      return; // ya llegó al máximo: primero hay que quitar alguna
    }
    setSelection(normalizeSelection(product, { ...selection, [group.id]: next }));
  };

  const submit = () => {
    if (errors.length > 0) return;
    add(product, selection, quantity, note);
    const { width, height } = Dimensions.get('window');
    fly({ x: width / 2, y: height - 110 }, productImage(product.id, product.imageUrl));
    router.back();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: '' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 200 }} keyboardShouldPersistTaps="handled">
        {productImage(product.id, product.imageUrl) ? (
          <View style={styles.hero}>
            <Image source={productImage(product.id, product.imageUrl)} style={styles.heroImg} resizeMode="contain" accessibilityLabel={product.name} />
          </View>
        ) : null}
        <Text style={styles.name}>{product.name}</Text>
        {product.description ? <Text style={styles.desc}>{product.description}</Text> : null}

        {groups.map((group) => {
          const picked = selection[group.id] ?? [];
          const { max } = limitsFor(group, selection);
          const full = picked.length >= max;
          const split = pieceSplit(product, selection, group);
          const sharesPieces = !!group.splitsPieces && max > 1;
          return (
            <View key={group.id} style={{ marginTop: space.xl }}>
              <View style={styles.groupHead}>
                <Text style={styles.groupTitle}>{group.name}</Text>
                <Text style={styles.groupHint}>{groupHint(group, selection)}</Text>
              </View>
              {sharesPieces ? (
                <Text style={styles.splitNote}>
                  Con 1 salsa, todas las piezas llevan esa salsa. Con 2 o más, se reparten en partes iguales.
                  {splitHasRemainder(product, selection, group)
                    ? ' Si no sale exacto, las piezas que sobran van con las primeras salsas que elijas.'
                    : ''}
                </Text>
              ) : null}
              {group.limitBy && max === 0 ? null : (
                <View style={styles.groupBox}>
                  {group.choices.map((choice, i) => {
                    const on = picked.includes(choice.id);
                    const gone = isChoiceSoldOut(soldOut, group, choice.id) || (left !== undefined && !!choice.pieces && choice.pieces > left);
                    const isNone = choice.id === group.noneChoiceId;
                    const noneOn = !!group.noneChoiceId && picked.includes(group.noneChoiceId);
                    const blocked = (!on && max > 1 && full && !noneOn && !isNone) || (gone && !on);
                    const radio = max === 1;
                    return (
                      <Pressable
                        key={choice.id}
                        onPress={() => toggle(group, choice.id)}
                        accessibilityRole={radio ? 'radio' : 'checkbox'}
                        accessibilityState={{ checked: on, disabled: blocked || gone }}
                        style={[styles.choice, i > 0 && styles.choiceBorder, blocked && { opacity: 0.4 }]}
                      >
                        <View style={[styles.mark, radio ? styles.markRadio : styles.markBox, on && styles.markOn]}>
                          {on ? <Text style={styles.markCheck}>✓</Text> : null}
                        </View>
                        <Text style={[styles.choiceName, gone && { textDecorationLine: 'line-through', color: ink.textSoft }]}>{choice.name}</Text>
                        {gone ? (
                          <Text style={styles.choiceGone}>Agotado</Text>
                        ) : on && split ? (
                          <Text style={styles.choicePieces}>
                            {split.find((s) => s.id === choice.id)?.pieces} pzas
                          </Text>
                        ) : choice.price > 0 ? (
                          <Text style={styles.choicePrice}>+{formatMXN(choice.price)}</Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })}

        <View style={{ marginTop: space.xl }}>
          <Text style={styles.groupTitle}>¿Algo que debamos saber?</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={noteHintFor(product)}
            placeholderTextColor={ink.placeholder}
            multiline
            maxLength={140}
            style={styles.note}
          />
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        {errors.length > 0 ? (
          <Text style={styles.errorText}>{soldMsgs.length > 0 ? soldMsgs[0] : `Falta: ${errors[0]}`}</Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Stepper value={quantity} onChange={setQuantity} />
          <View style={{ flex: 1, marginLeft: space.lg }}>
            <Button label={`Agregar · ${formatMXN(total)}`} onPress={submit} disabled={errors.length > 0} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  hero: {
    backgroundColor: colors.photo,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    overflow: 'hidden',
    marginBottom: space.lg,
    alignItems: 'center',
  },
  heroImg: { width: '100%', height: 250 },
  name: { fontSize: font.h1, fontWeight: '800', color: colors.brown },
  desc: { fontSize: font.body, color: colors.textSoft, marginTop: space.sm, lineHeight: 24 },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: space.sm },
  groupTitle: { fontSize: font.h3, fontWeight: '800', color: colors.brown, flexShrink: 1 },
  groupHint: { fontSize: font.small, color: colors.textSoft, fontWeight: '600', marginLeft: space.md },
  groupBox: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.cream,
    overflow: 'hidden',
  },
  choice: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space.lg, paddingVertical: space.sm },
  choiceBorder: { borderTopWidth: 1, borderTopColor: colors.cream },
  choiceName: { flex: 1, fontSize: font.body, color: colors.text, marginLeft: space.md },
  choiceGone: { fontSize: font.small, fontWeight: '800', color: colors.danger },
  choicePrice: { fontSize: font.body - 1, fontWeight: '700', color: colors.brownMid },
  choicePieces: { fontSize: font.body - 1, fontWeight: '800', color: colors.brown },
  splitNote: { fontSize: font.small, color: colors.textSoft, lineHeight: 20, marginBottom: space.sm },
  mark: { width: 26, height: 26, borderWidth: 2, borderColor: colors.tan, alignItems: 'center', justifyContent: 'center' },
  markRadio: { borderRadius: 13 },
  markBox: { borderRadius: 7 },
  markOn: { backgroundColor: colors.brown, borderColor: colors.brown },
  markCheck: { color: colors.white, fontWeight: '800', fontSize: 15, lineHeight: 18 },
  note: {
    minHeight: 76,
    marginTop: space.sm,
    borderWidth: 1.5,
    borderColor: colors.greige,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    padding: space.md,
    fontSize: font.body,
    color: colors.text,
    textAlignVertical: 'top',
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderTopColor: colors.cream,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  errorText: { color: colors.danger, fontSize: font.small, fontWeight: '700', marginBottom: space.sm },
});
