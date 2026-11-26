// Orologio dell'app. In demo, ?now=ISO sposta l'orologio (poi continua a scorrere).
import { DEMO } from './config.js';

let offset = 0;
if (DEMO && typeof location !== 'undefined') {
  const p = new URLSearchParams(location.search).get('now');
  const t = p ? Date.parse(p) : NaN;
  if (!Number.isNaN(t)) offset = t - Date.now();
}

export function now() {
  return new Date(Date.now() + offset);
}
