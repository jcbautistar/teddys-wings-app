/** Lista de compras de la sucursal: la cocina manda lo que falta; solo el dueño y el encargado la ven. Lógica pura. */
export type Urgency = 'urgent' | 'days3';
export const URGENCIES: { id: Urgency; label: string }[] = [
  { id: 'urgent', label: 'Urgente' },
  { id: 'days3', label: 'Próximos 3 días' },
];

export type ShoppingDraft = { name: string; qty: string; urgency: Urgency };
export type ShoppingItem = { id: string; name: string; qty?: string; urgency: Urgency; by?: string; createdAt: string; doneAt?: string };
export type ShoppingRow = { id: string; name: string; qty: string | null; urgency: string; created_by_name: string | null; created_at: string; done_at: string | null };

export const MAX_ITEMS = 40;

export const shoppingFromRow = (r: ShoppingRow): ShoppingItem => ({
  id: r.id,
  name: r.name,
  qty: r.qty ?? undefined,
  urgency: r.urgency === 'urgent' ? 'urgent' : 'days3',
  by: r.created_by_name ?? undefined,
  createdAt: r.created_at,
  doneAt: r.done_at ?? undefined,
});

/** Error del artículo que se está escribiendo, o null si está bien. */
export function validateDraft(d: ShoppingDraft): string | null {
  const n = d.name.trim().length;
  if (n < 2) return 'Escribe qué falta.';
  if (n > 80) return 'Ese nombre es muy largo (máximo 80 letras).';
  if (d.qty.trim().length > 40) return 'La cantidad es muy larga (máximo 40 letras).';
  return null;
}

/** Por comprar (urgentes primero, lo más viejo arriba) y lo ya comprado (lo más reciente arriba). */
export function splitShopping(items: ShoppingItem[]): { urgent: ShoppingItem[]; days3: ShoppingItem[]; done: ShoppingItem[] } {
  const old = (a: ShoppingItem, b: ShoppingItem) => Date.parse(a.createdAt) - Date.parse(b.createdAt);
  const open = items.filter((i) => !i.doneAt).sort(old);
  return {
    urgent: open.filter((i) => i.urgency === 'urgent'),
    days3: open.filter((i) => i.urgency === 'days3'),
    done: items.filter((i) => i.doneAt).sort((a, b) => Date.parse(b.doneAt!) - Date.parse(a.doneAt!)),
  };
}

/** Texto para mandarla por WhatsApp a quien va a comprar. */
export function shoppingText(branch: string, items: ShoppingItem[]): string {
  const { urgent, days3 } = splitShopping(items);
  const line = (i: ShoppingItem) => `• ${i.name}${i.qty ? ` (${i.qty})` : ''}`;
  return [
    `Lista de compras · ${branch}`,
    ...(urgent.length ? ['', 'URGENTE', ...urgent.map(line)] : []),
    ...(days3.length ? ['', 'PRÓXIMOS 3 DÍAS', ...days3.map(line)] : []),
  ].join('\n');
}
