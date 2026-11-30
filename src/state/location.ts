import * as Location from 'expo-location';
import { Platform } from 'react-native';

import type { LatLng } from '@/core/types';

export type PointResult = { point: LatLng; error?: undefined } | { point?: undefined; error: string };

/**
 * Ubicación actual SOLO si el permiso ya estaba dado (no muestra ningún aviso al cliente).
 * Sirve para volver a elegir la sucursal más cercana en silencio cada vez que abre la app.
 */
export async function getPointIfAllowed(): Promise<PointResult | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    return await getCurrentPoint();
  } catch {
    return null;
  }
}

/** Pide permiso y regresa la ubicación actual del teléfono. */
export async function getCurrentPoint(): Promise<PointResult> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      return {
        error:
          'No pudimos usar tu ubicación porque el permiso está desactivado. Actívalo en los ajustes del teléfono o escribe tu dirección.',
      };
    }
    // En web, expo-location reutiliza la última ubicación si no se pide `maximumAge: 0`.
    const options = { accuracy: Location.Accuracy.Balanced, maximumAge: 0 } as Location.LocationOptions;
    const pos = await Location.getCurrentPositionAsync(options);
    return { point: { lat: pos.coords.latitude, lng: pos.coords.longitude } };
  } catch {
    return { error: 'No pudimos obtener tu ubicación. Revisa que el GPS esté encendido o escribe tu dirección.' };
  }
}

/**
 * Convierte una dirección escrita en coordenadas con el buscador del teléfono.
 * Es una aproximación: en colonias pequeñas puede errar unos cientos de metros.
 */
export async function geocodeAddress(query: string): Promise<PointResult> {
  if (Platform.OS === 'web') {
    return { error: 'En la versión web de prueba no se puede verificar la dirección escrita. Usa tu ubicación actual.' };
  }
  try {
    const found = await Location.geocodeAsync(query);
    if (!found.length) {
      return { error: 'No encontramos esa dirección. Revisa la calle y la colonia, o usa tu ubicación actual.' };
    }
    return { point: { lat: found[0].latitude, lng: found[0].longitude } };
  } catch {
    return { error: 'No pudimos verificar la dirección ahora. Usa tu ubicación actual.' };
  }
}
