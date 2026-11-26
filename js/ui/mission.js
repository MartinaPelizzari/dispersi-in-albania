// "La mia missione": fetta, turno, orari, vincoli, passaggio di consegne ricevuto, mappa.
import { CONFIG } from '../config.js';
import { SEATS, shiftDay, shiftPart } from '../logic.js';
import { ZONES, gatePoint } from '../zone.js';
import { h, clear, SHIFT_NAMES, lc, hours } from './dom.js';
import { zoneMap } from './map.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  let map;
  let lastKey = '';

  function render() {
    const st = ctx.state;
    if (!st.draw) { ctx.go('/lobby'); return; }
    const key = JSON.stringify([st.draw, st.trip.names, st.trip.shifts, st.handoffs?.[shiftDay(st.draw[ctx.seat].shift)]]);
    if (key === lastKey) return; // niente da ridisegnare: la mappa resta com'è
    lastKey = key;
    if (map) { map.remove(); map = null; }
    clear(view);
    const mine = st.draw[ctx.seat];
    const z = ZONES[mine.zone];
    const part = shiftPart(mine.shift);
    const day = shiftDay(mine.shift);
    const sh = st.trip.shifts[mine.shift];
    const rawHandoff = part === 'B' ? st.handoffs?.[day] : null;
    const handoff = rawHandoff?.label === 'Nessun piano' ? null : rawHandoff;
    const otherShift = day + (part === 'A' ? 'B' : 'A');
    const otherSeat = SEATS.find((s) => st.draw[s].shift === otherShift);
    const gate = part === 'A' ? gatePoint(st.draw[otherSeat].zone) : null;

    const rules = [];
    if (part === 'A') {
      rules.push(`Entro le 15:00 l'auto deve essere in un punto da cui il turno B possa partire: al massimo ${CONFIG.handoffMaxMin} minuti di guida dalla "porta" della fetta ${ZONES[st.draw[otherSeat].zone].name} (il punto giallo sulla mappa).`);
      rules.push('Il pranzo è nel tuo turno. Salva il piano: l\'app comunica al turno B solo dove sarà l\'auto, in modo approssimato.');
    } else {
      rules.push(`Devi essere di ritorno a Tirana entro le 23:30: la cena e il tempo di rientro sono nel tuo turno${day === 'sat' ? ', e si dorme a Tirana' : ' (è l\'ultima sera)'}.`);
    }
    rules.push(`Le tappe devono stare nella tua fetta (settore di 90° attorno a Tirana, fino a ${CONFIG.radiusKm} km). La fascia urbana entro ${CONFIG.urbanKm} km dal centro va bene per tutti.`);
    if (mine.zone === 'O') rules.push('Attenzione: la fetta Ovest è corta, la costa è a circa 35 km da Tirana. Puntate su mare, Durrës e dintorni.');

    view.append(...[
      h('section', { class: 'card mission', style: `--c:${z.color}` },
        h('p', { class: 'eyebrow' }, 'La tua missione'),
        h('h1', null, `Fetta ${z.name}`),
        h('p', { class: 'lead' }, `${SHIFT_NAMES[mine.shift]}, ${hours(sh)}`),
        h('p', null, part === 'A' ? 'Partenza da Tirana, mattina, pranzo e primo pomeriggio.' : (handoff ? '' : 'Partenza da Tirana alle 15:00, a meno che il turno A non lasci l\'auto altrove.'))),
      part === 'B' ? h('section', { class: 'card' },
        h('h2', null, 'Passaggio di consegne'),
        handoff
          ? h('p', null, `Dalle ${handoff.end} l'auto ti aspetta nei dintorni di ${handoff.label}, a circa ${handoff.km} km da Tirana (${handoff.min} minuti di guida). L'area è approssimata, il riquadro rosso sulla mappa: non conosci le tappe del turno A.${handoff.late ? ' Attenzione: il turno A prevede di finire dopo le 15:00, quindi l\'auto potrebbe arrivare in ritardo.' : ''}`)
          : h('p', null, 'Il turno A non ha ancora salvato il suo piano, quindi per ora non c\'è un passaggio di consegne. Se non cambia nulla, parti da Tirana alle 15:00.')) : null,
      h('section', { class: 'card' }, h('h2', null, 'Vincoli'), h('ul', null, rules.map((r) => h('li', null, r)))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => ctx.go('/tappe') }, 'Pianifica le tappe'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.go('/chat') }, 'Chiedi all\'AI')),
      h('div', { class: 'map', id: 'mapbox', role: 'img', 'aria-label': `Mappa della fetta ${z.name}` }),
      h('section', { class: 'card' },
        h('h2', null, 'Chi fa cosa'),
        h('p', { class: 'note' }, 'Fetta e turno di tutti sono pubblici. Le tappe no, fino alla rivelazione.'),
        h('ul', { class: 'plain' }, SEATS.map((s, i) => h('li', null,
          h('strong', null, st.trip.names[i]), `: ${ZONES[st.draw[s].zone].name}, ${lc(SHIFT_NAMES[st.draw[s].shift])}`, s === ctx.seat ? ' (tu)' : '')))),
    ].filter(Boolean));
    map = zoneMap(view.querySelector('#mapbox'), mine.zone, { handoff, gate });
  }

  render();
  return { update: render, destroy() { map?.remove(); } };
}
