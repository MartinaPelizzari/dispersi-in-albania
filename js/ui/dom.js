// Piccoli aiuti per costruire il DOM senza innerHTML (i nomi inseriti dagli utenti restano testo).
import { fmtHM, tiranaMinutes } from '../logic.js';
import { ZONES } from '../zone.js';

export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'for') e.htmlFor = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (['value', 'checked', 'disabled', 'selected'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  const add = (x) => {
    if (x == null || x === false) return;
    if (Array.isArray(x)) x.forEach(add);
    else e.append(x.nodeType ? x : document.createTextNode(String(x)));
  };
  kids.forEach(add);
  return e;
}

export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

export const SHIFT_NAMES = { satA: 'Sabato, turno A', satB: 'Sabato, turno B', sunA: 'Domenica, turno A', sunB: 'Domenica, turno B' };

export const SHIFT_WHEN = { satA: 'sabato mattina, dalle 09:00', satB: 'sabato pomeriggio, dalle 15:00', sunA: 'domenica mattina, dalle 09:00', sunB: 'domenica pomeriggio, dalle 15:00' };

export const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1); // "Sabato, turno A" -> "sabato, turno A"

export function hours(shift) {
  return `${fmtHM(tiranaMinutes(shift.start))}-${fmtHM(tiranaMinutes(shift.end))}`;
}

export function fmtDay(d) {
  return new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d));
}
export function fmtDayTime(d) {
  return new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(d));
}

// Icone Lucide come nodi SVG. Se il CDN non risponde l'interfaccia resta usabile, solo senza icone.
export function icon(name, { size = 20, label } = {}) {
  const node = window.lucide?.icons?.[name];
  if (!node) return null;
  const svg = window.lucide.createElement(node);
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('class', 'icon');
  svg.setAttribute('focusable', 'false');
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); }
  else svg.setAttribute('aria-hidden', 'true');
  return svg;
}

// Rosa delle fette (marchio): quattro spicchi nei colori di zona e un punto rosso al centro (Tirana)
export function rose(cls = 'rose') {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="${cls}" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><path class="rose-n" d="M60 60 L24.64 24.64 A50 50 0 0 1 95.36 24.64 Z"/><path class="rose-e" d="M60 60 L95.36 24.64 A50 50 0 0 1 95.36 95.36 Z"/><path class="rose-s" d="M60 60 L95.36 95.36 A50 50 0 0 1 24.64 95.36 Z"/><path class="rose-o" d="M60 60 L24.64 95.36 A50 50 0 0 1 24.64 24.64 Z"/><circle cx="60" cy="60" r="9" class="rose-center"/></svg>`;
  return t.content.firstChild;
}

export const initial = (name) => String(name || '?').trim().charAt(0).toUpperCase() || '?';
export const avatar = (name, cls = '') => h('span', { class: `avatar ${cls}`.trim(), 'aria-hidden': 'true' }, initial(name));

// Tag di fetta: colore + lettera + nome (il colore non è mai l'unico segnale)
export function zoneTag(zone, solid = false) {
  const z = ZONES[zone];
  return h('span', { class: `zone-tag${solid ? ' zone-tag--solid' : ''}`, 'data-zone': zone }, h('span', { class: 'zone-letter', 'aria-hidden': 'true' }, z.key), z.name);
}

const BADGES = {
  dentro: ['ok', 'CircleCheck', 'In zona'],
  urbana: ['ok', 'Building2', 'Fascia urbana'],
  confine: ['warn', 'TriangleAlert', 'Sul confine'],
  fuori: ['bad', 'CircleX', 'Fuori zona'],
};
export function levelBadge(check) {
  const level = typeof check === 'string' ? check : check?.level;
  const b = BADGES[level];
  return b ? h('span', { class: `status status--${b[0]}` }, icon(b[1], { size: 14 }), b[2]) : null;
}

// Conferme brevi (codice copiato, piano salvato)
export function toast(text, { icon: ic = 'Check', error = false } = {}) {
  const region = document.querySelector('.toast-region');
  if (!region) return;
  const t = h('div', { class: `toast${error ? ' toast--error' : ''}` }, icon(ic, { size: 18 }), h('span', null, text));
  region.append(t);
  setTimeout(() => {
    t.classList.add('is-leaving');
    t.addEventListener('animationend', () => t.remove(), { once: true });
    setTimeout(() => t.remove(), 600);
  }, 2600);
}

// Biglietto con il codice del viaggio
export function ticket(code) {
  return h('div', { class: 'ticket' },
    h('span', { class: 'eyebrow' }, 'Codice viaggio'),
    h('p', { class: 'ticket-code', 'aria-label': `Codice ${code.split('').join(' ')}` }, code),
    h('hr', { class: 'ticket-divider' }),
    h('div', { class: 'ticket-foot' },
      h('span', null, 'Tirana, 5-6 dicembre'),
      h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: async () => { toast((await copyText(code)) ? 'Codice copiato' : 'Copialo a mano', { icon: 'Copy' }); } }, icon('Copy', { size: 16 }), 'Copia')));
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = h('textarea', { value: text, style: 'position:fixed;opacity:0' });
    document.body.append(t); t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* niente */ }
    t.remove();
    return ok;
  }
}
