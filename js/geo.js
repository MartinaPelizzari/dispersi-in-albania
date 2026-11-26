// Geocodifica (Nominatim) e tempi di guida (OSRM). Servizi pubblici "best effort":
// coda a 1 richiesta al secondo, cache in localStorage, fallback stimato per la guida.
import { haversine } from './zone.js';

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OSRM = 'https://router.project-osrm.org';
const CACHE = 'dispersi:geo:';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let chain = Promise.resolve();
let lastCall = 0;
function queued(fn) {
  const run = chain.then(async () => {
    const wait = Math.max(0, lastCall + 1100 - Date.now());
    if (wait) await sleep(wait);
    lastCall = Date.now();
    return fn();
  });
  chain = run.catch(() => {});
  return run;
}

const cacheGet = (k) => { try { const v = localStorage.getItem(CACHE + k); return v ? JSON.parse(v) : null; } catch { return null; } };
const cacheSet = (k, v) => { try { localStorage.setItem(CACHE + k, JSON.stringify(v)); } catch { /* quota o privacy: si prosegue senza cache */ } };

async function getJson(url, timeoutMs = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Cerca un luogo in Albania e dintorni. -> [{ name, display, lat, lng }]
export async function search(q) {
  const key = 's:' + q.trim().toLowerCase();
  const hit = cacheGet(key);
  if (hit) return hit;
  const url = `${NOMINATIM}/search?format=jsonv2&limit=5&addressdetails=0&accept-language=it&countrycodes=al,mk,me,xk`
    + `&viewbox=18.8,42.5,21,40.5&q=${encodeURIComponent(q)}`;
  const rows = await queued(() => getJson(url));
  const out = rows.map((r) => ({
    name: r.name || r.display_name.split(',')[0],
    display: r.display_name.split(',').slice(0, 3).join(',').trim(),
    lat: Number(r.lat),
    lng: Number(r.lon),
  }));
  cacheSet(key, out);
  return out;
}

// Etichetta a livello di regione per il passaggio di consegne (max 40 caratteri)
export async function reverseLabel(lat, lng) {
  const key = `r:${lat.toFixed(2)},${lng.toFixed(2)}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  try {
    const url = `${NOMINATIM}/reverse?format=jsonv2&zoom=8&accept-language=it&lat=${lat}&lon=${lng}`;
    const r = await queued(() => getJson(url));
    const a = r.address || {};
    const label = (a.county || a.state || a.region || r.name || 'Albania').slice(0, 40);
    cacheSet(key, label);
    return label;
  } catch {
    return 'Albania';
  }
}

// Guida da a a b. -> { km, min, approx }
export async function drive(a, b) {
  try {
    const url = `${OSRM}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`;
    const r = await getJson(url, 6000);
    const route = r.routes?.[0];
    if (!route) throw new Error('nessun percorso');
    return { km: route.distance / 1000, min: route.duration / 60, approx: false };
  } catch {
    const km = haversine(a, b) * 1.4;
    return { km, min: (km / 55) * 60, approx: true };
  }
}
