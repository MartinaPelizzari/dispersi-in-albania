// Avvio, router su hash, intestazione e barra di navigazione.
import { CONFIG, DEMO, PROVA } from './config.js';
import { store, getSession, setSession, clearSession } from './store.js';
import { now } from './clock.js';
import { SEATS, shiftDay, shiftPart, mealNextPoint } from './logic.js';
import { h, clear, fmtDayTime, icon, logo } from './ui/dom.js';
import { buildSchedule } from './schedule.js';
import { syncSwap, syncHandoff, trackShift } from './reschedule.js';
import * as join from './ui/join.js';
import * as lobby from './ui/lobby.js';
import * as mission from './ui/mission.js';
import * as editor from './ui/editor.js';
import * as meals from './ui/meals.js';
import * as chat from './ui/chat.js';
import * as plans from './ui/plans.js';
import * as tirana from './ui/tirana.js';

const views = { '/': join, '/lobby': lobby, '/missione': mission, '/tappe': editor, '/pasti': meals, '/chat': chat, '/piani': plans, '/tirana': tirana };
const TABS = [['/missione', 'Missione', 'Compass'], ['/tappe', 'Tappe', 'Route'], ['/pasti', 'Pasti', 'Utensils'], ['/piani', 'Piani', 'LockOpen'], ['/tirana', 'Tirana', 'Building2']];
const VIEW_NAMES = { '/': 'ingresso', '/lobby': 'lobby', '/missione': 'missione', '/tappe': 'tappe', '/pasti': 'pasti', '/chat': 'chat', '/piani': 'piani', '/tirana': 'tirana' };

const top = document.getElementById('top');
const main = document.getElementById('main');
const tabsEl = document.getElementById('tabs');

const ctx = {
  store, code: null, seat: null, state: null, now,
  closeChat() { ctx.go(lastPath && lastPath !== '/chat' ? lastPath : '/missione'); }, // la chat non è nella barra: si chiude tornando alla pagina da cui si è aperta
  go(path) { if (location.hash !== '#' + path) location.hash = '#' + path; else route(); },
  joined(code, seat) { setSession({ code, seat }); location.hash = '#/'; start(); },
  // Contesto per l'AI (async: legge le tappe già salvate dall'utente)
  async aiContext() {
    const st = ctx.state;
    const mine = st.mine;
    const shift = st.slot?.shift || null;
    const day = shift ? shiftDay(shift) : null;
    let stops = [];
    try { stops = (await store.getPlan(ctx.code, ctx.seat, ctx.seat)).plan?.stops || []; } catch { /* senza tappe salvate si va avanti */ }
    let alts = [];
    try { alts = await store.loadAlts(ctx.code, ctx.seat); } catch { /* senza alternative si va avanti */ }
    const lastStop = stops.at(-1) ? { name: stops.at(-1).name, lat: stops.at(-1).lat, lng: stops.at(-1).lng } : null;
    // pasto da proporre: pranzo per chi ha la mattina, cena per chi ha il pomeriggio
    const meal = shift ? { id: `${day}-${shiftPart(shift) === 'A' ? 'pranzo' : 'cena'}`, kind: shiftPart(shift) === 'A' ? 'pranzo' : 'cena', day } : null;
    return {
      zone: mine.zone, shiftKey: shift, shift: shift ? st.trip.shifts[shift] : null, meal, lastStop,
      name: st.trip.names[SEATS.indexOf(ctx.seat)],
      handoff: shift && shiftPart(shift) === 'B' && st.handoffs?.[day]?.label !== 'Nessun piano' ? st.handoffs?.[day] || null : null,
      stops, alts,
      // dove riparte il gruppo dopo il pasto (approssimato): solo per chiedere a Gemini posti sulla strada, mai mostrato
      mealNext: meal ? mealNextPoint(meal.id, { basis: st.basis, summaries: st.summaries }) : null,
    };
  },
  async release() { // "non sono io": libera il posto prima dell'estrazione
    await store.release(ctx.code, ctx.seat);
    leave();
  },
};

let unsub = null;
let current = null; // { path, view }
let lastPath = null; // ultima rotta diversa dalla chat, per chiuderla
let headerKey = '';

function stopWatch() { unsub?.(); unsub = null; }
function unmount() { current?.view.destroy?.(); current = null; clear(main); }

function message(title, text, button, ic = 'CircleAlert') {
  unmount();
  main.dataset.view = 'stato';
  main.append(h('section', { class: 'empty state-screen' },
    h('span', { class: 'empty-icon' }, icon(ic)), h('h3', null, title), text ? h('p', null, text) : null, button || null));
}

function start() {
  stopWatch();
  unmount();
  let s = getSession();
  ctx.state = null;
  if (s && s.code !== CONFIG.tripId) { clearSession(); s = null; } // sessioni di versioni precedenti (viaggi con codice)
  if (!s) { ctx.code = ctx.seat = null; route(); chrome(); return; }
  ctx.code = s.code; ctx.seat = s.seat;
  message('Carico il viaggio...', '', null, 'Compass');
  unsub = store.watchTrip(s.code, s.seat, onState);
  chrome();
}

function onState(st) {
  if (st.error) {
    const denied = st.error.code === 'permission-denied';
    message('Qualcosa non va', denied ? 'Questo dispositivo non risulta più nel viaggio. Rientra con il codice e il tuo PIN.' : `Non riesco a leggere il viaggio: ${st.error.message}`,
      h('button', { class: 'btn btn--primary', type: 'button', onclick: leave }, 'Torna all\'ingresso'));
    return;
  }
  const h0 = st.home; // casa precisa da trips/{t}/private/home, solo per i membri (il repository ha solo le coordinate arrotondate); demo: nessuna
  if (h0 && Number.isFinite(h0.lat) && Number.isFinite(h0.lng)) { CONFIG.home.lat = h0.lat; CONFIG.home.lng = h0.lng; }
  ctx.state = st;
  autoSchedule(st);
  if (ctx.seat) { trackShift(ctx, st); syncSwap(ctx, st); syncHandoff(ctx, st); }
  if (!st.trip) { message('Viaggio non trovato', 'Il codice non corrisponde a nessun viaggio.', h('button', { class: 'btn btn--primary', type: 'button', onclick: leave }, 'Torna all\'ingresso'), 'CircleHelp'); return; }
  if (!current) route(); else current.view.update?.(st);
  chrome();
}

// Quando i 4 riassunti sono pronti, il primo client che se ne accorge assegna i turni (la transazione evita doppioni)
let scheduling = false;
function autoSchedule(st) {
  if (!st.drawn || st.scheduled || scheduling || !SEATS.every((x) => st.summaries?.[x])) return;
  scheduling = true;
  buildSchedule(st.summaries).then((r) => store.writeSchedule(ctx.code, r)).catch(() => {}).finally(() => { scheduling = false; });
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
    if (!ctx.state.drawn) path = '/lobby';
    else if (path === '/rivela') path = '/piani'; // link vecchi
    else if (path === '/' || !views[path]) path = '/missione';
    if (!views[path]) path = '/lobby';
  }
  if (location.hash !== '#' + path) history.replaceState(null, '', '#' + path);
  if (current?.path === path) { tabs(path); return; }
  unmount();
  main.dataset.view = VIEW_NAMES[path];
  main.classList.remove('screen-enter'); void main.offsetWidth; main.classList.add('screen-enter');
  if (path !== '/chat') lastPath = path;
  current = { path, view: views[path].mount(main, ctx) };
  tabs(path);
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}

function tabs(path) {
  clear(tabsEl);
  const show = ctx.state?.drawn && path !== '/' && path !== '/lobby' && path !== '/chat';
  document.body.classList.toggle('is-chat', path === '/chat');
  tabsEl.hidden = !show;
  document.body.classList.toggle('has-tabs', !!show);
  if (!show) return;
  tabsEl.append(...TABS.map(([p, label, ic]) => h('a', { href: '#' + p, class: 'tabbtn', 'aria-current': p === path ? 'page' : null }, icon(ic, { size: 24 }), h('span', null, label))));
}

function chrome() {
  const st = ctx.state;
  const key = JSON.stringify([ctx.code, ctx.seat, st?.trip?.names, !!st?.drawn]);
  if (key === headerKey) return;
  headerKey = key;
  clear(top);
  const bits = [h('a', { class: 'brand', href: '#/' }, logo('eagle brand-mark'), h('span', null, 'Dispersi in Albania'))];
  const right = h('div', { class: 'appbar-actions' });
  if (ctx.code) {
    right.append(
      st?.drawn ? h('a', { class: 'btn btn--ghost btn--icon', href: '#/chat', 'aria-label': 'Chat con l\'assistente' }, icon('Sparkles')) : null,
      h('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': 'Esci dal viaggio', onclick: leave }, icon('LogOut')));
  }
  bits.push(right);
  if (DEMO) {
    const bar = h('div', { class: 'demo-bar' }, h('span', { class: 'demo-tag' }, 'Demo'));
    if (PROVA && ctx.code && st?.trip) {
      bar.append(
        h('span', { class: 'prova' }, 'Modalità prova: simula gli altri amici'),
        h('label', { for: 'who', class: 'sr' }, 'Sei'),
        h('select', { id: 'who', onchange: async (e) => {
          const seat = e.target.value;
          await store.switchSeat(ctx.code, seat);
          setSession({ code: ctx.code, seat });
          headerKey = '';
          start();
        } }, SEATS.map((s, i) => h('option', { value: s, selected: s === ctx.seat }, `sei: posto ${i + 1} (${st.trip.names[i]})`))));
    }
    if (new URLSearchParams(location.search).has('now')) bar.append(h('p', { class: 'clockbar' }, `Orologio demo: ${fmtDayTime(now())}`));
    bits.push(bar);
  }
  top.append(...bits);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

window.addEventListener('hashchange', route);
try {
  start();
} catch (e) {
  message('Errore di avvio', String(e.message || e));
}
