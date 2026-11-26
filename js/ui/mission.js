// "La mia missione": fetta, turno, orari, vincoli, passaggio di consegne ricevuto, mappa.
import { CONFIG } from '../config.js';
import { shiftDay, shiftPart } from '../logic.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_NAMES, hours } from './dom.js';
import { zoneMap } from './map.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  let map;
  let lastKey = '';

  function render() {
    const st = ctx.state;
    if (!st.drawn) { ctx.go('/lobby'); return; }
    const key = JSON.stringify([st.mine, st.trip.names, st.trip.shifts, st.handoffs?.[shiftDay(st.mine.shift)]]);
    if (key === lastKey) return; // niente da ridisegnare: la mappa resta com'è
    lastKey = key;
    if (map) { map.remove(); map = null; }
    clear(view);
    const mine = st.mine;
    const z = ZONES[mine.zone];
    const part = shiftPart(mine.shift);
    const day = shiftDay(mine.shift);
    const sh = st.trip.shifts[mine.shift];
    const rawHandoff = part === 'B' ? st.handoffs?.[day] : null;
    const handoff = rawHandoff?.label === 'Nessun piano' ? null : rawHandoff;

    const rules = [];
    if (part === 'A') {
      rules.push(`Entro le 15:00 l'auto deve trovarsi entro ${CONFIG.handoffMaxMin} minuti di guida da Tirana, così chi guida dopo di te può partire in qualunque direzione.`);
      rules.push('Il pranzo è nel tuo turno. Salva il piano: l\'app comunica a chi guida dopo di te solo dove sarà l\'auto, in modo approssimato.');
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
        h('p', null, part === 'A' ? 'Partenza da Tirana, mattina, pranzo e primo pomeriggio.' : (handoff ? '' : 'Partenza da Tirana alle 15:00, a meno che il turno prima del tuo non lasci l\'auto altrove.'))),
      part === 'B' ? h('section', { class: 'card' },
        h('h2', null, 'Passaggio di consegne'),
        handoff
          ? h('p', null, `Il turno prima del tuo finisce intorno alle ${handoff.end} vicino a ${handoff.label}, a circa ${handoff.km} km da Tirana (${handoff.min} minuti di guida). L'area è approssimata, il riquadro rosso sulla mappa.${handoff.late ? ' Attenzione: prevede di finire dopo le 15:00, quindi l\'auto potrebbe arrivare in ritardo.' : ''}`)
          : h('p', null, 'Il turno prima del tuo non ha ancora salvato il suo piano, quindi per ora non c\'è un passaggio di consegne. Se non cambia nulla, parti da Tirana alle 15:00.')) : null,
      h('section', { class: 'card' }, h('h2', null, 'Vincoli'), h('ul', null, rules.map((r) => h('li', null, r)))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => ctx.go('/tappe') }, 'Pianifica le tappe'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.go('/chat') }, 'Chiedi all\'AI')),
      h('div', { class: 'map', id: 'mapbox', role: 'img', 'aria-label': `Mappa della fetta ${z.name}` }),
    ].filter(Boolean));
    map = zoneMap(view.querySelector('#mapbox'), mine.zone, { handoff });
  }

  render();
  return { update: render, destroy() { map?.remove(); } };
}
