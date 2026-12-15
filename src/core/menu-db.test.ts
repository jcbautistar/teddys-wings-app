import { afterEach, describe, expect, it } from 'vitest';

import { PRODUCTS_BY_ID, resetMenu, setMenu } from './menu-data';
import { activeMenu, newProductId, productFromRow, validateProductForm, type CategoryRow, type ProductRow } from './menu-db';

const cat = (id: string, sort: number, active = true): CategoryRow => ({ id, name: id.toUpperCase(), subtitle: null, sort, active });
const prod = (id: string, category_id: string, sort: number, active = true): ProductRow => ({
  id, category_id, name: id, description: null, base_price: 50, option_groups: [], image_path: null, active, sort,
});

describe('menú en la base de datos', () => {
  afterEach(() => resetMenu());

  it('solo deja lo activo y respeta el orden', () => {
    const m = activeMenu([cat('b', 20), cat('a', 10), cat('c', 30, false)], [prod('x', 'a', 20), prod('y', 'a', 10), prod('z', 'a', 5, false), prod('w', 'c', 1)], 'https://x.supabase.co');
    expect(m.categories.map((c) => c.id)).toEqual(['a', 'b']);
    expect(m.products.map((p) => p.id)).toEqual(['y', 'x']); // z inactivo, w es de una categoría oculta
  });

  it('arma la foto y tolera opciones dañadas', () => {
    const p = productFromRow({ ...prod('x', 'a', 1), image_path: 'x 1.jpg', option_groups: 'raro' }, 'https://x.supabase.co/');
    expect(p.imageUrl).toBe('https://x.supabase.co/storage/v1/object/public/menu-images/x%201.jpg');
    expect(p.optionGroups).toEqual([]);
  });

  it('setMenu cambia el menú en uso y un producto borrado deja de existir', () => {
    expect(PRODUCTS_BY_ID['teddy-burger']).toBeDefined();
    setMenu([{ id: 'a', name: 'A' }], [{ id: 'nuevo', categoryId: 'a', name: 'Nuevo', basePrice: 10, optionGroups: [] }]);
    expect(PRODUCTS_BY_ID['teddy-burger']).toBeUndefined();
    expect(PRODUCTS_BY_ID['nuevo']?.basePrice).toBe(10);
  });

  it('valida el formulario', () => {
    expect(validateProductForm({ name: '', description: '', price: '', categoryId: '' })).toMatchObject({ name: expect.any(String), price: expect.any(String), categoryId: expect.any(String) });
    expect(validateProductForm({ name: 'Alitas BBQ', description: '', price: '99', categoryId: 'alitas' })).toEqual({});
    expect(validateProductForm({ name: 'Ok', description: '', price: '99999', categoryId: 'a' }).price).toMatch(/alto/);
  });

  it('crea ids sin repetir', () => {
    expect(newProductId('Alitas BBQ', [])).toBe('alitas-bbq');
    expect(newProductId('Alitas BBQ', ['alitas-bbq'])).toBe('alitas-bbq-2');
    expect(newProductId('🍔', [])).toBe('producto');
  });
});

describe('productos con precio en sus opciones', () => {
  it('acepta precio 0 solo cuando se permite', () => {
    const f = { name: 'Alitas', description: '', price: '0', categoryId: 'alitas' };
    expect(validateProductForm(f).price).toBeDefined();
    expect(validateProductForm(f, { allowZero: true })).toEqual({});
  });
});
