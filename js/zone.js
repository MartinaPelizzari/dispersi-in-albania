// Geometria delle fette attorno a Tirana. Funzioni pure.
import { CONFIG } from './config.js';

export const ZONES = {
  N: { key: 'N', name: 'Nord', center: 0, color: '#2a7de1' },
  E: { key: 'E', name: 'Est', center: 90, color: '#e08a00' },
  S: { key: 'S', name: 'Sud', center: 180, color: '#2e9e5b' },
  O: { key: 'O', name: 'Ovest', center: 270, color: '#c2410c' },
};

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Rilevamento iniziale da a verso b, 0-360 gradi (0 = nord, 90 = est)
export function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

// Punto a distanza km dal punto p, con rilevamento brg
export function destination(p, brg, km) {
  const d = km / R;
  const b = rad(brg);
  const lat1 = rad(p.lat);
  const lng1 = rad(p.lng);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lng: ((deg(lng2) + 540) % 360) - 180 };
}

// Scarto angolare in gradi (0-180) tra un rilevamento e il centro della fetta
export function delta(b, c) {
  return Math.abs(((b - c + 540) % 360) - 180);
}

function nearestOther(b, zone) {
  let best = null;
  for (const z of Object.values(ZONES)) {
    if (z.key === zone) continue;
    const d = delta(b, z.center);
    if (!best || d < best.d) best = { z, d };
  }
  return best.z;
}

// classify(punto, 'N'|'E'|'S'|'O') -> { ok, level: 'dentro'|'urbana'|'confine'|'fuori', msg }
export function classify(point, zone, cfg = CONFIG) {
  const z = ZONES[zone];
  const d = haversine(cfg.center, point);
  if (d < cfg.urbanKm) return { ok: true, level: 'urbana', msg: 'Fascia urbana di Tirana: va bene per tutti.', km: d };
  if (d > cfg.radiusKm) return { ok: false, level: 'fuori', msg: `Troppo lontano: ${Math.round(d)} km da Tirana, il massimo è ${cfg.radiusKm} km.`, km: d };
  const b = bearing(cfg.center, point);
  const dl = delta(b, z.center);
  if (dl <= 45) return { ok: true, level: 'dentro', msg: `Dentro la fetta ${z.name}.`, km: d, bearing: b };
  const over = dl - 45;
  // distanza dal bordo del settore: d*sin(angolo) finché l'angolo è sotto 90 gradi, altrimenti d
  const edgeKm = over <= 90 ? d * Math.sin(rad(over)) : d;
  if (over <= cfg.tolDeg || edgeKm <= cfg.tolKm) {
    const other = nearestOther(b, zone);
    return { ok: true, level: 'confine', msg: `Sul confine: a cavallo con la fetta ${other.name}. Accettata.`, km: d, bearing: b };
  }
  const other = nearestOther(b, zone);
  return { ok: false, level: 'fuori', msg: `Fuori fetta: questo posto è nella fetta ${other.name}, la tua è ${z.name}.`, km: d, bearing: b };
}

// Poligono della fetta (centro + arco ogni 2 gradi) come array di [lat, lng]
export function sectorPolygon(zone, cfg = CONFIG) {
  const c = ZONES[zone].center;
  const pts = [[cfg.center.lat, cfg.center.lng]];
  for (let a = c - 45; a <= c + 45; a += 2) {
    const p = destination(cfg.center, (a + 360) % 360, cfg.radiusKm);
    pts.push([p.lat, p.lng]);
  }
  return pts;
}

// "Porta" della fetta: punto sulla bisettrice a gateKm dal centro
export function gatePoint(zone, cfg = CONFIG) {
  return destination(cfg.center, ZONES[zone].center, cfg.gateKm);
}
