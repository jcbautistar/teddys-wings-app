import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

/**
 * Lleva al cliente a la página de pago de Mercado Pago.
 *  - Web: en la misma pestaña (así Mercado Pago puede regresar a la app y no choca con el bloqueo de ventanas emergentes).
 *  - iOS / Android: ventana del sistema dentro de la app; al cerrarla, la app confirma el pago sola.
 */
export async function openCheckout(url: string): Promise<void> {
  if (Platform.OS === 'web') {
    window.location.assign(url);
    return;
  }
  await WebBrowser.openBrowserAsync(url);
}
