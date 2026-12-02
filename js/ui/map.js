// Mappe Leaflet: la libreria (script e CSS da cdnjs) si carica solo alla prima mappa. zoneMap e routesMap
// restituiscono subito un oggetto con remove() e invalidateSize(); la mappa compare appena Leaflet è pronto. Colori e forme: classi CSS (vedi css/style.css, sezione mappa).
import { CONFIG } from '../config.js';
import { sectorPolygon } from '../zone.js';
import { cellCenter } from '../logic.js';
import { icon } from './dom.js';

const LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet';
let L; // window.L dopo il caricamento
let loading;
function loadLeaflet() {
  if (globalThis.L) return Promise.resolve(globalThis.L);
  loading ||= new Promise((resolve, reject) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${LEAFLET}.min.css` }));
    const sc = Object.assign(document.createElement('script'), { src: `${LEAFLET}.min.js`, onload: () => resolve(globalThis.L), onerror: () => { loading = null; reject(new Error('Leaflet non raggiunto')); } });
    document.head.append(sc);
  });
  return loading;
}
// Rimanda il disegno finché Leaflet non c'è; remove() prima del caricamento annulla tutto.
function lazyMap(container, draw) {
  let map = null; let dead = false;
  container.classList.add('map--loading');
  loadLeaflet().then((lib) => {
    if (dead) return;
    L = lib; map = draw(); container.classList.remove('map--loading');
  }).catch(() => { container.textContent = 'Mappa non disponibile senza connessione.'; });
  return {
    remove() { dead = true; map?.remove(); map = null; },
    invalidateSize(o) { map?.invalidateSize(o); },
  };
}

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

// Casa: partenza del turno A e rientro, segnata su tutte le mappe
function home(map) {
  L.marker([CONFIG.home.lat, CONFIG.home.lng], { icon: flatIcon('House', 'pin--home'), keyboard: false, title: CONFIG.home.label })
    .bindTooltip(`${esc(CONFIG.home.label)} (partenza)`).addTo(map);
}

// Mappa della fetta: settore, fascia urbana, eventuale area dell'auto e tappe
export const zoneMap = (container, zone, opts) => lazyMap(container, () => drawZone(container, zone, opts));
function drawZone(container, zone, { handoff, stops = [] } = {}) {
  container.dataset.zone = zone;
  const map = base(container);
  const poly = L.polygon(sectorPolygon(zone), { className: `zone-sector z-${zone}` }).addTo(map);
  L.circle([CONFIG.center.lat, CONFIG.center.lng], { radius: CONFIG.urbanKm * 1000, className: 'urban-ring' })
    .bindTooltip('Tirana, fascia urbana (va bene per tutti)').addTo(map);
  home(map);
  if (handoff) {
    const c = cellCenter(handoff);
    L.rectangle([[c.lat - 0.025, c.lng - 0.025], [c.lat + 0.025, c.lng + 0.025]], { className: 'handoff-area' })
      .bindTooltip(`L'auto ti aspetta qui intorno (${esc(handoff.label)})`).addTo(map);
    L.marker([c.lat, c.lng], { icon: flatIcon('Car', 'pin--car') }).addTo(map);
  }
  stopMarkers(map, stops, zone);
  map.fitBounds(poly.getBounds(), { padding: [10, 10], animate: false });
  return map;
}

// Mappa degli itinerari: items = [{ label, zone, stops }]; il colore è quello della fetta
export const routesMap = (container, items) => lazyMap(container, () => drawRoutes(container, items));
function drawRoutes(container, items) {
  const map = base(container);
  const pts = [[CONFIG.home.lat, CONFIG.home.lng]];
  for (const it of items) {
    if (!it.stops.length) continue;
    const line = it.stops.map((s) => [s.lat, s.lng]);
    L.polyline(line, { className: 'route-casing' }).addTo(map);
    L.polyline(line, { className: `route-line z-${it.zone}` }).bindTooltip(esc(it.label)).addTo(map);
    stopMarkers(map, it.stops, it.zone);
    pts.push(...line);
  }
  home(map);
  map.fitBounds(L.latLngBounds(pts), { padding: [20, 20], animate: false });
  return map;
}

// Mappa della giornata a Tirana: casa, posti numerati nell'ordine del percorso (se c'è) e gli altri in grigio
export const tiranaMap = (container, places, route = []) => lazyMap(container, () => {
  const map = base(container);
  const pts = [[CONFIG.home.lat, CONFIG.home.lng]];
  const inRoute = new Set(route);
  places.forEach((p) => {
    if (inRoute.has(p)) return;
    L.circleMarker([p.lat, p.lng], { radius: 6, className: p.picked ? 'tirana-dot is-picked' : 'tirana-dot' }).bindTooltip(esc(p.name)).addTo(map);
    pts.push([p.lat, p.lng]);
  });
  if (route.length) {
    const line = [[CONFIG.home.lat, CONFIG.home.lng], ...route.map((p) => [p.lat, p.lng]), [CONFIG.home.lat, CONFIG.home.lng]];
    L.polyline(line, { className: 'route-casing' }).addTo(map);
    L.polyline(line, { className: 'route-line z-N' }).addTo(map);
    route.forEach((p, i) => { L.marker([p.lat, p.lng], { icon: pinIcon(i + 1, '', 'N'), title: p.name }).bindPopup(`<strong>${esc(p.name)}</strong>`).addTo(map); pts.push([p.lat, p.lng]); });
  }
  home(map);
  map.fitBounds(L.latLngBounds(pts), { padding: [20, 20], animate: false, maxZoom: 15 });
  return map;
});
