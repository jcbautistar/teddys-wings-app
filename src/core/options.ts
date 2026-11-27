import type { OptionGroup, Product, Selection } from './types';

/** Grupos que aplican según lo elegido hasta ahora. */
export function visibleGroups(product: Product, selection: Selection): OptionGroup[] {
  return product.optionGroups.filter((g) => {
    if (!g.visibleWhen) return true;
    return (selection[g.visibleWhen.groupId] ?? []).includes(g.visibleWhen.choiceId);
  });
}

/** Mínimo y máximo vigentes para un grupo, dada la selección actual. */
export function limitsFor(group: OptionGroup, selection: Selection): { min: number; max: number } {
  if (group.limitBy) {
    const picked = (selection[group.limitBy.groupId] ?? [])[0];
    const most = picked ? group.limitBy.byChoice[picked] : undefined;
    if (most === undefined) return { min: 0, max: 0 };
    // Se puede elegir desde 1 hasta el máximo del tamaño (ej. 12 piezas: 1 o 2 salsas).
    return { min: Math.min(1, most), max: most };
  }
  const max = group.max ?? 1;
  const min = group.min ?? (group.required ? 1 : 0);
  return { min: Math.min(min, max), max };
}

/**
 * Deja la selección limpia: quita grupos ocultos, opciones que no existen
 * y lo que exceda el máximo. Se puede llamar cada vez que el cliente toca algo.
 */
export function normalizeSelection(product: Product, selection: Selection): Selection {
  const out: Selection = {};
  // Se procesa en orden: un grupo puede depender de otro anterior.
  for (const group of product.optionGroups) {
    const visible = !group.visibleWhen
      ? true
      : (out[group.visibleWhen.groupId] ?? []).includes(group.visibleWhen.choiceId);
    if (!visible) continue;
    const valid = new Set(group.choices.map((c) => c.id));
    const { max } = limitsFor(group, out);
    const picked = (selection[group.id] ?? []).filter((id, i, arr) => valid.has(id) && arr.indexOf(id) === i);
    if (picked.length > 0 && max > 0) out[group.id] = picked.slice(0, max);
  }
  return out;
}

/** Mensajes en español de lo que falta o sobra. Lista vacía = selección válida. */
export function validateSelection(product: Product, selection: Selection): string[] {
  const clean = normalizeSelection(product, selection);
  const errors: string[] = [];
  for (const group of visibleGroups(product, clean)) {
    const { min, max } = limitsFor(group, clean);
    const count = (clean[group.id] ?? []).length;
    if (group.limitBy && max === 0) {
      errors.push(`Primero elige "${labelOfGroup(product, group.limitBy.groupId)}".`);
    } else if (count < min) {
      errors.push(
        min === max ? `En "${group.name}" elige ${min}.` : `En "${group.name}" elige al menos ${min}.`,
      );
    } else if (count > max) {
      errors.push(`En "${group.name}" elige máximo ${max}.`);
    }
  }
  return errors;
}

function labelOfGroup(product: Product, groupId: string): string {
  return product.optionGroups.find((g) => g.id === groupId)?.name ?? groupId;
}

/** Precio de UNA pieza: base + opciones elegidas. */
export function unitPrice(product: Product, selection: Selection): number {
  const clean = normalizeSelection(product, selection);
  let total = product.basePrice;
  for (const group of product.optionGroups) {
    for (const id of clean[group.id] ?? []) {
      total += group.choices.find((c) => c.id === id)?.price ?? 0;
    }
  }
  return total;
}

/** "Desde $X": base + lo más barato de cada grupo obligatorio de elección única. */
export function startingPrice(product: Product): number {
  let total = product.basePrice;
  for (const group of product.optionGroups) {
    const mandatory = group.required && !group.visibleWhen && !group.limitBy && (group.min ?? 1) >= 1;
    if (mandatory) total += Math.min(...group.choices.map((c) => c.price));
  }
  return total;
}

/** Nombres de lo elegido, para resumir en el carrito. */
export function describeSelection(product: Product, selection: Selection): string[] {
  const clean = normalizeSelection(product, selection);
  const lines: string[] = [];
  for (const group of product.optionGroups) {
    const names = (clean[group.id] ?? [])
      .map((id) => {
        const c = group.choices.find((x) => x.id === id);
        return c ? (c.summary ?? c.name) : undefined;
      })
      .filter((n): n is string => Boolean(n));
    if (!names.length) continue;
    // Un grupo de una sola opción (ej. "Hazla combo") se lee mejor sin el título.
    const single = (group.max ?? 1) === 1 && group.choices.length === 1;
    lines.push(single ? names[0] : `${group.name}: ${names.join(', ')}`);
  }
  return lines;
}
