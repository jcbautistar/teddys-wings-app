'use dom';

/**
 * Mapa del seguimiento: la sucursal, la casa del cliente, la ruta curva (continua en café lo recorrido, punteada en miel lo que
 * falta) y el repartidor, que se mueve suavemente. Es un componente DOM de Expo (en iOS/Android corre dentro de un WebView).
 */
import 'leaflet/dist/leaflet.css';

import type * as Leaflet from 'leaflet';
import { useEffect, useRef } from 'react';

type Pt = { lat: number; lng: number };
type Props = {
  curve: Pt[];
  /** Avance del repartidor sobre la ruta (0 a 1). */
  t: number;
  showCourier: boolean;
  tileUrl: string;
  attribution: string;
  dom?: import('expo/dom').DOMProps;
};

const BROWN = '#483725';
const HONEY = '#C39C65';

function at(curve: Pt[], t: number): Pt {
  const f = Math.min(1, Math.max(0, t)) * (curve.length - 1);
  const i = Math.min(curve.length - 2, Math.floor(f));
  const k = f - i;
  return { lat: curve[i].lat + (curve[i + 1].lat - curve[i].lat) * k, lng: curve[i].lng + (curve[i + 1].lng - curve[i].lng) * k };
}

export default function TrackMap({ curve, t, showCourier, tileUrl, attribution }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const state = useRef<{ L: typeof Leaflet; map: Leaflet.Map; done: Leaflet.Polyline; todo: Leaflet.Polyline; courier: Leaflet.Marker | null } | null>(null);
  const latest = useRef({ curve, t, showCourier });
  latest.current = { curve, t, showCourier };

  const draw = () => {
    const s = state.current;
    if (!s) return;
    const { curve: c, t: tt, showCourier: show } = latest.current;
    if (c.length < 2) return;
    const split = Math.max(1, Math.round(tt * (c.length - 1)));
    const here = at(c, tt);
    s.done.setLatLngs([...c.slice(0, split), [here.lat, here.lng]].map((p) => (Array.isArray(p) ? p : [p.lat, p.lng])) as Leaflet.LatLngTuple[]);
    s.todo.setLatLngs([[here.lat, here.lng] as Leaflet.LatLngTuple, ...c.slice(split).map((p) => [p.lat, p.lng] as Leaflet.LatLngTuple)]);
    if (show) {
      if (!s.courier) {
        s.courier = s.L.marker([here.lat, here.lng], {
          interactive: false,
          keyboard: false,
          zIndexOffset: 1000,
          icon: s.L.divIcon({
            className: 'tw-courier',
            html: '<div class="tw-courier-dot"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg></div>',
            iconSize: [38, 38],
            iconAnchor: [19, 19],
          }),
        }).addTo(s.map);
      } else s.courier.setLatLng([here.lat, here.lng]);
    } else if (s.courier) {
      s.courier.remove();
      s.courier = null;
    }
  };

  useEffect(() => {
    if (!process.env.EXPO_DOM_HOST_OS) return;
    document.documentElement.style.height = '100%';
    document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#EDE6D6';
    const root = document.getElementById('root');
    if (root) root.style.height = '100%';
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el || curve.length < 2) return;
    let cancelled = false;
    let cleanup = () => {};
    void import('leaflet').then((mod) => {
      if (cancelled) return;
      const L = mod.default ?? mod;
      const map = L.map(el, { zoomControl: false, attributionControl: true, dragging: true, scrollWheelZoom: false, zoomSnap: 0.25 });
      L.tileLayer(tileUrl, { attribution, maxZoom: 19 }).addTo(map);
      const first = curve[0];
      const last = curve[curve.length - 1];
      const todo = L.polyline([], { color: HONEY, weight: 5, opacity: 0.95, dashArray: '2 10', lineCap: 'round' }).addTo(map);
      const done = L.polyline([], { color: BROWN, weight: 5, opacity: 0.95, lineCap: 'round' }).addTo(map);
      L.marker([first.lat, first.lng], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: '', html: '<div class="tw-branch"><span class="tw-pulse"></span><span class="tw-dot"></span></div>', iconSize: [34, 34], iconAnchor: [17, 17] }),
      }).addTo(map);
      L.marker([last.lat, last.lng], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: '',
          html: '<svg width="40" height="50" viewBox="0 0 46 58" style="filter:drop-shadow(0 3px 3px rgba(72,55,37,.4))"><path d="M23 56C23 56 4 34 4 21a19 19 0 0 1 38 0c0 13-19 35-19 35z" fill="#B3261E" stroke="#fff" stroke-width="3"/><circle cx="23" cy="21" r="8" fill="#fff"/></svg>',
          iconSize: [40, 50],
          iconAnchor: [20, 48],
        }),
      }).addTo(map);
      map.fitBounds(L.latLngBounds(curve.map((p) => [p.lat, p.lng] as Leaflet.LatLngTuple)), { padding: [34, 34], animate: false });
      state.current = { L, map, done, todo, courier: null };
      draw();
      const ro = new ResizeObserver(() => {
        map.invalidateSize();
        map.fitBounds(L.latLngBounds(curve.map((p) => [p.lat, p.lng] as Leaflet.LatLngTuple)), { padding: [34, 34], animate: false });
      });
      ro.observe(el);
      cleanup = () => {
        ro.disconnect();
        map.remove();
        state.current = null;
      };
    });
    return () => {
      cancelled = true;
      cleanup();
    };
    // La ruta (sucursal → casa) no cambia mientras el pedido está abierto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curve.length, curve[0]?.lat, curve[0]?.lng, curve[curve.length - 1]?.lat, curve[curve.length - 1]?.lng]);

  useEffect(draw, [t, showCourier]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 200, background: '#EDE6D6' }}>
      <style>{CSS}</style>
      <div ref={host} className="tw-map" style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}

const CSS = `
.tw-map .leaflet-tile-pane{filter:sepia(.32) saturate(.78) brightness(1.04) contrast(.94)}
.tw-branch{position:relative;width:34px;height:34px}
.tw-dot{position:absolute;inset:7px;border-radius:50%;background:#483725;border:2px solid #fff;box-shadow:0 2px 6px rgba(72,55,37,.4)}
.tw-pulse{position:absolute;inset:0;border-radius:50%;background:rgba(236,192,119,.55);animation:twpulse 2s ease-out infinite}
@keyframes twpulse{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.9);opacity:0}}
.tw-courier{transition:transform 1.2s linear}
.tw-courier-dot{width:38px;height:38px;border-radius:50%;background:#483725;border:3px solid #ECC077;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(72,55,37,.45)}
@media (prefers-reduced-motion: reduce){.tw-pulse{animation:none}}
`;
