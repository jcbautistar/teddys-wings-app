import { StyleSheet as RNStyleSheet } from 'react-native';

/**
 * Colores de la marca (modo claro). En los estilos se escriben siempre estos; en modo oscuro se traducen solos según se
 * usen como letra, fondo o borde (el café es letra en un título y fondo en un botón, así que no basta con cambiar el valor).
 */
export const colors = {
  brown: '#483725',
  brownMid: '#5A442F',
  cocoa: '#463930',
  cream: '#E4DCC7',
  paper: '#F8F7F2',
  honey: '#ECC077',
  tan: '#C39C65',
  greige: '#CAC7B8',
  white: '#FFFFFF',
  text: '#2B2118',
  textSoft: '#6B5E50',
  danger: '#B3261E',
  success: '#2E7D32',
  /** Letra o ícono sobre miel (o sobre una foto blanca): café en los dos modos. */
  onHoney: '#483726',
  /** Fondo de las fotos de producto: blanco en los dos modos. */
  photo: '#FFFFFE',
  placeholder: '#9A8F80',
  okSoft: '#EEF6EE',
  warnSoft: '#FFF1CC',
  dangerSoft: '#FBEDEC',
  warn: '#8A5A00',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 10, md: 14, lg: 20, pill: 999 };
/** Tamaños pensados para que se lea bien a cualquier edad. */
export const font = { small: 14, body: 17, h3: 19, h2: 24, h1: 30 };
export const TOUCH = 52;

// ───────── Modo oscuro: el fondo es el café de la marca, no negro.

type Use = 'ink' | 'surface' | 'line';
const DARK: Record<Use, Record<string, string>> = {
  ink: {
    '#483725': '#F6EBD3', '#5a442f': '#EBDCBD', '#463930': '#F6EBD3', '#2b2118': '#FFFAEF', '#6b5e50': '#DCCEB8',
    '#b3261e': '#FFB4A9', '#2e7d32': '#A9E0A8', '#c39c65': '#E6C28D', '#cac7b8': '#A08C73', '#8a5a00': '#F5CE86', '#9a8f80': '#BDAC94',
  },
  surface: {
    '#f8f7f2': '#483725', '#ffffff': '#58442F', '#e4dcc7': '#6C563D', '#483725': '#2A1E13', '#5a442f': '#33261A', '#463930': '#2A1E13',
    '#cac7b8': '#6E5F4C', '#eef6ee': '#3F4B33', '#fff6e0': '#664B2A', '#fff1cc': '#664B2A', '#fbf8ef': '#6C563D', '#fbedec': '#653A30',
    '#eef3f8': '#3D4853', '#ede6d6': '#58442F', 'rgba(248,247,242,0.94)': 'rgba(58,44,29,0.96)',
  },
  line: {
    '#e4dcc7': '#6F5A41', '#cac7b8': '#8E785C', '#483725': '#EBDCBD', '#5a442f': '#EBDCBD', '#ede6d6': '#6F5A41', '#bfddbf': '#74906A',
    '#ebc3c0': '#A3655A', '#e7b9b5': '#A3655A', '#c7d6e6': '#6B7F91', '#b3261e': '#FFB4A9', '#2e7d32': '#A9E0A8', '#f8f7f2': '#483725',
  },
};
const USE: Record<string, Use> = {
  color: 'ink', tintColor: 'ink', textDecorationColor: 'ink', backgroundColor: 'surface',
  borderColor: 'line', borderTopColor: 'line', borderBottomColor: 'line', borderLeftColor: 'line', borderRightColor: 'line',
};

let dark = false;
export const isDark = () => dark;
/** Lo llama solo `useTheme`; después hay que volver a dibujar las pantallas. */
export function setDark(on: boolean) {
  dark = on;
}

const translate = (use: Use, c: string) => (dark ? (DARK[use][c.toLowerCase()] ?? c) : c);

type Palette = typeof colors;
const palette = (use: Use): Palette =>
  new Proxy(colors, { get: (t, k) => (typeof k === 'string' && k in t ? translate(use, t[k as keyof Palette]) : undefined) });
/** Colores para usar fuera de `StyleSheet.create`: letra e íconos, fondos y bordes. Se leen al dibujar, nunca en una constante del archivo. */
export const ink = palette('ink');
export const surface = palette('surface');
export const line = palette('line');

function toDark(defs: Record<string, Record<string, unknown>>) {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [name, style] of Object.entries(defs)) {
    out[name] = Object.fromEntries(
      Object.entries(style).map(([k, v]) => [k, USE[k] && typeof v === 'string' ? (DARK[USE[k]][v.toLowerCase()] ?? v) : v]),
    );
  }
  return out;
}

/** Igual que el de React Native, pero cada estilo sale en claro u oscuro según el tema del teléfono. */
const create = ((defs: Record<string, Record<string, unknown>>) => {
  const light = RNStyleSheet.create(defs as never) as Record<string, unknown>;
  let night: Record<string, unknown> | undefined;
  return new Proxy(light, {
    get: (t, k) => (dark ? (night ??= RNStyleSheet.create(toDark(defs) as never) as Record<string, unknown>)[k as string] : t[k as string]),
  });
}) as unknown as typeof RNStyleSheet.create;

export const StyleSheet = { create, absoluteFill: RNStyleSheet.absoluteFill, hairlineWidth: RNStyleSheet.hairlineWidth, flatten: RNStyleSheet.flatten };
