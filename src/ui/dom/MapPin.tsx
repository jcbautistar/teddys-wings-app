'use dom';

/**
 * Mapa donde el cliente marca su puerta: el pin queda fijo al centro y el cliente mueve el mapa por debajo (así es fácil de
 * afinar con el dedo). Es un componente DOM de Expo: en la web es una página normal y en iOS/Android corre dentro de un WebView.
 * Solo recibe datos simples; avisa la posición con `onMove` cuando termina de moverse.
 */
import 'leaflet/dist/leaflet.css';

import type * as Leaflet from 'leaflet';
import { useEffect, useRef, useState } from 'react';

type Props = {
  center: { lat: number; lng: number };
  /** Sube de número para mandar el mapa a `center` otra vez (por ejemplo después de "Mi ubicación"). */
  recenterKey: number;
  zoom: number;
  minZoom: number;
  maxZoom: number;
  tileUrl: string;
  attribution: string;
  /** Zona de entrega gratis (círculo) y sucursal. */
  zone?: { lat: number; lng: number; radiusKm: number } | null;
  /** `byUser`: lo movió el cliente (no fue un recentrado de la app). */
  onMove: (lat: number, lng: number, byUser: boolean) => Promise<void>;
  dom?: import('expo/dom').DOMProps;
};

const BROWN = '#4A2C1A';

export default function MapPin({ center, recenterKey, zoom, minZoom, maxZoom, tileUrl, attribution, zone, onMove }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const moveCb = useRef(onMove);
  const userMoving = useRef(false);
  const [lifted, setLifted] = useState(false);
  const [tileProblem, setTileProblem] = useState(false);
  moveCb.current = onMove;

  // Dentro del WebView de iOS/Android la página no trae márgenes ni alto: se los damos (en la web no se toca la página).
  useEffect(() => {
    if (!process.env.EXPO_DOM_HOST_OS) return;
    document.documentElement.style.height = '100%';
    document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#EDE6D6';
    const root = document.getElementById('root');
    if (root) root.style.height = '100%';
  }, []);

  // Se crea el mapa una sola vez. Leaflet toca `window` al cargarse, así que se importa aquí (solo en el cliente) y no al
  // generar las páginas estáticas de la web.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let cleanup = () => {};
    void import('leaflet').then((mod) => {
      if (cancelled) return;
      const L = mod.default ?? mod;
      const m = L.map(el, { center: [center.lat, center.lng], zoom, minZoom, maxZoom, zoomControl: true, attributionControl: true });
      map.current = m;
      let errors = 0;
      const tiles = L.tileLayer(tileUrl, { attribution, maxZoom, minZoom });
      tiles.on('tileerror', () => {
        errors += 1;
        if (errors >= 3) setTileProblem(true);
      });
      tiles.on('tileload', () => {
        errors = 0;
        setTileProblem(false);
      });
      tiles.addTo(m);

      if (zone) {
        L.circle([zone.lat, zone.lng], {
          radius: zone.radiusKm * 1000,
          color: BROWN,
          weight: 2,
          dashArray: '6 6',
          fillColor: '#E8A33D',
          fillOpacity: 0.1,
          interactive: false,
        }).addTo(m);
        L.marker([zone.lat, zone.lng], {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({ className: '', html: '<div style="font-size:26px;line-height:26px;text-shadow:0 1px 3px rgba(0,0,0,.35)">🍗</div>', iconSize: [26, 26], iconAnchor: [13, 13] }),
        }).addTo(m);
      }

      // ¿Lo movió el dedo/mouse o fue la app? Solo si empezó el toque dentro del mapa.
      const mark = () => {
        userMoving.current = true;
      };
      el.addEventListener('pointerdown', mark);
      el.addEventListener('wheel', mark, { passive: true });
      m.on('movestart', () => setLifted(true));
      m.on('moveend', () => {
        setLifted(false);
        const c = m.getCenter();
        const byUser = userMoving.current;
        userMoving.current = false;
        void moveCb.current(c.lat, c.lng, byUser);
      });
      const ro = new ResizeObserver(() => m.invalidateSize());
      ro.observe(el);
      void moveCb.current(center.lat, center.lng, false);
      cleanup = () => {
        ro.disconnect();
        el.removeEventListener('pointerdown', mark);
        el.removeEventListener('wheel', mark);
        m.remove();
        map.current = null;
      };
    });
    return () => {
      cancelled = true;
      cleanup();
    };
    // Solo al montar: después el mapa se maneja con `recenterKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || recenterKey === 0) return;
    m.setView([center.lat, center.lng], Math.max(m.getZoom(), zoom), { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterKey]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 240, background: '#EDE6D6' }}>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} />
      {/* Pin fijo al centro: la punta queda exactamente en el centro del mapa. */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 0,
          height: 0,
          zIndex: 1000,
          pointerEvents: 'none',
        }}
      >
        <svg
          width="44"
          height="56"
          viewBox="0 0 44 56"
          style={{ position: 'absolute', left: -22, top: -56, transform: lifted ? 'translateY(-10px)' : 'none', transition: 'transform 120ms ease-out', filter: 'drop-shadow(0 3px 3px rgba(0,0,0,.35))' }}
        >
          <path d="M22 54C22 54 4 33 4 20a18 18 0 0 1 36 0c0 13-18 34-18 34z" fill="#C8372D" stroke="#fff" strokeWidth="3" />
          <circle cx="22" cy="20" r="7" fill="#fff" />
        </svg>
        <div
          style={{
            position: 'absolute',
            left: -5,
            top: -2,
            width: 10,
            height: 4,
            borderRadius: '50%',
            background: 'rgba(0,0,0,.35)',
            transform: lifted ? 'scale(1.6)' : 'none',
            transition: 'transform 120ms ease-out',
          }}
        />
      </div>
      {tileProblem ? (
        <div
          role="alert"
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: 28,
            zIndex: 1000,
            background: '#FFF6E0',
            border: '1px solid #E8A33D',
            borderRadius: 10,
            padding: '8px 12px',
            font: '600 14px system-ui, sans-serif',
            color: BROWN,
            textAlign: 'center',
          }}
        >
          No se ve el mapa (revisa tu internet). Aun así puedes usar «Mi ubicación».
        </div>
      ) : null}
    </div>
  );
}
