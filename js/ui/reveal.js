// Riepilogo e rivelazione: fetta, turno e piano di un altro compaiono solo quando sono rivelati
// (turno sbloccato da almeno 2 persone, oppure "rivela tutto" con 4 voti). Prima il client non ha nessun dato: la lettura è negata dalle regole.
import { now } from '../clock.js';
import { SEATS, MEAL_IDS, tallyMeal, planLinks, shiftPart, MAPS_NOTE, mapsNoteNeeded } from '../logic.js';
import { unlockPanel, TURN_NAMES } from './unlock.js';
import { mealWatcher, mealIsOpen } from './meal-watch.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_NAMES, hours, levelBadge, icon, avatar, zoneTag } from './dom.js';
import { TAG_LABELS, planCost, stopCost } from '../logic.js';
import { routesMap } from './map.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  const info = {}; // seat -> { assign, plan: { plan } | { secret: true }, at } | { secret: true, at }
  const fetching = new Set();
  const openAlts = new Set(); // elenchi di alternative aperti: restano aperti quando la pagina si ridisegna
  let map;
  let mapKey = '';
  let timer;
  let votesKey = '';
  const watcher = mealWatcher(ctx, MEAL_IDS, () => render()); // pranzi e cene vincitori, solo quando le regole li aprono
  const mapEl = h('div', { class: 'map map--tall', role: 'img', 'aria-label': 'Mappa degli itinerari' }); // resta lo stesso nodo tra i render

  // Legge la carta (e il piano) di un posto: se non è rivelato la lettura è negata e resta "segreto"
  async function load(s) {
    if (fetching.has(s)) return;
    fetching.add(s);
    const at = Date.now();
    try {
      // altrui: prima il turno (si apre a turno iniziato o a voto unanime), poi fetta e piano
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
    render();
  }

  function render() {
    const st = ctx.state;
    if (!st.drawn) { ctx.go('/lobby'); return; }
    clear(view);
    const votes = Object.keys(st.trip.votes || {});
    const vk = votes.sort().join() + JSON.stringify(st.trip.unlock || {});
    const forced = vk !== votesKey; // un voto nuovo (o uno sblocco) può aver aperto qualcosa: si riprova subito
    votesKey = vk;
    const iVoted = !!st.trip.votes?.[ctx.seat];
    const cards = [];
    const items = [];
    const byShift = {}; // turno -> { name, zone, stops } per chi è già rivelato
    let open = 0;
    for (const s of SEATS) {
      const i = SEATS.indexOf(s);
      const x = info[s];
      const a = x?.assign;
      if (a) open++;
      // finché non è rivelato si riprova (al massimo ogni 25 s); un piano già letto si ricarica finché il turno non è finito
      const stale = !x || Date.now() - x.at > 25000 || forced;
      if (stale && (!a || !x.slot || now() < new Date(st.trip.shifts[x.slot.shift].end))) load(s);
      const sl = x?.slot;
      const sh = sl ? st.trip.shifts[sl.shift] : null;
      const p = a ? x.plan : null;
      const stops = p?.plan?.stops || [];
      if (sl) byShift[sl.shift] = { name: st.trip.names[i], zone: a.zone, stops };
      if (stops.length) items.push({ label: `${st.trip.names[i]}${sl ? `: ${SHIFT_NAMES[sl.shift]}` : ''}`, zone: a.zone, stops });
      const head = h('div', { class: 'person-card-head' }, avatar(st.trip.names[i]), h('h2', null, st.trip.names[i], s === ctx.seat ? ' (tu)' : ''));
      if (!a) {
        cards.push(h('section', { class: 'person-card is-sealed' }, head,
          h('div', null, h('span', { class: 'stamp' }, 'Segreto')),
          h('p', { class: 'hint' }, 'Si apre quando il suo turno viene sbloccato')));
        continue;
      }
      head.append(zoneTag(a.zone));
      const altItems = !p || p.secret ? [] : x.alts?.alts || [];
      const altList = !altItems.length ? null : h('details', { class: 'disclosure alt-more', open: openAlts.has(s), ontoggle: (e) => { if (e.target.open) openAlts.add(s); else openAlts.delete(s); } },
        h('summary', null, `${altItems.length} ${altItems.length === 1 ? 'alternativa' : 'alternative'} al piano`),
        h('ul', { class: 'alt-rows' }, altItems.map((alt) => h('li', null,
          h('strong', null, alt.title),
          h('span', { class: 'hint' }, alt.stops.length ? `${alt.stops.map((y) => y.name).join(' → ')}${planCost(alt.stops) ? ` · ${planCost(alt.stops)} € a persona` : ''}` : 'Nessuna tappa')))));
      cards.push(h('section', { class: 'person-card is-open', 'data-zone': a.zone },
        head,
        h('p', { class: 'eyebrow' }, sl ? `${SHIFT_NAMES[sl.shift]}, ${hours(sh)}` : 'Turno da decidere'),
        !p ? h('p', { class: 'hint' }, 'Carico...')
          : p.secret ? h('p', { class: 'hint' }, 'Piano ancora segreto.')
          : !stops.length ? h('p', { class: 'hint' }, 'Nessuna tappa inserita.')
          : [mapsBlock(a, sl, stops), h('ol', { class: 'timeline' }, stops.map((y, n) => h('li', { class: 'tl-item' },
              h('span', { class: 'tl-time' }, y.dur ? `${y.dur}'` : ''),
              h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, n + 1)),
              h('div', { class: 'tl-body' }, h('div', { class: 'tl-title' }, h('strong', null, y.name), levelBadge(y.check)), y.tag || stopCost(y) ? h('p', { class: 'tl-clock' }, [y.tag ? TAG_LABELS[y.tag] || '' : '', stopCost(y) ? `${y.tag ? ' · ' : ''}${stopCost(y)} € a persona` : ''].join('')) : null, y.note ? h('p', { class: 'tl-note' }, y.note) : null)))), h('p', { class: 'plan-cost' }, `Costo delle tappe: ${planCost(stops)} € a persona`)],
        altList));
    }
    // "Apri in Google Maps" per un piano sbloccato, con titolo tipo "Fetta Nord, sabato mattina"
    function mapsBlock(a, sl, list) {
      const links = planLinks(list, { part: sl ? shiftPart(sl.shift) : null });
      if (!links.length) return null;
      const title = `Fetta ${ZONES[a.zone].name}${sl ? `, ${TURN_NAMES[sl.shift].toLowerCase()}` : ''}`;
      return h('div', { class: 'maps-box stack tight' }, links.map((l) => h('div', { class: 'maps-part' },
        h('a', { class: 'btn btn--secondary btn--sm', href: l.url, target: '_blank', rel: 'noopener', 'aria-label': `Apri in Google Maps: ${title}${l.parts > 1 ? `, parte ${l.part}` : ''}` }, icon('ExternalLink', { size: 16 }), `Apri in Google Maps${l.parts > 1 ? `, parte ${l.part}` : ''}`),
        h('span', { class: 'hint' }, `${title}${l.parts > 1 ? `, parte ${l.part}` : ''}: ${list.slice(l.from - 1, l.to).map((y) => y.name).join(' → ')}`),
        mapsNoteNeeded(l) ? h('span', { class: 'hint' }, `${MAPS_NOTE}.`) : null)));
    }
    // Vista d'insieme per giorno: mattina, pranzo vincitore, pomeriggio, cena vincitrice
    const mealLine = (id) => {
      if (!mealIsOpen(ctx, id)) return 'Segreto finché la mattina non è sbloccata';
      const d = watcher.data[id];
      if (!d) return 'Carico...';
      if (!d.meal) return 'Nessuna proposta';
      const t = tallyMeal(d.meal.votes, d.meal.options.length);
      return t.winner == null ? `Nessun voto ancora (${d.meal.options.length} proposte)` : `${d.meal.options[t.winner].name} (${t.counts[t.winner]} ${t.counts[t.winner] === 1 ? 'voto' : 'voti'})`;
    };
    const shiftLine = (key) => {
      const x = byShift[key];
      if (!x) return h('span', { class: 'hint' }, 'Segreto');
      return h('span', null, `${x.name}, ${ZONES[x.zone].name}`, x.stops.length ? ` · ${x.stops.map((y) => y.name).join(', ')}` : '');
    };
    const dayCards = !st.slot ? [] : [['sat', 'Sabato'], ['sun', 'Domenica']].map(([day, label]) => h('section', { class: 'card stack' },
      h('h2', null, label),
      h('ol', { class: 'day-rows' },
        [['Mattina', shiftLine(`${day}A`)], ['Pranzo', mealLine(`${day}-pranzo`)], ['Pomeriggio', shiftLine(`${day}B`)], ['Cena', mealLine(`${day}-cena`)]]
          .map(([t, v]) => h('li', null, h('span', { class: 'eyebrow' }, t), h('span', null, v))))));
    const all = open === 4;
    const voters = SEATS.map((v) => avatar(st.trip.names[SEATS.indexOf(v)], votes.includes(v) ? 'is-voted' : ''));
    const unlockCard = all ? null : unlockPanel(ctx);
    const voteCard = all ? null : h('section', { class: 'card vote' },
      h('div', { class: 'vote-avatars' }, voters),
      h('p', { class: 'note', role: 'status' }, `${votes.length} su 4 hanno votato${votes.length ? ` (${votes.map((v) => st.trip.names[SEATS.indexOf(v)]).join(', ')})` : ''}`),
      h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'button', disabled: iVoted, onclick: async (e) => { e.currentTarget.disabled = true; try { await ctx.store.vote(ctx.code, ctx.seat); } catch (err) { e.currentTarget.disabled = false; } } },
        icon(iVoted ? 'Check' : 'Eye'), iVoted ? 'Hai votato' : 'Rivela tutto'));
    const mapCard = items.length ? h('section', { class: 'map-card' }, mapEl,
      h('ul', { class: 'map-legend' }, items.map((it) => h('li', null, h('span', { class: 'swatch', 'data-zone': it.zone }), it.label)))) : null;
    view.append(...[
      h('header', { class: 'page-head' },
        h('h1', null, all ? 'Il viaggio, tutto insieme' : 'Rivelazione'),
        h('p', { class: 'hint' }, all ? 'Ecco gli itinerari di tutti.' : 'Fetta, turno e piano degli altri si aprono quando almeno 2 persone sbloccano quel turno. Oppure, quando lo decidete tutti e 4, "rivela tutto".')),
      all ? mapCard : unlockCard,
      all ? null : voteCard,
      ...dayCards,
      h('div', { class: 'people' }, cards),
      all ? null : mapCard].filter(Boolean));
    // la mappa si ridisegna solo se cambiano gli itinerari visibili
    const key = JSON.stringify(items.map((i) => [i.label, i.stops.map((y) => [y.lat, y.lng, y.dur])]));
    if (!items.length) { map?.remove(); map = null; mapKey = ''; }
    else if (key !== mapKey) { map?.remove(); map = routesMap(mapEl, items); mapKey = key; }
    else map?.invalidateSize({ animate: false });
  }

  render();
  watcher.sync();
  timer = setInterval(render, 30000); // un piano può sbloccarsi mentre la pagina è aperta
  return { update() { watcher.sync(); render(); }, destroy() { clearInterval(timer); watcher.destroy(); map?.remove(); } };
}
