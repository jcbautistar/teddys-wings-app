import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { Appearance, AppState, Platform } from 'react-native';

import { colors, setDark } from './theme';

type Theme = 'light' | 'dark';
const wanted = (): Theme => (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');

// En el teléfono se sabe desde el arranque. En web la página viene ya dibujada en claro: se cambia justo después de cargar.
const first: Theme = Platform.OS === 'web' ? 'light' : wanted();
setDark(first === 'dark');

/**
 * Sigue el tema del teléfono. Solo cambia con la app al frente: al mandarla al fondo, iOS alterna claro y oscuro un
 * instante (para la miniatura) y no queremos volver a dibujar todo ni perder lo que el cliente estaba escribiendo.
 */
export function useTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(first);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (Platform.OS !== 'web' && AppState.currentState !== 'active') return;
        const next = wanted();
        setDark(next === 'dark');
        setTheme(next);
      }, Platform.OS === 'web' ? 0 : 400);
    };
    sync();
    const a = Appearance.addChangeListener(sync);
    const b = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => {
      clearTimeout(timer);
      a.remove();
      b.remove();
    };
  }, []);

  useEffect(() => {
    const background = theme === 'dark' ? colors.brown : colors.paper;
    if (Platform.OS === 'web') document.body.style.backgroundColor = background;
    else void SystemUI.setBackgroundColorAsync(background).catch(() => {});
  }, [theme]);

  return theme;
}
