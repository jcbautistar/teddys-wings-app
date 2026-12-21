import { describe, expect, it } from 'vitest';

import { activeLoad, assignFromRpc, driverFromRow, driverTitle, parseDriverCard, validateDriverForm, EMPTY_DRIVER_FORM } from './drivers';

describe('repartidores', () => {
  it('valida nombre y celular', () => {
    expect(Object.keys(validateDriverForm(EMPTY_DRIVER_FORM)).sort()).toEqual(['name', 'phone']);
    expect(validateDriverForm({ ...EMPTY_DRIVER_FORM, name: 'Luis', phone: '722 123 4567' })).toEqual({});
    expect(validateDriverForm({ ...EMPTY_DRIVER_FORM, name: 'Luis', phone: '7221234567', email: 'mal' }).email).toBeTruthy();
  });
  it('titula según el género', () => {
    expect(driverTitle('female')).toBe('Tu repartidora');
    expect(driverTitle('male')).toBe('Tu repartidor');
  });
  it('lee la tarjeta del pedido y rechaza basura', () => {
    expect(parseDriverCard(null)).toBeUndefined();
    expect(parseDriverCard({ id: 'a' })).toBeUndefined();
    const c = parseDriverCard({ id: 'a', name: 'Ana', gender: 'female', phone: '7221234567', vehicle: 'bici', rating: '4.5', ratingCount: 3 });
    expect(c).toMatchObject({ name: 'Ana', gender: 'female', vehicle: 'bici', rating: 4.5, ratingCount: 3 });
  });
  it('convierte la fila y cuenta la carga activa', () => {
    const d = driverFromRow({ id: 'a', branch_id: 'calimaya', name: 'Ana', gender: 'female', phone: '7221234567', vehicle: 'moto', plate: null, photo_path: null, email: null, active: true, rating_avg: null, rating_count: 0, deliveries: 0 });
    expect(d.rating).toBeUndefined();
    expect(activeLoad([{ driver: { id: 'a' }, status: 'preparing' }, { driver: { id: 'a' }, status: 'delivered' }, { status: 'received' }])).toEqual({ a: 1 });
  });
  it('interpreta la respuesta de assign_driver', () => {
    expect(assignFromRpc('ok')).toBe('ok');
    expect(assignFromRpc('bad_driver')).toBe('bad_driver');
    expect(assignFromRpc('cualquier cosa')).toBe('denied');
  });
});
