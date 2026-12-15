import { describe, expect, it } from 'vitest';

import { issueFromRow, issueOutcomeText, reportableItems } from './issues';

describe('avisos de producto agotado', () => {
  it('convierte la fila y el monto', () => {
    const i = issueFromRow({ id: 'a', order_id: 'o', missing: ['Papas'], status: 'open', refund_due: '35.00', refund_done: false });
    expect(i.refundDue).toBe(35);
    expect(i.orderId).toBe('o');
  });
  it('productos marcables sin repetidos ni recompensa', () => {
    expect(reportableItems([{ name: 'A' }, { name: 'A' }, { name: 'B', isReward: true }, { name: 'C' }])).toEqual(['A', 'C']);
  });
  it('texto según elección', () => {
    const base = { id: 'a', orderId: 'o', missing: ['x'], refundDue: 0, refundDone: false };
    expect(issueOutcomeText({ ...base, status: 'open' })).toBe('');
    expect(issueOutcomeText({ ...base, status: 'swap' })).toContain('contactar');
  });
});
