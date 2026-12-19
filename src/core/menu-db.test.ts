import { afterEach, describe, expect, it } from 'vitest';

import { PRODUCTS_BY_ID, resetMenu, setMenu } from './menu-data';
import { activeMenu, buildOverridePatch, isEmptyPatch, newProductId, pricedChoices, productFromRow, validateOverrideInput, validateProductForm, type CategoryRow, type OverrideRow, type ProductRow } from './menu-db';

const cat = (id: string, sort: number, active = true): CategoryRow => ({ id, name: id.toUpperCase(), subtitle: null, sort, active });
const prod = (id: string, category_id: string, sort: number, active = true): ProductRow => ({
  id, category_id, name: id, description: null, base_price: 50, option_groups: [], image_path: null, active, sort,
});

describe('menú en la base de datos', () => {
  afterEach(() => resetMenu());

  it('solo deja lo activo y respeta el orden', () => {
    const m = activeMenu([cat('b', 20), cat('a', 10), cat('c', 30, false)], [prod('x', 'a', 20), prod('y', 'a', 10), prod('z', 'a', 5, false), prod('w', 'c', 1)], 'https://x.supabase.co');
    expect(m.categories.map((c) => c.id)).toEqual(['a']); // b no tiene productos, c está oculta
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

describe('menú por sucursal', () => {
  const cats: CategoryRow[] = [
    { id: 'a', name: 'A', subtitle: null, sort: 1, active: true },
    { id: 'b', name: 'B', subtitle: null, sort: 2, active: true },
  ];
  const prods: ProductRow[] = [
    { id: 'p1', category_id: 'a', name: 'Uno', description: null, base_price: 99, option_groups: [], image_path: null, active: true, sort: 1 },
    { id: 'p2', category_id: 'b', name: 'Dos', description: null, base_price: 50, option_groups: [], image_path: null, active: true, sort: 2 },
    { id: 'p3', category_id: 'a', name: 'Tres', description: null, base_price: 70, option_groups: [], image_path: null, active: false, sort: 3 },
  ];
  const over: OverrideRow[] = [
    { branch_id: 'sfr', product_id: 'p1', active: null, base_price: 109, option_groups: null, name: 'Uno Plus', description: 'Otra' },
    { branch_id: 'sfr', product_id: 'p2', active: false, base_price: null, option_groups: null, name: null, description: null },
    { branch_id: 'sfr', product_id: 'p3', active: true, base_price: 80, option_groups: null, name: null, description: null },
    { branch_id: 'otra', product_id: 'p1', active: null, base_price: 1, option_groups: null, name: null, description: null },
  ];
  it('sin sucursal o sin diferencias deja el menú base', () => {
    const m = activeMenu(cats, prods, 'https://x.supabase.co');
    expect(m.products.map((p) => [p.id, p.basePrice])).toEqual([['p1', 99], ['p2', 50]]);
    expect(activeMenu(cats, prods, 'https://x.supabase.co', over, 'calimaya').products.map((p) => p.basePrice)).toEqual([99, 50]);
  });
  it('aplica precio, nombre, ocultar y mostrar solo de esa sucursal', () => {
    const m = activeMenu(cats, prods, 'https://x.supabase.co', over, 'sfr');
    expect(m.products.map((p) => [p.id, p.name, p.basePrice])).toEqual([['p1', 'Uno Plus', 109], ['p3', 'Tres', 80]]);
    expect(m.products[0].description).toBe('Otra');
  });
  it('no muestra categorías que quedan sin productos', () => {
    const m = activeMenu(cats, prods, 'https://x.supabase.co', over, 'sfr');
    expect(m.categories.map((c) => c.id)).toEqual(['a']);
  });
});

describe('diferencias por sucursal del dueño', () => {
  const base: ProductRow = {
    id: 'p', category_id: 'a', name: 'Alitas', description: 'Ricas', base_price: 0, image_path: null, active: true, sort: 1,
    option_groups: [
      { id: 'tamano', name: 'Tamaño', choices: [{ id: 'p6', name: '6 piezas', price: 99 }, { id: 'p12', name: '12 piezas', price: 179 }] },
      { id: 'salsa', name: 'Salsa', choices: [{ id: 'bbq', name: 'BBQ', price: 0 }] },
    ],
  };
  it('lista solo las opciones que cuestan', () => {
    expect(pricedChoices(base.option_groups).map((c) => c.key)).toEqual(['tamano/p6', 'tamano/p12']);
  });
  it('si todo queda igual no guarda nada', () => {
    const patch = buildOverridePatch(base, { active: true, price: 0, name: 'Alitas', description: '', choicePrices: { 'tamano/p6': 99, 'tamano/p12': 179 } });
    expect(isEmptyPatch(patch)).toBe(true);
  });
  it('guarda solo lo que cambió', () => {
    const patch = buildOverridePatch(base, { active: false, price: 0, name: 'Alitas SFR', description: 'Ricas', choicePrices: { 'tamano/p6': 109, 'tamano/p12': 179 } });
    expect(patch.active).toBe(false);
    expect(patch.base_price).toBeNull();
    expect(patch.name).toBe('Alitas SFR');
    expect(patch.description).toBeNull();
    const g = patch.option_groups as { id: string; choices: { id: string; price: number }[] }[];
    expect(g[0].choices.map((c) => c.price)).toEqual([109, 179]);
    expect(g[1].choices[0].price).toBe(0);
  });
  it('valida los precios', () => {
    expect(validateOverrideInput('', {}, { allowZero: false })).toMatch(/precio/);
    expect(validateOverrideInput('0', {}, { allowZero: false })).toMatch(/precio/);
    expect(validateOverrideInput('0', {}, { allowZero: true })).toBeNull();
    expect(validateOverrideInput('99', { 'a/b': '' }, { allowZero: false })).toMatch(/opciones/);
    expect(validateOverrideInput('99', { 'a/b': '109' }, { allowZero: false })).toBeNull();
  });
});
