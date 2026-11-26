// Avvio, router su hash, intestazione e barra di navigazione.
import { DEMO } from './config.js';
import { store, getSession, setSession, clearSession } from './store.js';
import { now } from './clock.js';
import { SEATS, shiftDay, shiftPart } from './logic.js';
import { gatePoint } from './zone.js';
import { h, clear, copyText, fmtDayTime } from './ui/dom.js';
import * as join from './ui/join.js';
import * as lobby from './ui/lobby.js';
import * as mission from './ui/mission.js';
import * as editor from './ui/editor.js';
import * as chat from './ui/chat.js';
import * as reveal from './ui/reveal.js';

const views = { '/': join, '/lobby': lobby, '/missione': mission, '/tappe': editor, '/chat': chat, '/rivela': reveal };
const TABS = [['/missione', 'Missione'], ['/tappe', 'Tappe'], ['/chat', 'Chat AI'], ['/rivela', 'Rivela']];

const top = document.getElementById('top');
const main = document.getElementById('main');
const tabsEl = document.getElementById('tabs');

const ctx = {
  store, code: null, seat: null, state: null, now,
  go(path) { if (location.hash !== '#' + path) location.hash = '#' + path; else route(); },
  joined(code, seat) { setSession({ code, seat }); location.hash = '#/'; start(); },
  // Contesto per l'AI (async: legge le tappe già salvate dall'utente)
  async aiContext() {
    const st = ctx.state;
    const mine = st.draw[ctx.seat];
    const day = shiftDay(mine.shift);
    const part = shiftPart(mine.shift);
    let otherZone = null;
    let gate = null;
    if (part === 'A') {
      const other = SEATS.find((s) => st.draw[s].shift === day + 'B');
      otherZone = st.draw[other].zone;
      gate = gatePoint(otherZone);
    }
    let stops = [];
    try { stops = (await store.getPlan(ctx.code, ctx.seat, ctx.seat)).plan?.stops || []; } catch { /* senza tappe salvate si va avanti */ }
    return {
      zone: mine.zone, shiftKey: mine.shift, shift: st.trip.shifts[mine.shift],
      name: st.trip.names[SEATS.indexOf(ctx.seat)],
      handoff: part === 'B' && st.handoffs?.[day]?.label !== 'Nessun piano' ? st.handoffs?.[day] || null : null,
      otherZone, gate, stops,
    };
  },
  async release() { // "non sono io": libera il posto prima dell'estrazione
    await store.release(ctx.code, ctx.seat);
    leave();
  },
};

let unsub = null;
let current = null; // { path, view }
let headerKey = '';

function stopWatch() { unsub?.(); unsub = null; }
function unmount() { current?.view.destroy?.(); current = null; clear(main); }

function message(title, text, button) {
  unmount();
  main.append(h('section', { class: 'card stack center' }, h('h1', null, title), text ? h('p', null, text) : null, button || null));
}

function start() {
  stopWatch();
  unmount();
  const s = getSession();
  ctx.state = null;
  if (!s) { ctx.code = ctx.seat = null; route(); chrome(); return; }
  ctx.code = s.code; ctx.seat = s.seat;
  message('Carico il viaggio...', '');
  unsub = store.watchTrip(s.code, s.seat, onState);
  chrome();
}

function onState(st) {
  if (st.error) {
    const denied = st.error.code === 'permission-denied';
    message('Qualcosa non va', denied ? 'Questo dispositivo non risulta più nel viaggio. Rientra con il codice e il tuo PIN.' : `Non riesco a leggere il viaggio: ${st.error.message}`,
      h('button', { class: 'btn', type: 'button', onclick: leave }, 'Torna all\'ingresso'));
    return;
  }
  ctx.state = st;
  if (!st.trip) { message('Viaggio non trovato', 'Il codice non corrisponde a nessun viaggio.', h('button', { class: 'btn', type: 'button', onclick: leave }, 'Torna all\'ingresso')); return; }
  if (!current) route(); else current.view.update?.(st);
  chrome();
}

function leave() {
  stopWatch();
  clearSession();
  location.hash = '#/';
  start();
}

function route() {
  const session = getSession();
  let path = location.hash.replace(/^#/, '') || '/';
  if (!session) path = '/';
  else {
    if (!ctx.state?.trip) return;
    if (!ctx.state.draw) path = '/lobby';
    else if (path === '/' || !views[path]) path = '/missione';
    if (!views[path]) path = '/lobby';
  }
  if (location.hash !== '#' + path) history.replaceState(null, '', '#' + path);
  if (current?.path === path) { tabs(path); return; }
  unmount();
  current = { path, view: views[path].mount(main, ctx) };
  tabs(path);
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}

function tabs(path) {
  clear(tabsEl);
  const show = ctx.state?.draw && path !== '/' && path !== '/lobby';
  tabsEl.hidden = !show;
  document.body.classList.toggle('has-tabs', !!show);
  if (!show) return;
  tabsEl.append(...TABS.map(([p, label]) => h('a', { href: '#' + p, class: 'tabbtn', 'aria-current': p === path ? 'page' : null }, label)));
}

function chrome() {
  const st = ctx.state;
  const key = JSON.stringify([ctx.code, ctx.seat, st?.trip?.names]);
  if (key === headerKey) return;
  headerKey = key;
  clear(top);
  const bits = [h('a', { class: 'brand', href: '#/' }, 'Dispersi in Albania')];
  const right = h('div', { class: 'row top-right' });
  if (DEMO) {
    right.append(h('span', { class: 'demo' }, 'DEMO'));
    if (ctx.code && st?.trip) {
      right.append(
        h('label', { for: 'who', class: 'sr' }, 'Sei'),
        h('select', { id: 'who', onchange: async (e) => {
          const seat = e.target.value;
          await store.switchSeat(ctx.code, seat);
          setSession({ code: ctx.code, seat });
          headerKey = '';
          start();
        } }, SEATS.map((s, i) => h('option', { value: s, selected: s === ctx.seat }, `sei: posto ${i + 1} (${st.trip.names[i]})`))));
    }
  }
  if (ctx.code) {
    right.append(
      h('button', { class: 'chip', type: 'button', title: 'Copia il codice del viaggio', onclick: async (e) => { const t = e.currentTarget; const old = t.textContent; t.textContent = (await copyText(ctx.code)) ? 'Copiato' : old; setTimeout(() => { t.textContent = old; }, 1200); } }, ctx.code),
      h('button', { class: 'chip', type: 'button', onclick: leave }, 'Esci'));
  }
  bits.push(right);
  top.append(...bits);
  if (DEMO && new URLSearchParams(location.search).has('now')) top.append(h('p', { class: 'clockbar' }, `Orologio demo: ${fmtDayTime(now())}`));
}

window.addEventListener('hashchange', route);
try {
  start();
} catch (e) {
  message('Errore di avvio', String(e.message || e));
}
