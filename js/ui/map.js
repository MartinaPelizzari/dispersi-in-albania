// Mappe Leaflet (L arriva da cdnjs come script classico). Colori e forme: classi CSS (vedi css/style.css, sezione mappa).
import { CONFIG } from '../config.js';
import { sectorPolygon } from '../zone.js';
import { cellCenter } from '../logic.js';
import { icon } from './dom.js';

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

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const svgOf = (name) => icon(name, { size: 16 })?.outerHTML || '';

// Segnaposto: tonde numerate nel colore della fetta, oppure con icona (auto, Tirana)
const pinIcon = (inner, cls, zone) => L.divIcon({
  className: 'pin-icon',
  html: `<span class="pin ${cls} ${zone ? `z-${zone}` : ''}"><span class="pin-num">${inner}</span></span>`,
  iconSize: [32, 32],
  iconAnchor: [16, 38],
  popupAnchor: [0, -34],
});
const flatIcon = (name, cls) => L.divIcon({
  className: 'pin-icon', html: `<span class="pin ${cls}"><span class="pin-num">${svgOf(name)}</span></span>`, iconSize: [26, 26], iconAnchor: [13, 13],
});

function stopMarkers(map, stops, zone) {
  return stops.map((s, i) => L.marker([s.lat, s.lng], { icon: pinIcon(i + 1, '', zone), title: s.name })
    .bindPopup(`<span class="mono">${s.dur ? esc(s.dur) + ' min' : ''}</span> <strong>${esc(s.name)}</strong>`).addTo(map));
}

function home(map) {
  L.marker([CONFIG.center.lat, CONFIG.center.lng], { icon: flatIcon('House', 'pin--home'), keyboard: false })
    .bindTooltip('Tirana').addTo(map);
}

// Mappa della fetta: settore, fascia urbana, eventuale area dell'auto e tappe
export function zoneMap(container, zone, { handoff, stops = [] } = {}) {
  container.dataset.zone = zone;
  const map = base(container);
  const poly = L.polygon(sectorPolygon(zone), { className: `zone-sector z-${zone}` }).addTo(map);
  L.circle([CONFIG.center.lat, CONFIG.center.lng], { radius: CONFIG.urbanKm * 1000, className: 'urban-ring' })
    .bindTooltip('Tirana, fascia urbana (va bene per tutti)').addTo(map);
  home(map);
  if (handoff) {
    const c = cellCenter(handoff);
    L.rectangle([[c.lat - 0.025, c.lng - 0.025], [c.lat + 0.025, c.lng + 0.025]], { className: 'handoff-area' })
      .bindTooltip(`L'auto ti aspetta qui intorno (${handoff.label})`).addTo(map);
    L.marker([c.lat, c.lng], { icon: flatIcon('Car', 'pin--car') }).addTo(map);
  }
  stopMarkers(map, stops, zone);
  map.fitBounds(poly.getBounds(), { padding: [10, 10], animate: false });
  return map;
}

// Mappa degli itinerari: items = [{ label, zone, stops }]; il colore è quello della fetta
export function routesMap(container, items) {
  const map = base(container);
  const pts = [[CONFIG.center.lat, CONFIG.center.lng]];
  for (const it of items) {
    if (!it.stops.length) continue;
    const line = it.stops.map((s) => [s.lat, s.lng]);
    L.polyline(line, { className: 'route-casing' }).addTo(map);
    L.polyline(line, { className: `route-line z-${it.zone}` }).bindTooltip(it.label).addTo(map);
    stopMarkers(map, it.stops, it.zone);
    pts.push(...line);
  }
  home(map);
  map.fitBounds(L.latLngBounds(pts), { padding: [20, 20], animate: false });
  return map;
}
