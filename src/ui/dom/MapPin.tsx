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

const BROWN = '#483725';

/** Mapa con tonos cálidos (se filtran los mosaicos de OpenStreetMap), controles redondos y marcador pulsante de la sucursal. */
const CSS = `
.tw-map .leaflet-tile-pane{filter:sepia(.32) saturate(.78) brightness(1.04) contrast(.94)}
.tw-map{font-family:system-ui,sans-serif}
.tw-zoom{width:44px;height:44px;border-radius:22px;border:1px solid #CAC7B8;background:rgba(248,247,242,.96);color:#483725;font:700 24px/1 system-ui,sans-serif;box-shadow:0 2px 8px rgba(72,55,37,.25);cursor:pointer;padding:0}
.tw-zoom:active{transform:scale(.92)}
.tw-branch{position:relative;width:34px;height:34px}
.tw-dot{position:absolute;inset:3px;border-radius:50%;background:#483725;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(72,55,37,.4)}
.tw-pulse{position:absolute;inset:0;border-radius:50%;background:rgba(236,192,119,.55);animation:twpulse 2s ease-out infinite}
@keyframes twpulse{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.9);opacity:0}}
.tw-drop{animation:twdrop 420ms cubic-bezier(.3,1.6,.5,1)}
@keyframes twdrop{0%{transform:translateY(-14px) scale(1.06)}55%{transform:translateY(2px) scale(.97,1.04)}100%{transform:none}}
@media (prefers-reduced-motion: reduce){.tw-pulse,.tw-drop{animation:none}}
`;

export default function MapPin({ center, recenterKey, zoom, minZoom, maxZoom, tileUrl, attribution, zone, onMove }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const moveCb = useRef(onMove);
  const userMoving = useRef(false);
  const [lifted, setLifted] = useState(false);
  const [dropKey, setDropKey] = useState(0);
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
      const m = L.map(el, { center: [center.lat, center.lng], zoom, minZoom, maxZoom, zoomControl: false, attributionControl: true });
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
          icon: L.divIcon({
            className: '',
            html: '<div class="tw-branch"><span class="tw-pulse"></span><span class="tw-dot"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3.5a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 1-3-1.2l-6.4 6.4a2 2 0 1 1-2.8-2.8l6.4-6.4A4.5 4.5 0 0 1 15.5 3.5z"/></svg></span></div>',
            iconSize: [34, 34],
            iconAnchor: [17, 17],
          }),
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
        setDropKey((k) => k + 1);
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

  const zoomBy = (d: number) => map.current?.setZoom((map.current?.getZoom() ?? zoom) + d);
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 240, background: '#EDE6D6' }}>
      <style>{CSS}</style>
      <div ref={host} className="tw-map" style={{ position: 'absolute', inset: 0 }} />
      <div style={{ position: 'absolute', right: 12, bottom: 28, zIndex: 1000, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" className="tw-zoom" aria-label="Acercar" onClick={() => zoomBy(1)}>+</button>
        <button type="button" className="tw-zoom" aria-label="Alejar" onClick={() => zoomBy(-1)}>−</button>
      </div>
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
          key={dropKey}
          className={lifted ? '' : dropKey > 0 ? 'tw-drop' : ''}
          width="46"
          height="58"
          viewBox="0 0 46 58"
          style={{ position: 'absolute', left: -23, top: -58, transform: lifted ? 'translateY(-14px) scale(1.06)' : 'none', transformOrigin: '50% 100%', transition: 'transform 140ms ease-out', filter: 'drop-shadow(0 4px 4px rgba(72,55,37,.4))' }}
        >
          <path d="M23 56C23 56 4 34 4 21a19 19 0 0 1 38 0c0 13-19 35-19 35z" fill="#483725" stroke="#fff" strokeWidth="3" />
          <circle cx="23" cy="21" r="11" fill="#ECC077" />
          <g transform="translate(14.5 12.5) scale(0.7)" fill="none" stroke="#483725" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15.5 3.5a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 1-3-1.2l-6.4 6.4a2 2 0 1 1-2.8-2.8l6.4-6.4A4.5 4.5 0 0 1 15.5 3.5z" />
          </g>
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
            transform: lifted ? 'scale(1.7)' : 'none',
            opacity: lifted ? 0.6 : 1,
            transition: 'transform 140ms ease-out, opacity 140ms',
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
