// Riepilogo e rivelazione: ogni piano si sblocca all'inizio del suo turno, oppure quando votano tutti e 4.
import { now } from '../clock.js';
import { SEATS, canReadPlan } from '../logic.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_NAMES, hours, fmtDayTime, levelBadge } from './dom.js';
import { routesMap, SEAT_COLORS } from './map.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  const plans = {}; // seat -> { plan } | { secret: true }
  const fetching = new Set();
  let map;
  let mapKey = '';
  let timer;
  const mapEl = h('div', { class: 'map tall', role: 'img', 'aria-label': 'Mappa degli itinerari' }); // resta lo stesso nodo tra i render

  const visible = (s) => {
    const st = ctx.state;
    return canReadPlan({ viewer: ctx.seat, owner: s, draw: st.draw, votes: st.trip.votes, now: now(), shifts: st.trip.shifts });
  };

  async function load(s) {
    if (fetching.has(s)) return;
    fetching.add(s);
    try { plans[s] = { ...(await ctx.store.getPlan(ctx.code, s, ctx.seat)), at: Date.now() }; } catch { plans[s] = { secret: true, at: Date.now() }; }
    fetching.delete(s);
    render();
  }

  function render() {
    const st = ctx.state;
    if (!st.draw) { ctx.go('/lobby'); return; }
    clear(view);
    const votes = Object.keys(st.trip.votes || {});
    const iVoted = !!st.trip.votes?.[ctx.seat];
    const cards = [];
    const items = [];
    let open = 0;
    for (const s of SEATS) {
      const i = SEATS.indexOf(s);
      const a = st.draw[s];
      const sh = st.trip.shifts[a.shift];
      const vis = visible(s);
      if (vis) open++;
      // un piano si ricarica (al massimo ogni 25 s) finché il suo turno non è finito: chi lo scrive può ancora modificarlo
      if (vis && (!plans[s] || (Date.now() - plans[s].at > 25000 && now() < new Date(sh.end)))) load(s);
      const p = vis ? plans[s] : null;
      const stops = p?.plan?.stops || [];
      if (stops.length) items.push({ label: `${st.trip.names[i]}: ${SHIFT_NAMES[a.shift]}`, color: SEAT_COLORS[s], stops });
      cards.push(h('section', { class: 'card person', style: `--c:${SEAT_COLORS[s]}` },
        h('div', { class: 'row between' },
          h('h2', null, st.trip.names[i], s === ctx.seat ? ' (tu)' : ''),
          h('span', { class: 'zonetag', style: `background:${ZONES[a.zone].color}` }, ZONES[a.zone].name)),
        h('p', { class: 'note' }, `${SHIFT_NAMES[a.shift]}, ${hours(sh)}`),
        !vis ? h('p', { class: 'secret' }, '🤫 Segreto fino a ', fmtDayTime(sh.start), '.')
          : !p ? h('p', { class: 'note' }, 'Carico...')
          : p.secret ? h('p', { class: 'secret' }, '🤫 Segreto.')
          : !stops.length ? h('p', { class: 'note' }, 'Nessuna tappa inserita.')
          : h('ol', { class: 'stops' }, stops.map((x, n) => h('li', { class: 'stop' },
              h('span', { class: 'num', style: `background:${SEAT_COLORS[s]}` }, n + 1),
              h('div', { class: 'stack tight' }, h('div', { class: 'row between' }, h('strong', null, `${x.time} ${x.name}`), levelBadge(x.check)), x.note ? h('small', null, x.note) : null))))));
    }
    const all = open === 4;
    view.append(...[
      h('section', { class: 'card' },
        h('h1', null, all ? 'Il viaggio, tutto insieme' : 'Rivelazione'),
        h('p', null, all ? 'Ecco gli itinerari di tutti.' : 'Ogni piano si apre quando inizia il turno di chi lo ha scritto. Oppure, quando lo decidete tutti e 4, "rivela tutto".'),
        all ? null : h('div', { class: 'stack' },
          h('button', { class: 'btn', type: 'button', disabled: iVoted, onclick: async (e) => { e.target.disabled = true; try { await ctx.store.vote(ctx.code, ctx.seat); } catch (err) { e.target.disabled = false; } } }, iVoted ? 'Hai votato' : 'Rivela tutto'),
          h('p', { class: 'note', role: 'status' }, `Voti: ${votes.length} su 4${votes.length ? ` (${votes.map((v) => st.trip.names[SEATS.indexOf(v)]).join(', ')})` : ''}.`))),
      items.length ? mapEl : null,
      items.length ? h('ul', { class: 'legend' }, items.map((it) => h('li', null, h('span', { class: 'sw', style: `background:${it.color}` }), it.label))) : null,
      ...cards].filter(Boolean));
    // la mappa si ridisegna solo se cambiano gli itinerari visibili
    const key = JSON.stringify(items.map((i) => [i.label, i.stops.map((x) => [x.lat, x.lng, x.time])]));
    if (!items.length) { map?.remove(); map = null; mapKey = ''; }
    else if (key !== mapKey) { map?.remove(); map = routesMap(mapEl, items); mapKey = key; }
    else map?.invalidateSize({ animate: false });
  }

  render();
  timer = setInterval(render, 30000); // un piano può sbloccarsi mentre la pagina è aperta
  return { update: render, destroy() { clearInterval(timer); map?.remove(); } };
}
