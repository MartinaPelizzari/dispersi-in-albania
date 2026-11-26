// Sala d'attesa, estrazione e animazione di sorteggio (carte che si girano).
import { SEATS } from '../logic.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_NAMES, lc, hours, copyText } from './dom.js';

const seenKey = (code, seat) => `dispersi:seen-draw:${code}:${seat}`;
const seen = (code, seat) => { try { return localStorage.getItem(seenKey(code, seat)) === '1'; } catch { return false; } };
const markSeen = (code, seat) => { try { localStorage.setItem(seenKey(code, seat), '1'); } catch { /* niente */ } };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  let animating = false;
  let timers = [];
  let lastKey = '';

  function waiting() {
    const st = ctx.state;
    const names = st.trip.names;
    const joined = SEATS.filter((s) => st.seats[s]).length;
    const missing = 4 - joined === 1 ? 'Manca 1 persona' : `Mancano ${4 - joined} persone`;
    const msg = h('p', { class: 'msg', role: 'alert' });
    const btn = h('button', { class: 'btn big', type: 'button', disabled: joined < 4, onclick: async () => {
      btn.disabled = true; msg.textContent = '';
      try { await ctx.store.runDraw(ctx.code); } catch (e) { msg.textContent = `Estrazione non riuscita: ${e.message}`; btn.disabled = false; }
    } }, joined < 4 ? missing : 'Estrai!');
    return [
      h('section', { class: 'card stack' },
        h('h2', null, 'Sala d\'attesa'),
        h('p', null, 'L\'estrazione si fa una volta sola, quando ci siete tutti e 4. Dai il codice agli altri:'),
        h('p', { class: 'code' }, ctx.code),
        h('button', { class: 'btn ghost', type: 'button', onclick: async (e) => { e.target.textContent = (await copyText(ctx.code)) ? 'Copiato!' : 'Copialo a mano'; } }, 'Copia il codice'),
        h('p', { class: 'note', role: 'status' }, joined < 4 ? `${missing}.` : 'Ci siete tutti e 4.'),
        h('ul', { class: 'seats' }, SEATS.filter((s) => st.seats[s]).map((s) => h('li', { class: 'in' },
          h('span', { class: 'dot', 'aria-hidden': 'true' }), names[SEATS.indexOf(s)],
          h('small', null, s === ctx.seat ? ' (sei tu)' : ' è dentro'))))),
      msg, btn,
      h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
        if (!confirm('Liberare il tuo posto e tornare alla scelta del nome?')) return;
        try { await ctx.release(); } catch (e) { msg.textContent = `Non riesco a liberare il posto: ${e.message}`; }
      } }, 'Non sono io, cambia posto'),
    ];
  }

  // Estrazione: si gira solo la carta di chi guarda. Le altre restano coperte ("segreto"): nessuna fetta o turno altrui arriva al client.
  function reveal() {
    const st = ctx.state;
    const mine = st.mine;
    clear(view);
    animating = true;
    const z = ZONES[mine.zone];
    const cards = SEATS.map((s, i) => (s === ctx.seat
      ? h('div', { class: 'flip', style: `--c:${z.color}` },
        h('div', { class: 'inner' },
          h('div', { class: 'face back', 'aria-hidden': 'true' }, '?'),
          h('div', { class: 'face front' },
            h('strong', null, st.trip.names[i]),
            h('span', { class: 'zone' }, z.name),
            h('span', null, SHIFT_NAMES[mine.shift]),
            h('small', null, hours(st.trip.shifts[mine.shift])))))
      : h('div', { class: 'flip secret' },
        h('div', { class: 'inner' },
          h('div', { class: 'face back' }, h('strong', null, st.trip.names[i]), h('span', null, 'segreto'))))));
    const go = h('button', { class: 'btn big', type: 'button', hidden: true, onclick: () => { markSeen(ctx.code, ctx.seat); ctx.go('/missione'); } }, 'Vai alla mia missione');
    const live = h('p', { class: 'note', role: 'status' }, 'Si sorteggia...');
    view.append(h('section', { class: 'card stack center' }, h('h2', null, 'Estrazione!'), live), h('div', { class: 'flips' }, cards), go);
    const mineCard = cards[SEATS.indexOf(ctx.seat)];
    timers.push(setTimeout(() => mineCard.classList.add('on'), reduced() ? 0 : 900));
    timers.push(setTimeout(() => {
      go.hidden = false; go.focus();
      live.textContent = `Hai pescato: fetta ${z.name}, ${lc(SHIFT_NAMES[mine.shift])}.`;
    }, reduced() ? 0 : 1800));
  }

  function render() {
    const st = ctx.state;
    if (st.drawn) {
      if (animating) return;
      if (seen(ctx.code, ctx.seat)) { ctx.go('/missione'); return; }
      reveal();
      return;
    }
    const key = SEATS.map((s) => !!st.seats[s]).join();
    if (key === lastKey && view.firstChild) return;
    lastKey = key;
    clear(view);
    view.append(...waiting());
  }

  render();
  return {
    update: render,
    destroy() { timers.forEach(clearTimeout); },
  };
}
