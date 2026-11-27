// "La mia missione": fetta, turno (quando l'app lo ha deciso), vincoli, passaggio di consegne ricevuto, mappa.
import { CONFIG } from '../config.js';
import { SEATS, shiftDay, shiftPart } from '../logic.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_NAMES, SHIFT_WHEN, hours, fmtDay, icon } from './dom.js';
import { zoneMap } from './map.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  let map;
  let lastKey = '';

  function render() {
    const st = ctx.state;
    if (!st.drawn) { ctx.go('/lobby'); return; }
    const shift = st.slot?.shift || null;
    const ready = SEATS.filter((s) => st.summaries?.[s]).length;
    const iReady = !!st.summaries?.[ctx.seat];
    const key = JSON.stringify([st.mine, shift, ready, iReady, st.trip.names, st.trip.shifts, shift && st.handoffs?.[shiftDay(shift)]]);
    if (key === lastKey) return; // niente da ridisegnare: la mappa resta com'è
    lastKey = key;
    if (map) { map.remove(); map = null; }
    clear(view);
    const mine = st.mine;
    const z = ZONES[mine.zone];
    const part = shift ? shiftPart(shift) : null;
    const day = shift ? shiftDay(shift) : null;
    const sh = shift ? st.trip.shifts[shift] : null;
    const rawHandoff = part === 'B' ? st.handoffs?.[day] : null;
    const handoff = rawHandoff?.label === 'Nessun piano' ? null : rawHandoff;

    const rules = [];
    if (!shift) {
      rules.push('Prepara un piano di mezza giornata senza sapere se sarà di mattina o di pomeriggio, di sabato o di domenica: lo decide l\'app quando tutti e 4 hanno detto che il piano è pronto.');
      rules.push('Punta a 5-6 ore tra soste e guida, con una sosta pasto. Oltre 6 ore il piano entra solo in un turno pomeridiano, oltre 8 ore e mezza in nessun turno.');
      rules.push('A inizio dicembre il sole tramonta verso le 16: segna come "serve luce" le soste all\'aperto e come "meglio di sera" i locali, così l\'app le mette nel turno giusto.');
    } else if (part === 'A') {
      rules.push(`Entro le 15:00 l'auto deve trovarsi entro ${CONFIG.handoffMaxMin} minuti di guida da Tirana, così chi guida dopo di te può partire in qualunque direzione.`);
      rules.push('Il pranzo è nel tuo turno. Salva il piano: l\'app comunica a chi guida dopo di te solo dove sarà l\'auto, in modo approssimato.');
    } else {
      rules.push(`Devi essere di ritorno a Tirana entro le 23:30: la cena e il tempo di rientro sono nel tuo turno${day === 'sat' ? ', e si dorme a Tirana' : ' (è l\'ultima sera)'}.`);
    }
    rules.push(`Le tappe devono stare nella tua fetta (settore di 90° attorno a Tirana, fino a ${CONFIG.radiusKm} km). La fascia urbana entro ${CONFIG.urbanKm} km dal centro va bene per tutti.`);
    if (mine.zone === 'O') rules.push('Attenzione: la fetta Ovest è corta, la costa è a circa 35 km da Tirana. Puntate su mare, Durrës e dintorni.');

    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const pill = (ic, ...kids) => h('span', { class: 'meta-pill' }, icon(ic, { size: 16 }), ...kids);
    const meta = shift
      ? h('div', { class: 'mission-meta' }, pill('CalendarDays', cap(fmtDay(sh.start))), pill('Clock', h('span', { class: 'mono' }, hours(sh))), h('span', { class: 'meta-pill' }, `Turno ${part}`))
      : h('div', { class: 'mission-meta' }, pill('Hourglass', 'Turno da decidere'));
    const missionCard = h('section', { class: 'mission-card', 'data-zone': mine.zone },
      h('div', { class: 'mission-top' },
        h('div', { class: 'stack tight' }, h('p', { class: 'eyebrow' }, 'La tua missione'), h('span', { class: 'stamp' }, 'Riservato')),
        h('span', { class: 'zone-disc', 'aria-hidden': 'true' }, z.key)),
      h('h1', null, `Fetta ${z.name}`),
      meta,
      shift ? null : h('p', { class: 'lead small' }, 'Il turno lo assegna l\'app, dopo che tutti hanno preparato il loro piano.'));

    // Stato della pianificazione: attesa dei piani, oppure il turno assegnato e da dove si parte
    let turnCard;
    if (shift) {
      const from = part === 'A' ? 'Tirana' : (handoff ? handoff.label : 'Tirana');
      turnCard = h('section', { class: 'card stack' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('CalendarCheck')), h('h2', null, 'Il tuo turno')),
        h('p', { class: 'lead' }, `Il tuo piano va ${SHIFT_WHEN[shift]}.`),
        h('p', null, `Partirai da: ${from}.`));
    } else if (ready === 4) {
      turnCard = h('section', { class: 'card stack', role: 'status' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, h('span', { class: 'is-loading' }, icon('LoaderCircle'))), h('h2', null, 'Incastro i vostri piani')),
        h('p', null, 'L\'app sta incastrando i vostri piani nei quattro turni...'));
      turnCard.querySelector('svg')?.classList.add('spin');
    } else {
      turnCard = h('section', { class: 'card stack', role: 'status' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Hourglass')), h('h2', null, 'Il turno non è ancora deciso')),
        h('p', null, `${ready} su 4 piani pronti${iReady ? ': il tuo è pronto, aspettiamo gli altri' : ''}.`),
        h('p', { class: 'hint' }, 'Quando saranno pronti tutti e 4, l\'app assegna i turni e ti dice quando parti.'));
    }

    const actions = h('div', { class: 'actions' },
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => ctx.go('/tappe') }, icon('Route'), 'Pianifica le tappe'),
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => ctx.go('/chat') }, icon('Sparkles'), 'Chiedi all\'AI'));
    const fact = (b, t) => h('div', { class: 'fact' }, h('b', null, b), h('span', null, t));
    const handoffCard = part !== 'B' ? null : h('section', { class: 'card stack' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Car')), h('h2', null, 'Passaggio di consegne')),
      handoff
        ? [h('div', { class: 'facts' }, fact(`${handoff.end}`, 'ora circa'), fact(`${handoff.km} km`, 'da Tirana'), fact(`${handoff.min} min`, 'di guida')),
          h('p', null, `Il turno prima del tuo finisce intorno alle ${handoff.end} vicino a ${handoff.label}, a circa ${handoff.km} km da Tirana (${handoff.min} minuti di guida). L'area è approssimata, il riquadro rosso sulla mappa.`),
          handoff.late ? h('p', { class: 'alert alert--warn' }, 'Attenzione: prevede di finire dopo le 15:00, quindi l\'auto potrebbe arrivare in ritardo.') : null]
        : h('p', { class: 'alert alert--info' }, 'Il turno prima del tuo non ha ancora salvato il suo piano, quindi per ora non c\'è un passaggio di consegne. Se non cambia nulla, parti da Tirana alle 15:00.'));
    const sw = (cls, text) => h('li', null, h('span', { class: `swatch ${cls}`, 'data-zone': mine.zone }), text);
    const mapCard = h('section', { class: 'map-card', 'data-zone': mine.zone },
      h('div', { class: 'map', id: 'mapbox', role: 'img', 'aria-label': `Mappa della fetta ${z.name}` }),
      h('ul', { class: 'map-legend' }, sw('', `Fetta ${z.name}`), sw('swatch--urban', 'Tirana, fascia urbana'), handoff ? sw('swatch--area', 'Area dell\'auto') : null));
    const rulesCard = h('section', { class: 'card stack', 'data-zone': mine.zone }, h('h2', null, 'Vincoli'), h('ul', { class: 'rules' }, rules.map((r) => h('li', null, r))));
    view.append(h('div', { class: 'split' },
      h('div', { class: 'stack' }, missionCard, turnCard, actions, handoffCard, rulesCard),
      h('div', { class: 'split-aside' }, mapCard)));
    map = zoneMap(view.querySelector('#mapbox'), mine.zone, { handoff });
  }

  render();
  return { update: render, destroy() { map?.remove(); } };
}
