// Ingresso: crea un viaggio con 4 nomi oppure entra con codice, nome e PIN.
import { CONFIG, DEMO } from '../config.js';
import { SEATS } from '../logic.js';
import { h, clear, copyText } from './dom.js';

export function mount(root, ctx) {
  let tab = 'entra';
  let prefill = '';
  try { prefill = localStorage.getItem('dispersi:lastcode') || ''; } catch { /* niente */ }
  const view = h('div', { class: 'stack' });
  root.append(view);

  const pinRe = new RegExp(`^\\d{${CONFIG.pinLength}}$`);

  function tabs() {
    const t = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), class: 'tab' + (tab === id ? ' on' : ''), onclick: () => { tab = id; draw(); } }, label);
    return h('div', { class: 'tablist', role: 'tablist' }, t('entra', 'Entra in un viaggio'), t('crea', 'Crea un viaggio'));
  }

  function draw() {
    clear(view);
    view.append(
      h('section', { class: 'card hero' },
        h('h1', null, 'Dispersi in Albania'),
        h('p', null, 'Quattro amici, un\'auto, due giorni a Tirana. Ognuno pesca una fetta e un turno e prepara in segreto la sua avventura: gli altri la scoprono solo quando tocca a lui.'),
        DEMO ? h('p', { class: 'note' }, 'Modalità demo: i dati restano su questo dispositivo e l\'AI è simulata.') : null),
      tabs(),
      tab === 'entra' ? enter() : create(),
    );
  }

  // ---------- Crea ----------
  function create() {
    const inputs = [0, 1, 2, 3].map((i) => h('input', { id: `n${i}`, type: 'text', required: true, maxlength: 20, autocomplete: 'off', placeholder: `Nome ${i + 1}` }));
    const msg = h('p', { class: 'msg', role: 'alert' });
    const form = h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const names = inputs.map((i) => i.value.trim());
      if (names.some((n) => !n)) { msg.textContent = 'Servono tutti e 4 i nomi.'; return; }
      if (new Set(names.map((n) => n.toLowerCase())).size < 4) { msg.textContent = 'I nomi devono essere diversi.'; return; }
      btn.disabled = true; msg.textContent = '';
      try {
        const code = await ctx.store.createTrip(names);
        done(code);
      } catch (err) {
        msg.textContent = `Non sono riuscito a creare il viaggio: ${err.message}`;
        btn.disabled = false;
      }
    } },
    h('h2', null, 'Chi viene in Albania?'),
    h('p', { class: 'note' }, 'Scrivi i 4 nomi: ognuno poi sceglierà il suo e un PIN personale.'),
    ...inputs.map((inp, i) => h('div', { class: 'field' }, h('label', { for: inp.id }, `Persona ${i + 1}`), inp)),
    msg);
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Crea il viaggio');
    form.append(btn);
    return form;
  }

  function done(code) {
    clear(view);
    view.append(h('section', { class: 'card stack center' },
      h('h2', null, 'Viaggio creato!'),
      h('p', null, 'Il codice da dare agli altri tre è:'),
      h('p', { class: 'code', 'aria-label': `Codice ${code.split('').join(' ')}` }, code),
      h('button', { class: 'btn ghost', type: 'button', onclick: async (e) => { e.target.textContent = (await copyText(code)) ? 'Copiato!' : 'Copialo a mano'; } }, 'Copia il codice'),
      h('button', { class: 'btn', type: 'button', onclick: () => { prefill = code; tab = 'entra'; draw(); } }, 'Entra ora')));
  }

  // ---------- Entra ----------
  function enter() {
    let info = null;
    let chosen = null;
    const box = h('div', { class: 'stack' });
    const code = h('input', { id: 'code', type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', value: prefill, placeholder: 'es. k7m2xp' });
    const msg = h('p', { class: 'msg', role: 'alert' });

    async function lookup(e) {
      e?.preventDefault();
      const c = code.value.trim().toLowerCase();
      msg.textContent = '';
      clear(box);
      if (!c) { msg.textContent = 'Scrivi il codice del viaggio.'; return; }
      try {
        info = await ctx.store.peekTrip(c);
      } catch (err) { msg.textContent = `Non riesco a leggere il viaggio: ${err.message}`; return; }
      if (!info) { msg.textContent = 'Nessun viaggio con questo codice.'; return; }
      showSeats(c);
    }

    function showSeats(c) {
      clear(box);
      chosen = null;
      const pin = h('input', { id: 'pin', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: CONFIG.pinLength, pattern: `\\d{${CONFIG.pinLength}}` });
      const pinLabel = h('label', { for: 'pin' }, 'PIN');
      const pinHelp = h('p', { class: 'note', id: 'pinhelp' });
      pin.setAttribute('aria-describedby', 'pinhelp');
      const pin2 = h('input', { id: 'pin2', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: CONFIG.pinLength });
      const pin2Field = h('div', { class: 'field', hidden: true }, h('label', { for: 'pin2' }, 'Ripeti il PIN'), pin2);
      const out = h('p', { class: 'msg', role: 'alert' });
      const setHelp = () => {
        pin2Field.hidden = !chosen || !!info.seats[chosen];
        const taken = chosen && info.seats[chosen];
        pinLabel.textContent = taken ? 'Il tuo PIN' : `Scegli un PIN di ${CONFIG.pinLength} cifre`;
        pinHelp.textContent = taken
          ? 'Questo posto è già occupato: se sei tu, inserisci il PIN che avevi scelto (serve per rientrare da un altro telefono).'
          : 'Ti serve per rientrare da un altro telefono. Non lo vede nessuno.';
      };
      const radios = SEATS.map((s, i) => {
        const taken = !!info.seats[s];
        return h('label', { class: 'radio' },
          h('input', { type: 'radio', name: 'seat', value: s, onchange: () => { chosen = s; setHelp(); } }),
          h('span', null, info.names[i], taken ? h('small', null, ' (già dentro)') : null));
      });
      const btn = h('button', { class: 'btn', type: 'submit' }, 'Entra');
      box.append(h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        out.textContent = '';
        if (!chosen) { out.textContent = 'Scegli il tuo nome.'; return; }
        if (!pinRe.test(pin.value)) { out.textContent = `Il PIN è di ${CONFIG.pinLength} cifre.`; return; }
        if (!info.seats[chosen]) {
          if (pin2.value !== pin.value) { out.textContent = 'I due PIN non coincidono.'; return; }
          const name = info.names[SEATS.indexOf(chosen)];
          if (!confirm(`Sei davvero ${name}? Una volta scelto il posto, solo tu potrai rientrare con il PIN.`)) return;
        }
        btn.disabled = true;
        try {
          await ctx.store.join(c, chosen, pin.value);
          try { localStorage.setItem('dispersi:lastcode', c); } catch { /* niente */ }
          ctx.joined(c, chosen);
        } catch (err) {
          out.textContent = err.code === 'bad-pin' ? 'PIN sbagliato per questo posto.' : err.message;
          btn.disabled = false;
        }
      } },
      h('fieldset', null, h('legend', null, 'Chi sei?'), ...radios),
      h('div', { class: 'field' }, pinLabel, pin, pinHelp),
      pin2Field,
      out, btn));
      setHelp();
    }

    const form = h('form', { class: 'card stack', onsubmit: lookup },
      h('h2', null, 'Codice del viaggio'),
      h('div', { class: 'field' }, h('label', { for: 'code' }, 'Codice'), code),
      msg,
      h('button', { class: 'btn', type: 'submit' }, 'Cerca il viaggio'));
    const wrap = h('div', { class: 'stack' }, form, box);
    if (prefill) setTimeout(lookup, 0);
    return wrap;
  }

  draw();
  return { update() {}, destroy() {} };
}
