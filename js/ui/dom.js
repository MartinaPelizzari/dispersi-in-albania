// Piccoli aiuti per costruire il DOM senza innerHTML (i nomi inseriti dagli utenti restano testo).
import { fmtHM, tiranaMinutes } from '../logic.js';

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

export function levelBadge(check) {
  const level = typeof check === 'string' ? check : check?.level;
  const text = { dentro: 'In zona', urbana: 'Fascia urbana', confine: 'Sul confine', fuori: 'Fuori zona' }[level];
  return text ? h('span', { class: `badge ${level}` }, text) : null;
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
