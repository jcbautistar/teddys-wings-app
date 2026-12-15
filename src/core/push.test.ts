import { describe, expect, it } from 'vitest';

import { isExpoPushToken, orderIdFromData } from './push';

describe('push', () => {
  it('reconoce tokens de Expo', () => {
    expect(isExpoPushToken('ExpoPushToken[abc123]')).toBe(true);
    expect(isExpoPushToken('ExponentPushToken[abc123]')).toBe(true);
    expect(isExpoPushToken('abc')).toBe(false);
    expect(isExpoPushToken(undefined)).toBe(false);
  });
  it('saca el id del pedido solo si es válido', () => {
    const id = '123e4567-e89b-12d3-a456-426614174000';
    expect(orderIdFromData({ orderId: id })).toBe(id);
    expect(orderIdFromData({ orderId: 'x' })).toBeNull();
    expect(orderIdFromData(null)).toBeNull();
    expect(orderIdFromData({})).toBeNull();
  });
});
