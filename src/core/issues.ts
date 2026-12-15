export type IssueStatus = 'open' | 'continued' | 'swap' | 'cancelled';
export type IssueChoice = 'continue' | 'swap' | 'cancel';
export type OrderIssue = { id: string; orderId: string; missing: string[]; status: IssueStatus; refundDue: number; refundDone: boolean };

export type IssueRow = {
  id: string;
  order_id: string;
  missing: string[];
  status: IssueStatus;
  refund_due: number | string;
  refund_done: boolean;
};

export const issueFromRow = (r: IssueRow): OrderIssue => ({
  id: r.id,
  orderId: r.order_id,
  missing: r.missing,
  status: r.status,
  refundDue: Number(r.refund_due) || 0,
  refundDone: r.refund_done,
});

export const REPORT_RESULT_TEXT: Record<string, string> = {
  ok: 'Listo, le avisamos al cliente en su app.',
  already: 'Ya hay un aviso abierto para este pedido. Espera la respuesta del cliente.',
  closed: 'Ese pedido ya no se puede modificar.',
  denied: 'No tienes permiso para avisar en este pedido.',
  invalid: 'Elige al menos un producto del pedido.',
};

export const RESOLVE_RESULT_TEXT: Record<string, string> = {
  ok: 'Listo, ya quedó tu elección.',
  closed: 'Tu pedido ya avanzó, esta opción ya no está disponible.',
  not_found: 'No encontramos ese aviso.',
  invalid: 'Elige una opción.',
};

/** Texto corto para el cliente según lo que eligió. */
export const issueOutcomeText = (i: OrderIssue): string =>
  i.status === 'continued'
    ? 'Seguimos con tu pedido sin ese producto.'
    : i.status === 'swap'
      ? 'Te vamos a contactar para cambiar el producto.'
      : i.status === 'cancelled'
        ? 'Cancelaste tu pedido.'
        : '';

/** Productos del pedido que la cocina puede marcar (sin repetidos, sin la recompensa gratis). */
export const reportableItems = (lines: Array<{ name: string; isReward?: boolean }>): string[] => [
  ...new Set(lines.filter((l) => !l.isReward).map((l) => l.name)),
];
