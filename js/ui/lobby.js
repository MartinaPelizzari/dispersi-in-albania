// Sala d'attesa, estrazione e animazione di sorteggio (carte che si girano).
import { SEATS } from '../logic.js';
import { ZONES } from '../zone.js';
import { localKey } from '../keys.js';
import { h, clear, icon, logo, avatar, ask } from './dom.js';

const seenKey = (code, seat) => localKey(`seen-draw:${code}:${seat}`);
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
    const msg = h('p', { class: 'alert', role: 'alert' });
    const btn = h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'button', disabled: joined < 4, onclick: async () => {
      btn.disabled = true; msg.textContent = '';
      try { await ctx.store.runDraw(ctx.code); } catch (e) { msg.textContent = `Estrazione non riuscita: ${e.message}`; btn.disabled = false; }
    } }, joined < 4 ? missing : [icon('Dices'), 'Estrai!']);
    // Solo chi è entrato ha un nome; chi manca resta un posto vuoto senza nome
    const crew = SEATS.filter((s) => st.seats[s]).map((s) => h('li', { class: 'in' },
      avatar(names[SEATS.indexOf(s)]),
      h('div', { class: 'stack tight' }, h('span', { class: 'crew-name' }, names[SEATS.indexOf(s)]), h('span', { class: 'crew-state' }, s === ctx.seat ? 'Sei tu' : 'È dentro'))));
    for (let i = joined; i < 4; i++) crew.push(h('li', { class: 'out' }, avatar('?'), h('div', { class: 'stack tight' }, h('span', { class: 'crew-name' }, 'In attesa'), h('span', { class: 'crew-state' }, 'Non ancora entrato'))));
    return [
      h('div', { class: 'stack' }, h('h1', null, 'Sala d\'attesa'), h('p', { class: 'hint' }, 'L\'estrazione si fa una volta sola, quando ci siete tutti e 4. Chi manca deve ancora entrare dal proprio telefono.')),
      h('ul', { class: 'crew', 'aria-label': 'Chi è dentro' }, crew),
      h('p', { class: 'note center', role: 'status' }, `${joined} su 4 a bordo${joined < 4 ? `. ${missing}.` : ''}`),
      msg, btn,
      h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: async () => {
        if (!await ask('Liberare il tuo posto e tornare alla scelta del nome?', { ok: 'Libera il posto', danger: true })) return;
        try { await ctx.release(); } catch (e) { msg.textContent = `Non riesco a liberare il posto: ${e.message}`; }
      } }, 'Non sono io, cambia posto'),
    ];
  }

  // Estrazione: si gira solo la carta di chi guarda. Le altre hanno solo il retro e il timbro "Segreto":
  // nessuna fetta o turno altrui arriva al client né finisce nel DOM.
  function reveal() {
    const st = ctx.state;
    const mine = st.mine;
    clear(view);
    animating = true;
    const z = ZONES[mine.zone];
    const back = () => h('div', { class: 'face face--back', 'aria-hidden': 'true' }, logo('eagle'), h('span', { class: 'face-brand' }, 'Dispersi'));
    const mineCard = h('div', { class: 'draw-card is-mine', role: 'listitem', style: '--i:0', 'data-zone': mine.zone },
      h('div', { class: 'draw-card-inner' },
        back(),
        h('div', { class: 'face face--front' },
          h('div', { class: 'mission-top' }, h('span', { class: 'eyebrow' }, 'A te'), h('span', { class: 'zone-disc', 'aria-hidden': 'true' }, z.key)),
          h('span', { class: 'face-zone' }, z.name),
          h('span', { class: 'face-shift' }, 'Il turno lo decide l\'app'),
          h('span', { class: 'face-hours mono' }, 'dopo i vostri piani'))),
      h('p', { class: 'draw-card-name' }, 'Tu'));
    const others = SEATS.filter((s) => s !== ctx.seat).map((s, n) => h('div', { class: 'draw-card secret', role: 'listitem', style: `--i:${n + 1}` },
      h('div', { class: 'draw-card-inner' }, back()),
      h('span', { class: 'stamp draw-stamp' }, 'Segreto'),
      h('p', { class: 'draw-card-name' }, st.trip.names[SEATS.indexOf(s)])));
    const deck = h('div', { class: 'deck is-dealing', role: 'list' }, mineCard, others);
    const go = h('button', { class: 'btn btn--primary btn--lg btn--block draw-go', type: 'button', hidden: true, onclick: () => { markSeen(ctx.code, ctx.seat); ctx.go('/missione'); } }, 'Vai alla mia missione', icon('ChevronRight'));
    const live = h('p', { class: 'hint', role: 'status' }, 'Si mescola...');
    view.append(h('section', { class: 'draw' }, h('h1', null, 'Estrazione'), live, deck, go));
    const at = (ms, fn) => timers.push(setTimeout(fn, reduced() ? 0 : ms));
    at(700, () => { deck.classList.remove('is-dealing'); deck.classList.add('is-shuffling'); });
    at(1800, () => { deck.classList.remove('is-shuffling'); mineCard.classList.add('is-lifted'); others.forEach((c) => c.classList.add('is-dim')); });
    at(2100, () => mineCard.classList.add('is-flipped'));
    at(3100, () => {
      others.forEach((c) => c.classList.add('is-sealed'));
      live.textContent = `Hai pescato: fetta ${z.name}.`;
    });
    at(3600, () => { go.hidden = false; go.focus(); });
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
