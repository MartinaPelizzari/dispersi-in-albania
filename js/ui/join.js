// Ingresso: il viaggio è uno solo, con 4 persone fisse. "Chi sei?", poi PIN (nuovo, ripetuto, oppure quello già scelto).
import { CONFIG, DEMO } from '../config.js';
import { SEATS } from '../logic.js';
import { demoKeysToClear } from '../keys.js';
import { h, clear, icon, logo, avatar, ask } from './dom.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  const pinRe = new RegExp(`^\\d{${CONFIG.pinLength}}$`);
  let info = null;
  let chosen = null;

  const hero = h('section', { class: 'hero' },
    logo('eagle'),
    h('h1', null, 'Dispersi in Albania'),
    h('p', null, 'Quattro amici, un\'auto, due giorni a Tirana. Ognuno pesca una fetta e prepara in segreto la sua avventura: il turno lo decide l\'app e gli altri scoprono i piani solo quando tocca a te.'),
    h('div', { class: 'mission-meta' }, h('span', { class: 'meta-pill' }, icon('CalendarDays', { size: 16 }), '5-6 dicembre 2026, Tirana')));
  // In demo i posti occupati da prove precedenti si liberano svuotando i dati locali
  const resetDemo = async () => {
    if (!await ask('Ricominciare la demo da zero? Spariscono persone, PIN, fette e piani salvati su questo dispositivo.', { ok: 'Ricomincia', danger: true })) return;
    try {
      for (const k of demoKeysToClear(Object.keys(localStorage))) localStorage.removeItem(k); // solo chiavi demo
    } catch { /* niente */ }
    location.reload();
  };
  const demoNote = DEMO ? h('div', { class: 'stack' },
    h('p', { class: 'alert alert--info', role: 'note' }, 'Modalità demo: i dati restano su questo dispositivo e l\'AI è simulata.'),
    h('button', { class: 'btn btn--secondary btn--block', type: 'button', onclick: resetDemo }, icon('RotateCcw', { size: 18 }), 'Ricomincia la demo da zero')) : null;
  const form = h('div', { class: 'entry-form' });
  view.append(h('div', { class: 'entry' }, h('div', { class: 'entry-side' }, hero, demoNote), form));

  async function load() {
    clear(form);
    form.append(h('p', { class: 'hint' }, 'Carico...'));
    try {
      info = await ctx.store.peekTrip(CONFIG.tripId);
    } catch (err) {
      clear(form);
      form.append(h('p', { class: 'alert', role: 'alert' }, `Non riesco a collegarmi al viaggio. Controlla la connessione e tocca Riprova. (${err.code || err.message})`),
        h('button', { class: 'btn btn--secondary btn--block', type: 'button', onclick: load }, 'Riprova'));
      return;
    }
    pick();
  }

  // Scelta della persona: 4 grandi card-avatar
  function pick() {
    clear(form);
    chosen = null;
    form.append(h('section', { class: 'card stack' },
      h('h2', null, 'Chi sei?'),
      h('p', { class: 'hint' }, 'Tocca il tuo nome. Se è la prima volta scegli un PIN; se sei già dentro inserisci quello che avevi scelto.'),
      h('div', { class: 'people-pick' }, SEATS.map((s, i) => {
        const taken = !!info.seats[s];
        return h('button', { class: 'person-pick', type: 'button', onclick: () => choose(s) },
          avatar(info.names[i]), h('strong', null, info.names[i]), h('small', null, taken ? 'già dentro' : 'libero'));
      }))));
  }

  async function choose(s) {
    const name = info.names[SEATS.indexOf(s)];
    const taken = !!info.seats[s];
    if (!taken && !await ask(`Sei davvero ${name}? Una volta scelto il posto, solo tu potrai rientrare con il PIN.`, { ok: `Sì, sono ${name}` })) return;
    chosen = s;
    pinForm(s, name, taken);
  }

  function pinForm(s, name, taken) {
    clear(form);
    const pin = h('input', { id: 'pin', class: 'input--pin', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: CONFIG.pinLength, pattern: `\\d{${CONFIG.pinLength}}` });
    const pin2 = h('input', { id: 'pin2', class: 'input--pin', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: CONFIG.pinLength });
    const out = h('p', { class: 'alert', role: 'alert' });
    const btn = h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit' }, taken ? 'Rientra' : 'Entra');
    form.append(h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      out.textContent = '';
      if (!pinRe.test(pin.value)) { out.textContent = `Il PIN è di ${CONFIG.pinLength} cifre.`; return; }
      if (!taken && pin2.value !== pin.value) { out.textContent = 'I due PIN non coincidono.'; return; }
      btn.disabled = true;
      try {
        await ctx.store.join(CONFIG.tripId, s, pin.value);
        ctx.joined(CONFIG.tripId, s);
      } catch (err) {
        out.textContent = err.code === 'bad-pin' ? 'PIN sbagliato per questo posto.' : err.message;
        btn.disabled = false;
      }
    } },
    h('div', { class: 'row' }, avatar(name), h('h2', null, taken ? `Bentornato, ${name}` : `Ciao, ${name}`)),
    h('div', { class: 'field' }, h('label', { for: 'pin' }, taken ? 'Il tuo PIN' : `Scegli un PIN di ${CONFIG.pinLength} cifre`), pin,
      h('p', { class: 'note' }, taken ? 'È il PIN che avevi scelto: serve per rientrare da un altro dispositivo.' : 'Ti serve per rientrare da un altro telefono. Non lo vede nessuno.')),
    taken ? null : h('div', { class: 'field' }, h('label', { for: 'pin2' }, 'Ripeti il PIN'), pin2),
    out, btn,
    h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: pick }, 'Non sono io')));
    pin.focus();
  }

  load();
  return { update() {}, destroy() {} };
}
