import type { Category, OptionChoice, OptionGroup, Product } from './types';

/**
 * Menú tomado del PDF de Teddy's Wings. Precios en MXN.
 * Supuestos a confirmar con el dueño están marcados con "SUPUESTO".
 */

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Menú que trae la app de fábrica (también es el respaldo si no hay internet la primera vez). */
export const BUNDLED_CATEGORIES: Category[] = [
  { id: 'burgers', name: 'Hamburguesas', subtitle: '100 g de carne Angus 100% res' },
  { id: 'gourmet', name: 'Gourmet Burgers' },
  { id: 'alitas', name: 'Alitas & Boneless' },
  { id: 'snacks', name: 'Snacks' },
  { id: 'malteadas', name: 'Malteadas' },
  { id: 'bebidas', name: 'Bebidas' },
  { id: 'postres', name: 'Postres' },
];

// ---------- Bebidas (también alimentan el combo) ----------

export const FRESH_NAMES = [
  'Pepino limón',
  'Frutos rojos',
  'Maracuyá',
  'Piña colada',
  'Mora azul',
  'Mojito (sin alcohol)',
  'Manzana verde',
  'Lichi',
];
export const SODA_NAMES = ['Coca-Cola', 'Coca-Cola Zero', 'Manzanita Mundet', 'Sprite'];

const FRESH_PRICE = 45;
const SODA_PRICE = 38;

const freshProducts: Product[] = FRESH_NAMES.map((name) => ({
  id: `fresh-${slug(name)}`,
  categoryId: 'bebidas',
  name,
  description: 'Bebida fresh, 470 ml',
  basePrice: FRESH_PRICE,
  optionGroups: [],
}));

const sodaProducts: Product[] = SODA_NAMES.map((name) => ({
  id: `soda-${slug(name)}`,
  categoryId: 'bebidas',
  name,
  description: 'Refresco, 355 ml',
  basePrice: SODA_PRICE,
  optionGroups: [],
}));

// Confirmado: la bebida del combo es cualquier refresco o bebida fresh (no malteadas).
const comboDrinkChoices: OptionChoice[] = [
  ...SODA_NAMES.map((n) => ({ id: `soda-${slug(n)}`, name: `${n} 355 ml`, price: 0 })),
  ...FRESH_NAMES.map((n) => ({ id: `fresh-${slug(n)}`, name: `${n} 470 ml`, price: 0 })),
];

// ---------- Grupos de opciones reutilizables ----------

// El aderezo extra (+$15) se ofrece en snacks y en alitas/boneless (confirmado por el dueño).
export const ADEREZO_NAMES = ['Ranch', 'Queso azul', "Teddy's", 'BBQ', 'Cheddar'];

const aderezoExtra: OptionGroup = {
  id: 'aderezo',
  name: 'Aderezo extra',
  max: 5,
  choices: ADEREZO_NAMES.map((n) => ({
    id: slug(n),
    name: n,
    price: 15,
  })),
};

const comboGroups: OptionGroup[] = [
  {
    id: 'combo',
    name: '¿Lo hacemos combo?',
    max: 1,
    choices: [{ id: 'combo', name: 'Hazla combo: papas 200 g + bebida', price: 79 }],
  },
  {
    id: 'bebida',
    name: 'Bebida del combo',
    required: true,
    max: 1,
    visibleWhen: { groupId: 'combo', choiceId: 'combo' },
    choices: comboDrinkChoices,
  },
];

// Doble carne: +$39 en general; la Chicken Teddy cuesta +$49 (confirmado por el dueño).
const dobleCarne = (price = 39): OptionGroup => ({
  id: 'carne',
  name: 'Carne',
  max: 1,
  choices: [{ id: 'doble', name: 'Doble carne (+100 g)', price }],
});

// ---------- Hamburguesas ----------

const burger = (name: string, price: number, description: string, doblePrice = 39): Product => ({
  id: slug(name),
  categoryId: 'burgers',
  name,
  description,
  basePrice: price,
  optionGroups: [dobleCarne(doblePrice), ...comboGroups],
});

// La verdura de las burgers es solo lechuga y tomate. Nada del menú lleva cebolla fresca.
const VEGGIES = ' Con lechuga y tomate.';

const burgers: Product[] = [
  burger('Teddy Burger', 79, 'Mix de quesos gourmet y aderezo Teddy.' + VEGGIES),
  burger('Smash Teddy', 79, 'Quesos gourmet, mermelada de tocino y aderezo Teddy.'),
  burger('Aloha Burger', 99, 'Piña asada, mix de quesos gourmet y aderezo Teddy.' + VEGGIES),
  burger('Porky Burger', 99, 'Tocino crujiente, mix de quesos gourmet y BBQ.' + VEGGIES),
  burger('Chicken Teddy', 99, 'Pollo crispy, mix de quesos gourmet y aderezo Teddy.' + VEGGIES, 49),
  burger('Grill Burger', 119, '+100 g de arrachera, mix de quesos gourmet y aderezo Teddy.' + VEGGIES),
  burger('Cowboy Burger', 119, 'Mix de quesos gourmet, aros de cebolla, tocino crujiente y BBQ.' + VEGGIES),
];

// ---------- Gourmet ----------

// Malteadas: [nombre, precio, descripción].
const SHAKE_DATA: [string, number, string][] = [
  ['Kinder', 139, 'Malteada premium Kinder.'],
  ['Magnum', 129, 'Malteada premium Magnum.'],
  ['Oreo', 129, 'Malteada premium Oreo.'],
  ['Vainilla', 69, 'Malteada clásica.'],
  ['Cookies & Cream', 69, 'Malteada clásica.'],
  ['Fresa', 69, 'Malteada clásica.'],
  ['Chocolate', 69, 'Malteada clásica.'],
];

// Los cortes premium ya incluyen papas (no llevan combo), pero se les puede agregar un refresco
// al precio normal del menú (confirmado por el dueño: solo refrescos, sin malteadas ni fresh).
const corteExtras: OptionGroup[] = [
  {
    id: 'refresco-extra',
    name: '¿Agregas un refresco?',
    max: 1,
    choices: SODA_NAMES.map((n) => ({ id: `soda-${slug(n)}`, name: `${n} 355 ml`, price: SODA_PRICE })),
  },
];


const cut = (name: string, grams: number, price: number): Product => ({
  id: slug(name),
  categoryId: 'gourmet',
  name: `${name} ${grams}\u00A0g`, // espacio sin salto: evita que la "g" quede sola en otra línea
  description:
    'Corte de carne, mix de quesos gourmet, mermelada de tocino y aderezo Teddy. Incluye 200 g de papas a la francesa.',
  basePrice: price,
  optionGroups: corteExtras,
});

const gourmet: Product[] = [
  cut('Sirloin', 170, 209),
  cut('Picaña', 170, 219),
  cut('Rib Eye', 170, 249),
  cut('Wagyu Cross', 227, 299),
  {
    id: 'golden-burger',
    categoryId: 'gourmet',
    name: 'Golden Burger',
    description: '200 g de carne Angus, mix de quesos gourmet, cubierta de cheddar y trozos de tocino crujiente.',
    basePrice: 199,
    // Las gourmet burgers también se pueden hacer combo (+$79).
    optionGroups: [...comboGroups],
  },
  {
    id: 'marina-burger',
    categoryId: 'gourmet',
    name: 'Marina Burger',
    description:
      '100 g de carne Angus, piña asada, camarones gratinados con mix de quesos gourmet y aderezo Teddy.' + VEGGIES,
    basePrice: 179,
    optionGroups: [...comboGroups],
  },
];

// ---------- Alitas & Boneless ----------

const SALSAS = [
  'Mango Habanero',
  'BBQ Chipotle',
  'Diablo',
  'Maracuyá Habanero',
  'Naranja Chipotle',
  "Chip's Jalapeño",
  "Cheetos Flamin' Hot",
  'Doritos Nacho',
  'Takis Fuego',
  'Cheetos Torciditos',
  'Pica Fresa',
  'Skwinkles',
  'Tamarindo',
  'Búfalo',
  'Original Hot',
  'Cajún',
  'Piña Picante',
  'BBQ',
  'Honey Mustard',
  'Mezcal',
  'Queso Parmesano',
  'Lemon Pepper',
];

const alitas: Product = {
  id: 'alitas-boneless',
  categoryId: 'alitas',
  name: 'Alitas o Boneless',
  description: 'Elige tamaño y tus salsas (o sin salsa). Hazla combo con papas y bebida.',
  basePrice: 0,
  optionGroups: [
    {
      // Confirmado: alitas y boneless cuestan lo mismo.
      id: 'tipo',
      name: 'Tipo',
      required: true,
      max: 1,
      choices: [
        { id: 'alitas', name: 'Alitas', price: 0 },
        { id: 'boneless', name: 'Boneless', price: 0 },
      ],
    },
    {
      id: 'tamano',
      name: 'Tamaño',
      required: true,
      max: 1,
      choices: [
        { id: 'p6', name: '6 piezas · 1 salsa', summary: '6 piezas', pieces: 6, price: 99 },
        { id: 'p12', summary: '12 piezas', pieces: 12, name: '12 piezas · hasta 2 salsas', price: 179 },
        { id: 'p24', summary: '24 piezas', pieces: 24, name: '24 piezas · hasta 3 salsas', price: 299 },
        { id: 'p32', summary: '32 piezas', pieces: 32, name: '32 piezas · hasta 4 salsas', price: 389 },
      ],
    },
    {
      id: 'salsas',
      name: 'Salsas',
      required: true,
      splitsPieces: true,
      noneChoiceId: 'sin-salsa',
      limitBy: { groupId: 'tamano', byChoice: { p6: 1, p12: 2, p24: 3, p32: 4 } },
      choices: [{ id: 'sin-salsa', name: 'Sin salsa', price: 0 }, ...SALSAS.map((n) => ({ id: slug(n), name: n, price: 0 }))],
    },
    ...comboGroups,
    aderezoExtra,
  ],
};

// ---------- Snacks ----------

const sized = (id: string, name: string, description: string, sizes: [string, number][]): Product => ({
  id,
  categoryId: 'snacks',
  name,
  description,
  basePrice: 0,
  optionGroups: [
    {
      id: 'tamano',
      name: 'Tamaño',
      required: true,
      max: 1,
      choices: sizes.map(([label, price]) => ({ id: slug(label), name: label, price })),
    },
    aderezoExtra,
  ],
});

const snacks: Product[] = [
  {
    id: 'snack-box',
    categoryId: 'snacks',
    name: 'Snack Box',
    description: '½ orden de papas, gajo, nuggets, dedos de mozzarella y aros de cebolla.',
    basePrice: 189,
    optionGroups: [aderezoExtra],
  },
  sized('papas-francesa', 'Papas a la francesa', 'Papas fritas clásicas.', [
    ['200 g', 55],
    ['300 g', 65],
  ]),
  {
    id: 'teddys-special-fries',
    categoryId: 'snacks',
    name: "Teddy's Special Fries",
    description: '200 g de papas, queso cheddar, 50 g de carne y mermelada de tocino.',
    basePrice: 119,
    optionGroups: [aderezoExtra],
  },
  sized('papas-gajo', 'Papas gajo', 'Papas en gajo sazonadas.', [
    ['200 g', 59],
    ['300 g', 69],
  ]),
  sized('aros-cebolla', 'Aros de cebolla', 'Aros de cebolla empanizados.', [
    ['8 piezas', 79],
    ['12 piezas', 99],
  ]),
  sized('nuggets', 'Nuggets', 'Nuggets de pollo.', [
    ['8 piezas', 79],
    ['12 piezas', 99],
  ]),
  sized('dedos-mozzarella', 'Dedos de mozzarella', 'Dedos de queso mozzarella empanizados.', [
    ['6 piezas', 79],
    ['9 piezas', 99],
  ]),
];

// ---------- Malteadas y postres ----------

const shake = (name: string, price: number, description: string): Product => ({
  id: `malteada-${slug(name)}`,
  categoryId: 'malteadas',
  name,
  description,
  basePrice: price,
  optionGroups: [],
});

const malteadas: Product[] = SHAKE_DATA.map(([name, price, description]) => shake(name, price, description));

const postres: Product[] = [
  { id: 'tiramisu', categoryId: 'postres', name: 'Tiramisú', basePrice: 69, optionGroups: [] },
];

const BUNDLED_PRODUCTS: Product[] = [
  ...burgers,
  ...gourmet,
  alitas,
  ...snacks,
  ...malteadas,
  ...freshProducts,
  ...sodaProducts,
  ...postres,
];

/**
 * MENÚ EN USO. Empieza con el de fábrica y se reemplaza con el de la base de datos (`setMenu`) en cuanto llega.
 * Son los mismos objetos de siempre (se cambian por dentro), así todo el código que los importa ve el menú vigente.
 */
export const CATEGORIES: Category[] = [...BUNDLED_CATEGORIES];
export const PRODUCTS: Product[] = [...BUNDLED_PRODUCTS];
export const PRODUCTS_BY_ID: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

/** Cambia el menú en uso por el que mandó el servidor. Solo recibe lo activo. */
export function setMenu(categories: Category[], products: Product[]): void {
  CATEGORIES.splice(0, CATEGORIES.length, ...categories);
  PRODUCTS.splice(0, PRODUCTS.length, ...products);
  for (const k of Object.keys(PRODUCTS_BY_ID)) delete PRODUCTS_BY_ID[k];
  for (const p of products) PRODUCTS_BY_ID[p.id] = p;
}

/** Vuelve al menú de fábrica (pruebas y modo sin servidor). */
export const resetMenu = () => setMenu(BUNDLED_CATEGORIES, BUNDLED_PRODUCTS);

/** Opciones que se le pueden dar a un producto NUEVO desde la app del dueño. */
export const OPTION_TEMPLATES: { id: string; label: string; help: string; build: () => OptionGroup[] }[] = [
  { id: 'none', label: 'Sin opciones', help: 'Un producto sencillo (bebida, postre…).', build: () => [] },
  { id: 'burger', label: 'Hamburguesa', help: 'Con la opción de doble carne (+$39) y hacerla combo.', build: () => [dobleCarne(39), ...comboGroups] },
  { id: 'aderezo', label: 'Con aderezo extra', help: 'Permite agregar aderezos extra (+$15 c/u).', build: () => [aderezoExtra] },
];

export const getProduct = (id: string): Product | undefined => PRODUCTS_BY_ID[id];

export const productsByCategory = (categoryId: string): Product[] =>
  PRODUCTS.filter((p) => p.categoryId === categoryId);

/**
 * Texto de ayuda del campo "comentarios" de cada producto.
 * Nada del menú lleva cebolla, así que no se sugiere "sin cebolla" en ningún lado.
 */
export function noteHintFor(product: Product): string {
  switch (product.categoryId) {
    case 'burgers':
    case 'gourmet':
      return 'Ej.: sin tomate, aderezo aparte, término de la carne…';
    case 'alitas':
      return 'Ej.: bien doradas, salsa aparte…';
    case 'snacks':
      return 'Ej.: bien doradas, aderezo aparte…';
    default:
      return 'Escríbelo aquí…';
  }
}
