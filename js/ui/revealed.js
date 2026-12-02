// Piani sbloccati: legge fetta, turno e piano degli altri solo quando le regole li aprono (turno con 2 voti, oppure "rivela tutto" con 4).
// Prima il client non ha nessun dato: la lettura è negata. Usato da Missione e Piani. Qui anche gli orari stimati e il link a Google Maps.
import { CONFIG } from '../config.js';
import { now } from '../clock.js';
import * as geo from '../geo.js';
import { SEATS, SHIFT_KEYS, shiftDay, shiftPart, planLinks, planTimeline, cellPoint, A_START, B_START, MAPS_NOTE, mapsNoteNeeded } from '../logic.js';
import { ZONES } from '../zone.js';
import { h, icon } from './dom.js';
import { TURN_NAMES } from './unlock.js';

export function revealWatcher(ctx, onChange) {
  const info = {}; // seat -> { assign, slot, plan: { plan } | { secret: true }, alts, at } | { secret: true, at }
  const fetching = new Set();
  let votesKey = '';
  let dead = false;

  async function load(s) {
    if (fetching.has(s)) return;
    fetching.add(s);
    const at = Date.now();
    try {
      // altrui: prima il turno (si apre a turno sbloccato o a voto unanime), poi fetta e piano
      const sl = s === ctx.seat ? { slot: ctx.state.slot } : await ctx.store.getSlot(ctx.code, s, ctx.seat);
      const a = sl.secret ? sl : (s === ctx.seat ? { assign: ctx.state.mine } : await ctx.store.getAssign(ctx.code, s, ctx.seat));
      if (a.secret) info[s] = { secret: true, at };
      else {
        const plan = await ctx.store.getPlan(ctx.code, s, ctx.seat);
        const alts = await ctx.store.getAlts(ctx.code, s, ctx.seat).catch(() => ({ secret: true })); // stesse regole del piano
        info[s] = { assign: a.assign, slot: sl.slot || null, plan, alts, at };
      }
    } catch { info[s] = { secret: true, at }; }
    fetching.delete(s);
    if (!dead) onChange();
  }

  // Da chiamare a ogni aggiornamento: riprova i posti ancora segreti (al massimo ogni 25 s) e ricarica i piani appena sbloccati
  function sync() {
    const st = ctx.state;
    if (!st?.trip) return;
    const vk = Object.keys(st.trip.votes || {}).sort().join() + JSON.stringify(st.trip.unlock || {});
    const forced = vk !== votesKey; // un voto nuovo (o uno sblocco) può aver aperto qualcosa: si riprova subito
    votesKey = vk;
    for (const s of SEATS) {
      const x = info[s];
      const stale = !x || Date.now() - x.at > 25000 || forced;
      if (stale && (!x?.assign || !x.slot || now() < new Date(st.trip.shifts[x.slot.shift].end))) load(s);
    }
  }
  const timer = setInterval(() => { sync(); onChange(); }, 30000); // un piano può sbloccarsi mentre la pagina è aperta
  return { info, sync, destroy() { dead = true; clearInterval(timer); } };
}

// Piani rivelati con un turno, in ordine di tempo: [{ seat, name, zone, shiftKey, part, day, stops, alts, secret }]
export function revealedEntries(ctx, info) {
  const st = ctx.state;
  const out = [];
  for (const s of SEATS) {
    const x = info[s];
    if (!x?.assign || !x.slot) continue;
    const p = x.plan;
    out.push({
      seat: s, name: st.trip.names[SEATS.indexOf(s)], zone: x.assign.zone, shiftKey: x.slot.shift, part: shiftPart(x.slot.shift), day: shiftDay(x.slot.shift),
      stops: p?.plan?.stops || [], alts: !p || p.secret ? [] : x.alts?.alts || [], secret: !p || !!p.secret, loading: !p,
    });
  }
  return out.sort((a, b) => SHIFT_KEYS.indexOf(a.shiftKey) - SHIFT_KEYS.indexOf(b.shiftKey));
}

// Orari stimati di un piano (arrivo e partenza per tappa, in minuti dall'inizio del giorno). Il turno B parte dall'area del pranzo se nota, altrimenti da casa.
// Restituisce subito il risultato se già calcolato, altrimenti null e lo calcola (poi chiama onChange). Guida stimata dai servizi pubblici o, senza rete, a distanza.
const memo = new Map();
const legMemo = new Map();
async function leg(a, b) {
  const k = [a.lat, a.lng, b.lat, b.lng].map((x) => x.toFixed(3)).join();
  if (!legMemo.has(k)) legMemo.set(k, await geo.drive(a, b));
  return legMemo.get(k);
}
export function timesOf(ctx, e, onChange) {
  if (!e.stops.length) return null;
  const ho = e.part === 'B' ? ctx.state.handoffs?.[e.day] : null;
  const from = ho && ho.label !== 'Nessun piano' && Number.isFinite(ho.cellLat) ? cellPoint({ lat: ho.cellLat, lng: ho.cellLng }) : CONFIG.home;
  const key = JSON.stringify([e.part, from, e.stops.map((s) => [s.lat, s.lng, s.dur])]);
  const hit = memo.get(key);
  if (hit) return hit.v;
  memo.set(key, { v: null });
  (async () => {
    const legs = [];
    let prev = from;
    for (const s of e.stops) { legs.push(Math.round((await leg(prev, s)).min)); prev = s; }
    memo.set(key, { v: planTimeline(e.stops, e.part === 'A' ? A_START : B_START, legs) });
    onChange();
  })().catch(() => {});
  return null;
}

// "Apri in Google Maps" per un piano: titolo tipo "Sabato mattina, Fetta Nord". big = pulsante grande (Missione)
export function mapsBlock({ zone, shiftKey, part, stops }, { big = false } = {}) {
  const links = planLinks(stops, { part });
  if (!links.length) return null;
  const title = `${TURN_NAMES[shiftKey]}, Fetta ${ZONES[zone].name}`;
  return h('div', { class: 'maps-box stack tight' }, links.map((l) => h('div', { class: 'maps-part' },
    h('a', { class: big ? 'btn btn--primary btn--lg btn--block' : 'btn btn--secondary btn--sm', href: l.url, target: '_blank', rel: 'noopener', 'aria-label': `Apri in Google Maps: ${title}${l.parts > 1 ? `, parte ${l.part}` : ''}` },
      icon('ExternalLink', { size: big ? 20 : 16 }), `Apri in Google Maps${l.parts > 1 ? `, parte ${l.part}` : ''}`),
    l.parts > 1 ? h('span', { class: 'hint' }, `Parte ${l.part}: ${stops.slice(l.from - 1, l.to).map((y) => y.name).join(' → ')}`) : null,
    mapsNoteNeeded(l) ? h('span', { class: 'hint' }, `${MAPS_NOTE}.`) : null)));
}
