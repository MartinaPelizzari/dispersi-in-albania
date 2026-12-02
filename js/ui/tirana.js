// "Giornata a Tirana": posti da vedere insieme, visibili a tutti (niente segreti). Ognuno aggiunge, modifica e toglie i propri posti;
// chiunque spunta "Da vedere". "Crea il percorso" ordina i posti scelti, con partenza e ritorno a casa, a piedi o in macchina.
import { CONFIG } from '../config.js';
import {
  SEATS, DURATIONS, TIRANA_MAX, TIRANA_START_MIN, STOP_COST_MAX, inTirana, toCost, parseHM, fmtHM, fmtDur, tiranaRoute, tiranaLinks, tiranaLabel, MAPS_NOTE, mapsNoteNeeded,
  EAT_KINDS, EAT_LABELS, isEatPlace, mapsLink,
} from '../logic.js';
import { h, clear, icon, toast } from './dom.js';
import { localKey } from '../keys.js';
import { placeSearch } from './place-search.js';
import { tiranaMap } from './map.js';

// append() di un nodo scrive "null" e le liste come testo: si appiattisce e si tolgono i vuoti
const put = (box, ...kids) => box.append(...kids.flat(Infinity).filter(Boolean));
const newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(36).slice(2, 14));

export function mount(root, ctx) {
  let places = [];
  let loaded = false;
  let error = null;
  let opts = null;          // { mode, startMin } dopo "Crea il percorso"
  let mode = 'walk';
  let startText = fmtHM(TIRANA_START_MIN);
  let wasFull = false;
  let wasFullEat = false;
  let pendingEat = null;    // locale trovato con la ricerca, in attesa di tipo, costo e nota
  let eatFilter = '';       // '' = tutti, altrimenti un tipo di EAT_KINDS
  let pending = null;       // posto trovato con la ricerca, in attesa di durata, costo e nota
  let map = null;
  let mapKey = '';
  const names = () => ctx.state.trip.names;
  const nameOf = (s) => names()[SEATS.indexOf(s)] || s;

  const view = h('div', { class: 'stack tirana' });
  root.append(view);
  const mapEl = h('div', { class: 'map map--tall', role: 'img', 'aria-label': 'Mappa della giornata a Tirana' });
  const addBox = h('div', { class: 'stack' });
  const eatAddBox = h('div', { class: 'stack' });
  const eatBox = h('section', { class: 'card stack' });
  const listBox = h('section', { class: 'card stack' });
  const routeBox = h('section', { class: 'card stack' });
  const msg = h('p', { class: 'alert', role: 'alert', hidden: true });
  const say = (t) => { msg.textContent = t; msg.hidden = !t; };

  const run = async (fn, ok) => { say(''); try { await fn(); if (ok) toast(ok); } catch (e) { say(e.message); } };
  const mine = (p) => p.by === ctx.seat;
  const full = (p, patch) => { const o = { ...p, ...patch }; delete o.id; delete o.at; if (!(o.cost > 0)) delete o.cost; if (!o.note) delete o.note; return o; };

  // ---------- Aggiungere un posto ----------
  function renderAdd() {
    clear(addBox);
    const full40 = visits().length >= TIRANA_MAX;
    if (full40) { put(addBox, h('p', { class: 'alert alert--info' }, `Ci sono già ${TIRANA_MAX} posti: toglietene qualcuno per aggiungerne altri.`)); return; }
    put(addBox, placeSearch({
      id: 'tq', title: 'Aggiungi un posto da vedere', placeholder: 'es. Bunk\'Art, Piramida, Blloku...', cls: 'card stack',
      onPick: (r, box, q) => {
        clear(box);
        if (!inTirana(r)) { box.append(h('p', { class: 'alert', role: 'alert' }, `"${r.name}" è a più di ${CONFIG.tiranaRadiusKm} km dal centro di Tirana: scegli un posto in città.`)); return; }
        pending = { name: r.name.slice(0, 80), lat: Number(r.lat.toFixed(5)), lng: Number(r.lng.toFixed(5)), dur: 60, cost: 0, note: '' };
        q.value = '';
        renderPending(box);
      },
    }));
  }
  function renderPending(box) {
    if (!pending) return;
    const p = pending;
    clear(box);
    box.append(h('div', { class: 'card stack tirana-new' },
      h('h3', null, p.name),
      h('div', { class: 'stop-fields' },
        h('label', { for: 'nd', class: 'sr' }, 'Durata della visita'),
        h('select', { id: 'nd', onchange: (e) => { p.dur = Number(e.target.value); } }, DURATIONS.map((d) => h('option', { value: d, selected: d === p.dur }, `${d} min`))),
        h('label', { for: 'nc', class: 'sr' }, 'Costo in euro a persona (facoltativo)'),
        h('span', { class: 'cost-field' }, h('input', { id: 'nc', type: 'number', inputmode: 'numeric', min: 0, max: STOP_COST_MAX, step: 1, placeholder: '0', onchange: (e) => { p.cost = toCost(e.target.value); e.target.value = p.cost || ''; } }), h('span', { class: 'hint', 'aria-hidden': 'true' }, '€ a persona'))),
      h('label', { for: 'nn', class: 'sr' }, 'Nota'),
      h('input', { id: 'nn', class: 'input--quiet', type: 'text', maxlength: 160, placeholder: 'Nota (cosa vedere, orari...)', onchange: (e) => { p.note = e.target.value.trim(); } }),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => run(async () => {
          await ctx.store.savePlace(ctx.code, ctx.seat, newId(), { ...full(p, {}), by: ctx.seat, picked: false });
          pending = null; clear(box);
        }, 'Posto aggiunto') }, icon('Plus', { size: 16 }), 'Aggiungi'),
        h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => { pending = null; clear(box); } }, 'Annulla'))));
  }

  // ---------- Elenco ----------
  function renderList() {
    clear(listBox);
    put(listBox, h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('MapPinned')), h('h2', null, `Posti da vedere (${visits().length} su ${TIRANA_MAX})`)));
    if (error) { put(listBox, h('p', { class: 'alert', role: 'alert' }, 'Non riesco a leggere i posti adesso.')); return; }
    if (!loaded) { put(listBox, h('p', { class: 'hint' }, 'Carico...')); return; }
    if (!visits().length) { put(listBox, h('p', { class: 'hint' }, 'Ancora nessun posto: cerca qualcosa qui sopra. Qui tutti vedono tutto, e chiunque può spuntare "Da vedere".')); return; }
    put(listBox, h('ul', { class: 'tirana-list' }, visits().map((p) => {
      const own = mine(p);
      // solo i campi cambiati (cost e note vuoti = campo tolto): niente riscrittura di picked né di created
      const upd = (patch) => run(() => ctx.store.updatePlace(ctx.code, p.id, Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === 0 || v === '' ? undefined : v])), ctx.seat));
      return h('li', { class: `tirana-item${p.picked ? ' is-picked' : ''}` },
        h('label', { class: 'switch tirana-pick' },
          h('input', { type: 'checkbox', checked: !!p.picked, onchange: (e) => run(() => ctx.store.pickPlace(ctx.code, p.id, e.target.checked, ctx.seat)) }),
          h('span', null, h('strong', null, p.name), h('small', { class: 'hint' }, ` Da vedere · aggiunto da ${nameOf(p.by)}`))),
        h('div', { class: 'stop-fields' },
          h('label', { for: `td${p.id}`, class: 'sr' }, `Durata a ${p.name}`),
          h('select', { id: `td${p.id}`, disabled: !own, onchange: (e) => upd({ dur: Number(e.target.value) }) }, (DURATIONS.includes(p.dur) ? DURATIONS : [...DURATIONS, p.dur].sort((a, b) => a - b)).map((d) => h('option', { value: d, selected: d === p.dur }, `${d} min`))),
          h('label', { for: `tc${p.id}`, class: 'sr' }, `Costo di ${p.name}, in euro a persona`),
          h('span', { class: 'cost-field' }, h('input', { id: `tc${p.id}`, type: 'number', inputmode: 'numeric', min: 0, max: STOP_COST_MAX, step: 1, disabled: !own, placeholder: '0', value: p.cost > 0 ? p.cost : '',
            onchange: (e) => upd({ cost: toCost(e.target.value) }) }), h('span', { class: 'hint', 'aria-hidden': 'true' }, '€ a persona'))),
        h('label', { for: `tn${p.id}`, class: 'sr' }, `Nota su ${p.name}`),
        h('input', { id: `tn${p.id}`, class: 'input--quiet', type: 'text', maxlength: 160, disabled: !own, value: p.note || '', placeholder: own ? 'Nota' : '', onchange: (e) => upd({ note: e.target.value.trim() }) }),
        own ? h('div', { class: 'row' }, h('button', { class: 'btn btn--ghost btn--icon is-danger', type: 'button', 'aria-label': `Togli ${p.name}`, onclick: () => run(() => ctx.store.deletePlace(ctx.code, p.id, ctx.seat), 'Posto tolto') }, icon('Trash2'))) : null);
    })));
  }

  // ---------- Dove mangiare e uscire ----------
  // Stessi documenti dei posti da vedere (tirana/{id}) con il campo `kind`: pranzo, cena, pranzo-cena, notte. Non entrano nel percorso delle visite.
  function renderAddEat() {
    clear(eatAddBox);
    if (eats().length >= TIRANA_MAX) { put(eatAddBox, h('p', { class: 'alert alert--info' }, `Ci sono già ${TIRANA_MAX} locali: toglietene qualcuno per aggiungerne altri.`)); return; }
    put(eatAddBox, placeSearch({
      id: 'eq', title: 'Aggiungi un ristorante o un locale', placeholder: 'es. Mullixhiu, Blloku, un bar...', cls: 'card stack',
      onPick: (r, box, q) => {
        clear(box);
        if (!inTirana(r)) { box.append(h('p', { class: 'alert', role: 'alert' }, `"${r.name}" è a più di ${CONFIG.tiranaRadiusKm} km dal centro di Tirana: scegli un posto in città.`)); return; }
        pendingEat = { name: r.name.slice(0, 80), lat: Number(r.lat.toFixed(5)), lng: Number(r.lng.toFixed(5)), dur: 90, cost: 0, note: '', kind: 'cena' };
        q.value = '';
        renderPendingEat(box);
      },
    }));
  }
  function renderPendingEat(box) {
    if (!pendingEat) return;
    const p = pendingEat;
    clear(box);
    box.append(h('div', { class: 'card stack tirana-new' },
      h('h3', null, p.name),
      h('div', { class: 'stop-fields' },
        h('label', { for: 'ek', class: 'sr' }, 'Tipo di locale'),
        h('select', { id: 'ek', onchange: (e) => { p.kind = e.target.value; } }, EAT_KINDS.map((k) => h('option', { value: k, selected: k === p.kind }, EAT_LABELS[k]))),
        h('label', { for: 'ec', class: 'sr' }, 'Costo in euro a persona (facoltativo)'),
        h('span', { class: 'cost-field' }, h('input', { id: 'ec', type: 'number', inputmode: 'numeric', min: 0, max: STOP_COST_MAX, step: 1, placeholder: '0', onchange: (e) => { p.cost = toCost(e.target.value); e.target.value = p.cost || ''; } }), h('span', { class: 'hint', 'aria-hidden': 'true' }, '€ a persona'))),
      h('label', { for: 'en', class: 'sr' }, 'Nota'),
      h('input', { id: 'en', class: 'input--quiet', type: 'text', maxlength: 160, placeholder: 'Nota (cosa si mangia, orari...)', onchange: (e) => { p.note = e.target.value.trim(); } }),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => run(async () => {
          await ctx.store.savePlace(ctx.code, ctx.seat, newId(), { ...full(p, {}), by: ctx.seat, picked: false });
          pendingEat = null; clear(box);
        }, 'Locale aggiunto') }, icon('Plus', { size: 16 }), 'Aggiungi'),
        h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => { pendingEat = null; clear(box); } }, 'Annulla'))));
  }
  function renderEat() {
    clear(eatBox);
    const all = eats();
    put(eatBox, h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Utensils')), h('h2', null, `Locali (${all.length} su ${TIRANA_MAX})`)));
    if (error) { put(eatBox, h('p', { class: 'alert', role: 'alert' }, 'Non riesco a leggere i locali adesso.')); return; }
    if (!loaded) { put(eatBox, h('p', { class: 'hint' }, 'Carico...')); return; }
    if (!all.length) { put(eatBox, h('p', { class: 'hint' }, 'Ancora nessun locale: cerca un ristorante o un bar qui sopra. Chiunque può spuntare "Da provare".')); return; }
    put(eatBox, h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtra per tipo' }, [['', 'Tutti'], ...EAT_KINDS.map((k) => [k, EAT_LABELS[k]])].map(([k, label]) =>
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(eatFilter === k), onclick: () => { eatFilter = k; renderEat(); } }, label))));
    const list = eatFilter ? all.filter((p) => p.kind === eatFilter) : all;
    if (!list.length) { put(eatBox, h('p', { class: 'hint' }, 'Nessun locale di questo tipo.')); return; }
    put(eatBox, h('ul', { class: 'tirana-list' }, list.map((p) => {
      const own = mine(p);
      const upd = (patch) => run(() => ctx.store.updatePlace(ctx.code, p.id, Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === 0 || v === '' ? undefined : v])), ctx.seat));
      const url = mapsLink({ destination: p })[0]?.url;
      return h('li', { class: `tirana-item${p.picked ? ' is-picked' : ''}` },
        h('label', { class: 'switch tirana-pick' },
          h('input', { type: 'checkbox', checked: !!p.picked, onchange: (e) => run(() => ctx.store.pickPlace(ctx.code, p.id, e.target.checked, ctx.seat)) }),
          h('span', null, h('strong', null, p.name), h('small', { class: 'hint' }, ` Da provare · ${EAT_LABELS[p.kind]} · aggiunto da ${nameOf(p.by)}`))),
        h('div', { class: 'stop-fields' },
          h('label', { for: `ek${p.id}`, class: 'sr' }, `Tipo di ${p.name}`),
          h('select', { id: `ek${p.id}`, disabled: !own, onchange: (e) => upd({ kind: e.target.value }) }, EAT_KINDS.map((k) => h('option', { value: k, selected: k === p.kind }, EAT_LABELS[k]))),
          h('label', { for: `ec${p.id}`, class: 'sr' }, `Costo di ${p.name}, in euro a persona`),
          h('span', { class: 'cost-field' }, h('input', { id: `ec${p.id}`, type: 'number', inputmode: 'numeric', min: 0, max: STOP_COST_MAX, step: 1, disabled: !own, placeholder: '0', value: p.cost > 0 ? p.cost : '',
            onchange: (e) => upd({ cost: toCost(e.target.value) }) }), h('span', { class: 'hint', 'aria-hidden': 'true' }, '€ a persona'))),
        h('label', { for: `en${p.id}`, class: 'sr' }, `Nota su ${p.name}`),
        h('input', { id: `en${p.id}`, class: 'input--quiet', type: 'text', maxlength: 160, disabled: !own, value: p.note || '', placeholder: own ? 'Nota' : '', onchange: (e) => upd({ note: e.target.value.trim() }) }),
        h('div', { class: 'row between' },
          url ? h('a', { class: 'btn btn--secondary btn--sm', href: url, target: '_blank', rel: 'noopener', 'aria-label': `Apri in Google Maps: ${p.name}` }, icon('ExternalLink', { size: 16 }), 'Apri in Google Maps') : h('span'),
          own ? h('button', { class: 'btn btn--ghost btn--icon is-danger', type: 'button', 'aria-label': `Togli ${p.name}`, onclick: () => run(() => ctx.store.deletePlace(ctx.code, p.id, ctx.seat), 'Locale tolto') }, icon('Trash2')) : null));
    })));
  }
  // Sotto il percorso delle visite: i locali spuntati, per pasto (un "Pranzo e cena" compare in tutti e due)
  function eatSummary() {
    const on = eats().filter((p) => p.picked);
    if (!on.length) return null;
    const line = (label, kinds) => {
      const l = on.filter((p) => kinds.includes(p.kind));
      return l.length ? h('li', null, h('strong', null, `${label}: `), l.map((p) => p.name).join(', ')) : null;
    };
    return h('div', { class: 'stack tight eat-summary' }, h('h3', null, 'Dove si mangia'),
      h('ul', { class: 'eat-lines' }, line('Pranzo', ['pranzo', 'pranzo-cena']), line('Cena', ['cena', 'pranzo-cena']), line('Dopo cena', ['notte'])));
  }

  // ---------- Percorso ----------
  function renderRoute() {
    clear(routeBox);
    const sel = picked();
    if (opts) { try { localStorage.setItem(localKey('tirana-route'), JSON.stringify(opts)); } catch { /* niente */ } } // Missione usa la stessa scelta di mezzo e orario
    put(routeBox, h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Route')), h('h2', null, 'Il percorso')),
      h('p', { class: 'hint' }, `Si parte e si torna a casa. Posti scelti: ${sel.length}.`),
      h('div', { class: 'stop-fields' },
        h('label', { for: 'tm', class: 'sr' }, 'Mezzo'),
        h('select', { id: 'tm', onchange: (e) => { mode = e.target.value; if (opts) { opts.mode = mode; render(); } } },
          [['walk', 'A piedi'], ['drive', 'In macchina']].map(([v, t]) => h('option', { value: v, selected: v === mode }, t))),
        h('label', { for: 'ts', class: 'sr' }, 'Orario di partenza'),
        h('input', { id: 'ts', type: 'time', value: startText, onchange: (e) => { if (/^\d{2}:\d{2}$/.test(e.target.value)) { startText = e.target.value; if (opts) { opts.startMin = parseHM(startText); render(); } } } })),
      h('button', { class: 'btn btn--primary', type: 'button', disabled: !sel.length, onclick: () => { opts = { mode, startMin: parseHM(startText) }; render(); } }, icon('Route', { size: 18 }), 'Crea il percorso'),
      !sel.length ? h('p', { class: 'hint' }, 'Spunta almeno un posto "Da vedere".') : null);
    if (!opts || !sel.length) { put(routeBox, eatSummary()); return; }
    const r = tiranaRoute({ places: sel, mode: opts.mode, startMin: opts.startMin });
    const links = tiranaLinks(r);
    put(routeBox, 
      h('ol', { class: 'timeline' }, r.items.map((x, n) => h('li', { class: 'tl-item' },
        h('span', { class: 'tl-time' }, fmtHM(Math.round(x.arrive))),
        h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, n + 1)),
        h('div', { class: 'tl-body' }, h('div', { class: 'tl-title' }, h('strong', null, x.place.name)),
          h('p', { class: 'tl-clock' }, `Arrivo ${fmtHM(Math.round(x.arrive))} · parti ${fmtHM(Math.round(x.depart))}${x.place.cost > 0 ? ` · ${x.place.cost} € a persona` : ''}`))))),
      h('p', null, `Rientro a casa verso le ${fmtHM(Math.round(r.backAt))}. Durata totale: ${fmtDur(r.totalMin)} (spostamenti ${fmtDur(r.moveMin)}, ${opts.mode === 'drive' ? 'in macchina' : 'a piedi'}, stima).`),
      h('p', { class: 'plan-cost' }, `Costo totale: ${r.costTotal} € a persona`),
      links.map((l) => h('div', { class: 'maps-part' },
        h('a', { class: 'btn btn--secondary btn--sm', href: l.url, target: '_blank', rel: 'noopener' }, icon('ExternalLink', { size: 16 }), l.parts > 1 ? `Apri in Google Maps, parte ${l.part}` : 'Apri in Google Maps'),
        h('span', { class: 'hint' }, `${l.parts > 1 ? `Parte ${l.part}: ` : ''}${[...r.items.slice(l.from - 1, l.to).map((x) => x.place.name), ...(l.part === l.parts ? [CONFIG.home.label] : [])].join(' → ')}`),
        mapsNoteNeeded(l) ? h('span', { class: 'hint' }, `${MAPS_NOTE}.`) : null)),
      eatSummary());
  }

  function render() {
    renderList();
    renderRoute();
    renderEat();
    const sel = picked();
    const route = opts && sel.length ? tiranaRoute({ places: sel, mode: opts.mode, startMin: opts.startMin }).items.map((x) => x.place) : [];
    const key = JSON.stringify([visits().map((p) => [p.id, p.lat, p.lng, p.picked]), route.map((p) => p.id)]);
    if (key !== mapKey) { map?.remove(); map = tiranaMap(mapEl, visits(), route); mapKey = key; }
  }

  function picked() { return visits().filter((p) => p.picked); }
  function visits() { return places.filter((p) => !isEatPlace(p)); }
  function eats() { return places.filter(isEatPlace); }
  const stopSub = ctx.store.watchTirana(ctx.code, (r) => {
    if (r.error) { error = r.error; } else { // ordine stabile: per creazione (immutabile), poi per nome e id; le modifiche non spostano i posti
    places = r.places.sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)); error = null; }
    loaded = true;
    render();
    if ((visits().length >= TIRANA_MAX) !== wasFull) { wasFull = !wasFull; renderAdd(); } // il form di ricerca sparisce al 40° posto
    if ((eats().length >= TIRANA_MAX) !== wasFullEat) { wasFullEat = !wasFullEat; renderAddEat(); } // e al 40° locale
  });

  view.append(
    h('header', { class: 'page-head' }, h('h1', { tabindex: '-1' }, tiranaLabel()),
      h('p', { class: 'hint' }, 'Una giornata in città, tutti insieme: qui non ci sono segreti. Ognuno aggiunge i posti che vuole vedere, tutti spuntano quelli da fare e l\'app prepara il percorso.')),
    msg,
    h('div', { class: 'split' }, h('div', { class: 'stack' }, addBox, listBox, routeBox, h('h2', { class: 'section-title' }, 'Dove mangiare e uscire'), eatAddBox, eatBox), h('div', { class: 'split-aside' }, h('div', { class: 'map-card' }, mapEl))));
  renderAdd();
  renderAddEat();
  render();
  return {
    update() { render(); }, // i nomi o altro nel viaggio possono cambiare
    destroy() { stopSub(); map?.remove(); },
  };
}
