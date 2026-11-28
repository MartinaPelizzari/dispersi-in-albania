// Piccoli aiuti per costruire il DOM senza innerHTML (i nomi inseriti dagli utenti restano testo).
import { fmtHM, tiranaMinutes } from '../logic.js';
import { ZONES } from '../zone.js';
import { ICONS } from '../icons.js';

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

// Icone Lucide (solo quelle usate, in js/icons.js) come nodi SVG.
export function icon(name, { size = 20, label } = {}) {
  const inner = ICONS[name];
  if (!inner) return null;
  const t = document.createElement('template');
  t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon" focusable="false" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${inner}</svg>`;
  return t.content.firstChild;
}

// Logo "Aquila in volo" (docs/loghi/logo-3.svg): colori dalle classi CSS .eagle
export function logo(cls = 'eagle') {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M3 27C12 40 22 43 32 39 42 43 52 40 61 27 53 32 45 32 39 28L32 34 25 28C19 32 11 32 3 27Z"/><path d="M30 34 21 18M34 34 43 18" fill="none" stroke-width="5.5" stroke-linecap="round"/><circle cx="20" cy="14" r="6"/><circle cx="44" cy="14" r="6"/><path d="M16 10 6 15 16 19ZM48 10 58 15 48 19Z"/><path d="M32 37 39 57 32 52 25 57Z"/></svg>`;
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

// Conferma dentro la pagina: confirm() del browser è bloccato in alcune app (pannelli, browser di WhatsApp o Instagram)
export function ask(text, { ok = 'Conferma', cancel = 'Annulla', danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'ask', 'aria-label': text });
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.append(h('p', null, text), h('div', { class: 'ask-actions' },
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => done(false) }, cancel),
      h('button', { class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`, type: 'button', onclick: () => done(true) }, ok)));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
    document.body.append(dlg);
    dlg.showModal();
    dlg.querySelector('.btn--primary, .btn--danger').focus();
  });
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

// Misura la barra in alto (cresce con la barra demo): le cose che si appiccicano sotto di lei partono da qui
const topbar = document.getElementById('top');
if (topbar && 'ResizeObserver' in window) {
  new ResizeObserver(() => document.documentElement.style.setProperty('--appbar-total', `${topbar.offsetHeight}px`)).observe(topbar);
}
