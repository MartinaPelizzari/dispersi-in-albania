// Sala d'attesa, estrazione e animazione di sorteggio (carte che si girano).
import { SEATS } from '../logic.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_NAMES, lc, hours, copyText } from './dom.js';

const seenKey = (code) => `dispersi:seen-draw:${code}`;
const seen = (code) => { try { return localStorage.getItem(seenKey(code)) === '1'; } catch { return false; } };
const markSeen = (code) => { try { localStorage.setItem(seenKey(code), '1'); } catch { /* niente */ } };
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
    const msg = h('p', { class: 'msg', role: 'alert' });
    const btn = h('button', { class: 'btn big', type: 'button', disabled: joined < 4, onclick: async () => {
      btn.disabled = true; msg.textContent = '';
      try { await ctx.store.runDraw(ctx.code); } catch (e) { msg.textContent = `Estrazione non riuscita: ${e.message}`; btn.disabled = false; }
    } }, joined < 4 ? `Mancano ${4 - joined} persone` : 'Estrai!');
    return [
      h('section', { class: 'card stack' },
        h('h2', null, 'Sala d\'attesa'),
        h('p', null, 'L\'estrazione si fa una volta sola, quando ci siete tutti e 4. Dai il codice agli altri:'),
        h('p', { class: 'code' }, ctx.code),
        h('button', { class: 'btn ghost', type: 'button', onclick: async (e) => { e.target.textContent = (await copyText(ctx.code)) ? 'Copiato!' : 'Copialo a mano'; } }, 'Copia il codice'),
        h('ul', { class: 'seats' }, SEATS.map((s, i) => h('li', { class: st.seats[s] ? 'in' : 'out' },
          h('span', { class: 'dot', 'aria-hidden': 'true' }), names[i],
          h('small', null, st.seats[s] ? (s === ctx.seat ? ' (sei tu)' : ' è dentro') : ' non ancora entrato'))))),
      msg, btn,
      h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
        if (!confirm('Liberare il tuo posto e tornare alla scelta del nome?')) return;
        try { await ctx.release(); } catch (e) { msg.textContent = `Non riesco a liberare il posto: ${e.message}`; }
      } }, 'Non sono io, cambia posto'),
    ];
  }

  function reveal() {
    const st = ctx.state;
    clear(view);
    animating = true;
    const cards = SEATS.map((s, i) => {
      const a = st.draw[s];
      const z = ZONES[a.zone];
      return h('div', { class: 'flip', style: `--c:${z.color}` },
        h('div', { class: 'inner' },
          h('div', { class: 'face back', 'aria-hidden': 'true' }, '?'),
          h('div', { class: 'face front' },
            h('strong', null, st.trip.names[i]),
            h('span', { class: 'zone' }, z.name),
            h('span', null, SHIFT_NAMES[a.shift]),
            h('small', null, hours(st.trip.shifts[a.shift])))));
    });
    const go = h('button', { class: 'btn big', type: 'button', hidden: true, onclick: () => { markSeen(ctx.code); ctx.go('/missione'); } }, 'Vai alla mia missione');
    const live = h('p', { class: 'note', role: 'status' }, 'Si sorteggia...');
    view.append(h('section', { class: 'card stack center' }, h('h2', null, 'Estrazione!'), live), h('div', { class: 'flips' }, cards), go);
    const step = reduced() ? 0 : 1100;
    cards.forEach((c, i) => timers.push(setTimeout(() => c.classList.add('on'), 600 + i * step)));
    timers.push(setTimeout(() => {
      go.hidden = false; go.focus();
      const mine = st.draw[ctx.seat];
      live.textContent = `A te è toccata la fetta ${ZONES[mine.zone].name}, ${lc(SHIFT_NAMES[mine.shift])}.`;
    }, 600 + 4 * step + 300));
  }

  function render() {
    const st = ctx.state;
    if (st.draw) {
      if (animating) return;
      if (seen(ctx.code)) { ctx.go('/missione'); return; }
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
