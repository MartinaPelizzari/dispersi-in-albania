// "Piani": chi ha il piano pronto, sblocco dei turni, spesa del viaggio e i piani sbloccati in ordine di tempo.
// Fetta, turno e piano di un altro compaiono solo quando sono sbloccati (2 voti sul turno, oppure "rivela tutto" con 4 voti).
import { CONFIG } from '../config.js';
import { SEATS, SHIFT_KEYS, tripCost, planCost, stopCost, fmtHM, TAG_LABELS, allRevealed } from '../logic.js';
import { unlockPanel, TURN_NAMES } from './unlock.js';
import { ZONES } from '../zone.js';
import { h, clear, hours, levelBadge, icon, avatar, zoneTag } from './dom.js';
import { routesMap } from './map.js';
import { revealWatcher, revealedEntries, timesOf, mapsBlock } from './revealed.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  const openAlts = new Set(); // elenchi di alternative aperti: restano aperti quando la pagina si ridisegna
  let map;
  let mapKey = '';
  let voteErr = '';
  const rw = revealWatcher(ctx, () => render());
  const mapEl = h('div', { class: 'map map--tall', role: 'img', 'aria-label': 'Mappa degli itinerari' }); // resta lo stesso nodo tra i render

  function render() {
    const st = ctx.state;
    if (!st.drawn) { ctx.go('/lobby'); return; }
    rw.sync();
    clear(view);
    const votes = Object.keys(st.trip.votes || {});
    const iVoted = !!st.trip.votes?.[ctx.seat];
    const entries = revealedEntries(ctx, rw.info);
    const byShift = Object.fromEntries(entries.map((e) => [e.shiftKey, e]));
    const all = allRevealed(st.trip.votes);
    const names = st.trip.names;

    // Piani pronti: solo lo stato, mai contenuto, fetta o turno altrui
    const ready = SEATS.filter((s) => st.summaries?.[s]).length;
    const readyCard = h('section', { class: 'card stack' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Flag')), h('h2', null, `Piani pronti: ${ready} su 4`)),
      h('ul', { class: 'ready-list' }, SEATS.map((s, i) => {
        const ok = !!st.summaries?.[s];
        return h('li', { class: ok ? 'is-ready' : '' }, icon(ok ? 'CircleCheck' : 'Hourglass', { size: 18 }), h('span', null, names[i], s === ctx.seat ? ' (tu)' : ''), h('span', { class: 'sr' }, ok ? ': pronto' : ': non ancora pronto'));
      })));

    const tc = tripCost(st.summaries);
    const tetto = CONFIG.budgetMaxEur;
    const hasCap = typeof tetto === 'number';
    const budgetCard = h('section', { class: 'card stack budget-total' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Wallet')), h('h2', null, 'Spesa del viaggio')),
      tc.plans === 4
        ? h('p', null, `${tc.total} € a persona (somma dei 4 piani)${hasCap ? `, su un tetto di ${tetto} €` : ''}.`)
        : [h('p', null, `Il tuo piano: ${Number.isInteger(st.summaries?.[ctx.seat]?.costEur) ? st.summaries[ctx.seat].costEur : 0} € a persona.`), h('p', { class: 'hint' }, 'Il totale compare quando tutti e 4 i piani sono pronti.')], // prima, il totale con i nomi dei pronti farebbe dedurre il costo di un piano altrui
      tc.plans === 4 && hasCap && tc.total > tetto ? h('p', { class: 'alert alert--warn', role: 'status' }, `Il totale supera il tetto di ${tc.total - tetto} €: conviene tagliare qualche tappa a pagamento.`) : null,
      h('p', { class: 'hint' }, 'Solo le tappe: pasti e benzina non sono compresi.'));

    // Un piano sbloccato: tappe con orari stimati e costi, alternative, link di navigazione
    const planCard = (k) => {
      const e = byShift[k];
      if (!e) return h('section', { class: 'person-card is-sealed' }, h('h2', null, TURN_NAMES[k]), h('p', { class: 'hint' }, 'Ancora bloccato'));
      const tl = timesOf(ctx, e, render);
      const alts = e.alts;
      return h('section', { class: 'person-card is-open', 'data-zone': e.zone },
        h('div', { class: 'person-card-head' }, avatar(e.name), h('div', { class: 'stack tight' }, h('h2', null, `${TURN_NAMES[k]}, Fetta ${ZONES[e.zone].name}`), h('p', { class: 'hint' }, `di ${e.name}${e.seat === ctx.seat ? ' (tu)' : ''}`)), zoneTag(e.zone)),
        h('p', { class: 'eyebrow' }, hours(st.trip.shifts[k])),
        e.loading ? h('p', { class: 'hint' }, 'Carico...')
          : e.secret ? h('p', { class: 'hint' }, 'Piano ancora segreto.')
          : !e.stops.length ? h('p', { class: 'hint' }, 'Nessuna tappa inserita.')
          : [h('ol', { class: 'timeline' }, e.stops.map((y, n) => {
              const t = tl?.items[n];
              const extra = [y.dur ? `sosta ${y.dur} min` : '', y.tag ? TAG_LABELS[y.tag] || '' : '', stopCost(y) ? `${stopCost(y)} € a persona` : ''].filter(Boolean).join(' · ');
              return h('li', { class: 'tl-item' },
                h('span', { class: 'tl-time' }, t ? `~${fmtHM(Math.round(t.arrive))}` : ''),
                h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, n + 1)),
                h('div', { class: 'tl-body' }, h('div', { class: 'tl-title' }, h('strong', null, y.name), levelBadge(y.check)), extra ? h('p', { class: 'tl-clock' }, extra) : null, y.note ? h('p', { class: 'tl-note' }, y.note) : null));
            })),
            h('p', { class: 'plan-cost' }, `Costo delle tappe: ${planCost(e.stops)} € a persona`),
            tl ? h('p', { class: 'hint' }, `Orari stimati, fine verso le ${fmtHM(Math.round(tl.end))}.`) : null,
            mapsBlock(e)],
        !alts.length ? null : h('details', { class: 'disclosure alt-more', open: openAlts.has(k), ontoggle: (ev) => { if (ev.target.open) openAlts.add(k); else openAlts.delete(k); } },
          h('summary', null, `${alts.length} ${alts.length === 1 ? 'alternativa' : 'alternative'} al piano`),
          h('ul', { class: 'alt-rows' }, alts.map((alt) => h('li', null,
            h('strong', null, alt.title),
            h('span', { class: 'hint' }, alt.stops.length ? `${alt.stops.map((y) => y.name).join(' → ')}${planCost(alt.stops) ? ` · ${planCost(alt.stops)} € a persona` : ''}` : 'Nessuna tappa'))))));
    };

    // "Rivela tutto": voto a 4, in fondo e discreto
    const voters = SEATS.map((v) => avatar(names[SEATS.indexOf(v)], votes.includes(v) ? 'is-voted' : ''));
    const voteCard = all ? null : h('section', { class: 'vote-small stack tight' },
      h('div', { class: 'vote-small-row' }, h('div', { class: 'vote-avatars' }, voters),
        h('button', { class: 'btn btn--secondary btn--sm', type: 'button', disabled: iVoted, onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; try { await ctx.store.vote(ctx.code, ctx.seat); } catch (err) { btn.disabled = false; voteErr = err.message || 'Non sono riuscito a registrare il voto.'; render(); } } },
          icon(iVoted ? 'Check' : 'Eye', { size: 16 }), iVoted ? 'Hai votato' : 'Rivela tutto')),
      voteErr ? h('p', { class: 'alert', role: 'alert' }, voteErr) : null,
      h('p', { class: 'hint', role: 'status' }, `Rivela tutto: serve il voto di tutti e 4 (${votes.length} su 4${votes.length ? `: ${votes.map((v) => names[SEATS.indexOf(v)]).join(', ')}` : ''}). Apre tutti i turni insieme.`));
    const items = entries.filter((e) => e.stops.length).map((e) => ({ label: `${e.name}: ${TURN_NAMES[e.shiftKey]}`, zone: e.zone, stops: e.stops }));
    const mapCard = !all || !items.length ? null : h('section', { class: 'map-card' }, mapEl,
      h('ul', { class: 'map-legend' }, items.map((it) => h('li', null, h('span', { class: 'swatch', 'data-zone': it.zone }), it.label))));

    view.append(...[
      h('header', { class: 'page-head' }, h('h1', null, 'Piani'),
        h('p', { class: 'hint' }, 'Fetta, turno e piano degli altri si aprono quando almeno 2 persone sbloccano quel turno.')),
      h('div', { class: 'split' },
        h('div', { class: 'stack' }, readyCard, all ? null : unlockPanel(ctx), budgetCard, h('div', { class: 'stack' }, SHIFT_KEYS.map(planCard)), voteCard),
        mapCard ? h('div', { class: 'split-aside' }, mapCard) : null)].filter(Boolean));
    // la mappa si ridisegna solo se cambiano gli itinerari visibili
    const key = JSON.stringify(items.map((i) => [i.label, i.stops.map((y) => [y.lat, y.lng, y.dur])]));
    if (!mapCard) { map?.remove(); map = null; mapKey = ''; }
    else if (key !== mapKey) { map?.remove(); map = routesMap(mapEl, items); mapKey = key; }
    else map?.invalidateSize({ animate: false });
  }

  render();
  return { update() { render(); }, destroy() { rw.destroy(); map?.remove(); } };
}
