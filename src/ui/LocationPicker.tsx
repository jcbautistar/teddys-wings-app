import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { deliveryMessage } from '@/core/checkout';
import { AUTO_BRANCH_KM, MAP_TILES_ENV } from '@/core/config';
import { checkDelivery, distanceKm } from '@/core/delivery';
import { cleanPoint, mapTiles, PIN_ZOOM } from '@/core/maps';
import type { LatLng } from '@/core/types';
import { useBranch } from '@/state/branch';
import { geocodeAddress, getCurrentPoint, getPointIfAllowed } from '@/state/location';
import { Button } from '@/ui/components';
import MapPin from '@/ui/dom/MapPin';
import { colors, font, radius, space } from '@/ui/theme';

const TILES = mapTiles(MAP_TILES_ENV);

type Props = {
  visible: boolean;
  /** Pin que ya había marcado (si vuelve a abrir el mapa). */
  initial: LatLng | null;
  /** "Calle, colonia" que escribió: en el teléfono se usa para empezar cerca de su casa. */
  addressHint?: string;
  onClose: () => void;
  onConfirm: (point: LatLng) => void;
};

/**
 * Pantalla completa para marcar la ubicación exacta de entrega. El pin queda fijo al centro y se mueve el mapa; abajo se ve al
 * instante si ese punto cae dentro de la zona de envío gratis.
 */
export function LocationPicker(props: Props) {
  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={props.onClose} statusBarTranslucent>
      {props.visible ? <PickerBody {...props} /> : null}
    </Modal>
  );
}

function PickerBody({ initial, addressHint, onClose, onConfirm }: Props) {
  const { branch } = useBranch();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const zone = { lat: branch.delivery.center.lat, lng: branch.delivery.center.lng, radiusKm: branch.delivery.radiusKm };
  const start = initial ?? branch.delivery.center;

  const [center, setCenter] = useState<LatLng>(start);
  const [recenterKey, setRecenterKey] = useState(0);
  const [point, setPoint] = useState<LatLng>(start);
  // Hasta que el cliente mueve el mapa (o usa su ubicación) el pin sigue en el centro de la sucursal: no es una elección suya.
  const [placed, setPlaced] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const touched = useRef(false);

  const goTo = useCallback((p: LatLng) => {
    setCenter(p);
    setPoint(p);
    setPlaced(true);
    setRecenterKey((k) => k + 1);
  }, []);

  // Sin pin previo, intenta empezar cerca de su casa: dirección escrita (teléfono) o ubicación si ya dio permiso.
  useEffect(() => {
    if (initial) return;
    let alive = true;
    void (async () => {
      let p: LatLng | null = null;
      if (addressHint) {
        const g = await geocodeAddress(addressHint);
        if (g.point && distanceKm(g.point, branch.delivery.center) <= AUTO_BRANCH_KM) p = g.point;
      }
      if (!p) {
        const r = await getPointIfAllowed();
        if (r?.point && distanceKm(r.point, branch.delivery.center) <= AUTO_BRANCH_KM) p = r.point;
      }
      if (alive && p && !touched.current) goTo(p);
    })();
    return () => {
      alive = false;
    };
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMove = useCallback(async (lat: number, lng: number, byUser: boolean) => {
    if (byUser) {
      touched.current = true;
      setPlaced(true);
    }
    const p = cleanPoint({ lat, lng });
    if (p) setPoint(p);
  }, []);

  const useMyLocation = async () => {
    setBusy(true);
    setGpsError(null);
    const r = await getCurrentPoint();
    setBusy(false);
    if (r.point) {
      touched.current = true;
      goTo(r.point);
    } else {
      setGpsError(r.error);
    }
  };

  const check = placed ? checkDelivery(point, branch.delivery.center, branch.delivery.radiusKm) : null;
  // Alto del mapa: todo lo demás (título, instrucciones y panel de abajo) ocupa unos 330 px.
  const mapHeight = Math.max(260, height - insets.top - insets.bottom - 330);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar el mapa" hitSlop={12} style={styles.close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        <Text style={styles.title}>Marca tu ubicación</Text>
      </View>
      <Text style={styles.help}>Mueve el mapa hasta que el pin quede justo en la puerta de tu casa. Así tu repartidor llega directo.</Text>

      <View style={{ height: mapHeight, width: '100%' }} testID="map-area">
        <MapPin
          center={center}
          recenterKey={recenterKey}
          zoom={PIN_ZOOM.initial}
          minZoom={PIN_ZOOM.min}
          maxZoom={PIN_ZOOM.max}
          tileUrl={TILES.url}
          attribution={TILES.attribution}
          zone={zone}
          onMove={onMove}
          dom={{ style: { width: '100%', height: mapHeight }, scrollEnabled: false, bounces: false, overScrollMode: 'never' }}
        />
      </View>

      <View style={[styles.panel, { paddingBottom: insets.bottom + space.md }]}>
        {check ? (
          <View style={[styles.result, check.mode === 'free_delivery' ? styles.ok : styles.bad]} testID="pin-result">
            <Text style={[styles.resultText, { color: check.mode === 'free_delivery' ? colors.success : colors.danger }]}>
              {deliveryMessage(check, branch.delivery.radiusKm)}
            </Text>
          </View>
        ) : (
          <Text style={styles.hint}>Mueve el mapa o toca «Mi ubicación».</Text>
        )}
        {gpsError ? <Text style={styles.gpsError}>{gpsError}</Text> : null}
        <View style={{ height: space.sm }} />
        <Button label={busy ? 'Buscando tu ubicación…' : '📍 Mi ubicación'} variant="ghost" onPress={useMyLocation} disabled={busy} />
        <View style={{ height: space.sm }} />
        <Button label="Confirmar esta ubicación" onPress={() => onConfirm(point)} disabled={!placed} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -space.sm },
  closeText: { fontSize: 22, color: colors.brown, fontWeight: '700' },
  title: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginLeft: space.xs },
  help: { fontSize: font.small + 1, color: colors.textSoft, paddingHorizontal: space.lg, paddingBottom: space.sm, lineHeight: 20 },
  panel: { paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.paper, borderTopWidth: 1, borderTopColor: colors.cream },
  result: { borderRadius: radius.md, padding: space.md, borderWidth: 1 },
  ok: { backgroundColor: '#EEF6EE', borderColor: '#BFDDBF' },
  bad: { backgroundColor: '#FBEDEC', borderColor: '#EBC3C0' },
  resultText: { fontSize: font.body - 1, fontWeight: '700', lineHeight: 22 },
  hint: { fontSize: font.body - 1, color: colors.textSoft, textAlign: 'center', paddingVertical: space.sm },
  gpsError: { color: colors.danger, fontSize: font.small, fontWeight: '600', marginTop: space.sm, lineHeight: 20 },
});
