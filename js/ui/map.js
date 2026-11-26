// Mappe Leaflet (L arriva da cdnjs come script classico).
import { CONFIG } from '../config.js';
import { ZONES, sectorPolygon } from '../zone.js';
import { cellCenter } from '../logic.js';

export const SEAT_COLORS = { s1: '#c1121f', s2: '#1d6fd1', s3: '#1a7a42', s4: '#8e44ad' };

function base(container) {
  const map = L.map(container, { scrollWheelZoom: false, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const t = setTimeout(() => map.invalidateSize({ animate: false }), 50);
  map.on('unload', () => clearTimeout(t)); // evita errori se la mappa viene tolta prima dei 50 ms
  return map;
}

const numIcon = (n, color) => L.divIcon({
  className: '',
  html: `<span class="pin" style="background:${color}">${n}</span>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

function stopMarkers(map, stops, color) {
  return stops.map((s, i) => L.marker([s.lat, s.lng], { icon: numIcon(i + 1, color), title: s.name })
    .bindPopup(`<strong>${esc(s.time || '')} ${esc(s.name)}</strong>`).addTo(map));
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Mappa della fetta: settore, fascia urbana, eventuale area del passaggio di consegne, "porta" e tappe
export function zoneMap(container, zone, { handoff, gate, stops = [] } = {}) {
  const map = base(container);
  const z = ZONES[zone];
  const poly = L.polygon(sectorPolygon(zone), { color: z.color, weight: 2, fillOpacity: 0.15 }).addTo(map);
  L.circle([CONFIG.center.lat, CONFIG.center.lng], { radius: CONFIG.urbanKm * 1000, color: '#666', weight: 1, fillOpacity: 0.2 })
    .bindTooltip('Tirana, fascia urbana (va bene per tutti)').addTo(map);
  if (handoff) {
    const c = cellCenter(handoff);
    L.rectangle([[c.lat - 0.025, c.lng - 0.025], [c.lat + 0.025, c.lng + 0.025]], { color: '#c1121f', weight: 2, fillOpacity: 0.25 })
      .bindTooltip(`L'auto ti aspetta qui intorno (${handoff.label})`).addTo(map);
  }
  if (gate) L.circleMarker([gate.lat, gate.lng], { radius: 8, color: '#000', fillColor: '#ffd23f', fillOpacity: 1 })
    .bindTooltip('"Porta" della fetta del turno B').addTo(map);
  stopMarkers(map, stops, z.color);
  map.fitBounds(poly.getBounds(), { padding: [10, 10], animate: false });
  return map;
}

// Mappa degli itinerari: items = [{ label, color, stops }]
export function routesMap(container, items) {
  const map = base(container);
  const pts = [[CONFIG.center.lat, CONFIG.center.lng]];
  for (const it of items) {
    if (!it.stops.length) continue;
    const line = it.stops.map((s) => [s.lat, s.lng]);
    L.polyline(line, { color: it.color, weight: 4, opacity: 0.85 }).bindTooltip(it.label).addTo(map);
    stopMarkers(map, it.stops, it.color);
    pts.push(...line);
  }
  map.fitBounds(L.latLngBounds(pts), { padding: [20, 20], animate: false });
  return map;
}
