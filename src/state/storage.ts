import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Lee JSON guardado; si no existe o está dañado, regresa el valor inicial. */
export async function loadJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function saveJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Modo de prueba: si no se puede guardar, la app sigue funcionando.
  }
}

/** Borra del teléfono todo lo que se guardó de una cuenta (las llaves terminan en `:<id de la cuenta>`). */
export async function clearUserData(userId: string): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mine = keys.filter((k) => k.endsWith(`:${userId}`));
    if (mine.length > 0) await AsyncStorage.multiRemove(mine);
  } catch {
    // si no se puede, no pasa nada: la cuenta ya no existe en el servidor
  }
}

/**
 * Estado que se guarda en el teléfono. Si cambia la llave (por ejemplo otro
 * usuario) carga lo de esa llave y nunca mezcla datos entre llaves.
 */
export function usePersistedState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const initialRef = useRef(initial);

  useEffect(() => {
    let cancelled = false;
    loadJSON<T>(key, initialRef.current).then((v) => {
      if (cancelled) return;
      setValue(v);
      setLoadedKey(key);
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const ready = loadedKey === key;

  useEffect(() => {
    if (ready) void saveJSON(key, value);
  }, [key, value, ready]);

  const set = useCallback((next: T | ((prev: T) => T)) => setValue(next), []);
  return [value, set, ready] as const;
}
