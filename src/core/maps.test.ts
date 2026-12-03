import { describe, expect, it } from 'vitest';

import { checkDelivery } from './delivery';
import { cleanPoint, formatCoords, mapsDirectionsUrl, mapsPlaceUrl, mapTiles, normalizeLng, wazeUrl } from './maps';

const casa = { lat: 19.17940123456, lng: -99.60003987654 };

describe('enlaces para llegar', () => {
  it('Google Maps con la ruta al punto exacto (sin llave)', () => {
    expect(mapsDirectionsUrl(casa)).toBe('https://www.google.com/maps/dir/?api=1&destination=19.179401,-99.60004&travelmode=driving');
    expect(mapsDirectionsUrl(casa)).not.toMatch(/key=/);
  });
  it('Google Maps mostrando el punto y Waze navegando', () => {
    expect(mapsPlaceUrl(casa)).toBe('https://www.google.com/maps/search/?api=1&query=19.179401,-99.60004');
    expect(wazeUrl(casa)).toBe('https://waze.com/ul?ll=19.179401,-99.60004&navigate=yes');
  });
  it('coordenadas legibles', () => {
    expect(formatCoords(casa)).toBe('19.17940, -99.60004');
  });
});

describe('punto del pin', () => {
  it('la longitud se normaliza si el mapa da la vuelta al mundo', () => {
    expect(normalizeLng(181)).toBeCloseTo(-179);
    expect(normalizeLng(-181)).toBeCloseTo(179);
    expect(normalizeLng(-99.6)).toBeCloseTo(-99.6);
    expect(normalizeLng(Number.NaN)).toBe(0);
  });
  it('redondea a 6 decimales y rechaza basura', () => {
    expect(cleanPoint(casa)).toEqual({ lat: 19.179401, lng: -99.60004 });
    expect(cleanPoint({ lat: Number.NaN, lng: 1 })).toBeNull();
    expect(cleanPoint({ lat: 95, lng: 1 })).toBeNull();
    expect(cleanPoint({ lat: 19.1, lng: Infinity })).toBeNull();
  });
  it('el punto redondeado sigue dando la misma zona de entrega', () => {
    const center = { lat: 19.1793996, lng: -99.600025 };
    const p = cleanPoint({ lat: 19.1851, lng: -99.6042 })!;
    expect(checkDelivery(p, center, 2).mode).toBe('free_delivery');
    expect(checkDelivery(cleanPoint({ lat: 19.25, lng: -99.6 })!, center, 2).mode).toBe('pickup_only');
  });
});

describe('mosaicos del mapa', () => {
  it('por omisión usa OpenStreetMap con su atribución', () => {
    const t = mapTiles();
    expect(t.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(t.attribution).toContain('OpenStreetMap');
  });
  it('acepta otro proveedor solo con https y con {z}/{x}/{y}', () => {
    expect(mapTiles({ url: 'https://api.maptiler.com/maps/streets/{z}/{x}/{y}.png?key=abc', attribution: '© MapTiler' }).url).toContain('maptiler');
    expect(mapTiles({ url: 'http://inseguro.example/{z}/{x}/{y}.png' }).url).toContain('openstreetmap');
    expect(mapTiles({ url: 'https://sin-plantilla.example/tile.png' }).url).toContain('openstreetmap');
  });
});
