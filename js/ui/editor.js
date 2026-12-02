// Editor delle tappe. Le tappe non hanno un orario: hanno una durata di sosta e un'etichetta facoltativa
// (serve luce, meglio di sera). Niente pasti nel piano: pranzo e cena si decidono insieme (scheda Pasti). Il turno lo assegna l'app quando i 4 piani sono pronti; da quel momento il piano
// mostra gli orari calcolati. "Il mio piano è pronto" pubblica un riassunto approssimato (aree e durate, mai le tappe).
import { CONFIG } from '../config.js';
import { localKey } from '../keys.js';
import { now } from '../clock.js';
import {
  shiftDay, shiftPart, parseHM, fmtHM, roundHandoff, checkConstraints, planTimeline, planSummary, durationWarnings, fmtDur,
  cellPoint, planCost, toCost, STOP_COST_MAX, bestOrder, judgePlan, startPoint, planLinks, MAPS_NOTE, mapsNoteNeeded, ALTS_MAX, ALT_TITLE_MAX, validAlts, swapWithMain, defaultAltTitle, SUNSET, EVENING_FROM, TAGS, TAG_LABELS, DURATIONS, LIMIT_A, LIMIT_B, IDEAL_MIN, IDEAL_MAX, A_START, B_START, A_END, B_END,
} from '../logic.js';
import { ZONES, classify, haversine } from '../zone.js';
import { placesOf } from '../places.js';
import * as geo from '../geo.js';
import { h, clear, hours, levelBadge, icon, toast, ask } from './dom.js';
import { TURN_NAMES } from './unlock.js';
import { zoneMap } from './map.js';
import { placeSearch, resultRow } from './place-search.js';
import { mealWatcher, mealWinner } from './meal-watch.js';

export const PROPOSAL_KEY = localKey('proposal');
export const ALT_PROPOSAL_KEY = localKey('proposal-alt'); // proposta dell'AI da salvare come alternativa: { title, stops }

export function mount(root, ctx) {
  const zone = ctx.state.mine.zone;
  const z = ZONES[zone];
  // `stops` è la lista che si sta modificando: è sempre lo stesso array di mainStops (piano principale) o di alts[n-1].stops
  let mainStops = [];
  let alts = [];       // alternative: [{ title, stops }], al massimo ALTS_MAX
  let tab = 0;         // 0 = piano principale, n = alternativa n
  let stops = mainStops;
  let manualMain = false; // piano principale con l'ordine messo a mano (manualOrder nel piano); per le alternative è alts[n].manualOrder
  let orderInfo = null;   // { driveMin } dell'ultimo ordine ottimizzato, per la riga "Ordine ottimizzato"
  let orderSeq = 0;
  let dirtyMain = false;
  let dirtyAlts = false;
  let altsOk = true;   // falso se la lettura delle alternative è fallita: meglio non salvarne di nuove che sovrascrivere quelle che ci sono
  let map;
  let evalTimer;
  let evalSeq = 0;
  let timeline = null; // { items, end } quando il turno è noto
  let fits = true;     // il piano entra in almeno un turno (solo prima della pianificazione)
  let focusStop = null;
  let modeKey = '';
  let lunch = null; // pranzo vincitore del giorno, se il turno è B e le proposte sono visibili
  let watcher = null;
  let verdicts = [];   // giudizio per scheda (0 = principale, n = alternativa n): { level, reason }, solo a turno noto
  let verdictSeq = 0;

  // ---------- Modo corrente (dipende dallo stato condiviso) ----------
  const mode = () => {
    const st = ctx.state;
    const shiftKey = st.slot?.shift || null;
    const part = shiftKey ? shiftPart(shiftKey) : null;
    const day = shiftKey ? shiftDay(shiftKey) : null;
    const shift = shiftKey ? st.trip.shifts[shiftKey] : null;
    const scheduled = !!shiftKey;
    const ready = !!st.summaries?.[ctx.seat];
    const closed = !!shift && now() >= new Date(shift.end);
    const locked = closed || (tab === 0 && ready && !scheduled); // le alternative non hanno "pronto": si bloccano solo a turno finito
    const ho = day && part === 'B' && st.handoffs?.[day] && st.handoffs[day].label !== 'Nessun piano' ? st.handoffs[day] : null;
    return { st, shiftKey, part, day, shift, scheduled, ready, closed, locked, ho };
  };
  // Punto di partenza del piano: A da casa; B dal pranzo vincitore o dall'area della consegna, altrimenti da casa (anche a turno non noto)
  const fromPoint = (m) => startPoint({ part: m.part, lunch, handoffPoint: m.ho ? cellPoint({ lat: m.ho.cellLat, lng: m.ho.cellLng }) : null });
  const keyOf = (m) => JSON.stringify([m.shiftKey, m.ready, m.ho && [m.ho.end, m.ho.cellLat, m.ho.cellLng]]);

  const view = h('div', { class: 'split' });
  root.append(view);
  const notice = h('p', { class: 'alert', role: 'status' });
  const listBox = h('div', { class: 'stack' });
  const constraintBox = h('div', { class: 'status-line stack tight', 'aria-live': 'polite' }); // durata stimata e avvisi, una riga compatta vicino al giudizio
  const searchBox = h('div', { class: 'stack' });
  const saveState = h('span', { class: 'savebar-state' }, 'Modifiche non salvate');
  const saveBtn = h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'button', onclick: () => (tab ? saveAlt() : save()) }, 'Salva il piano');
  const tabsBox = h('div', { class: 'plan-tabs', role: 'tablist', 'aria-label': 'Piano principale e alternative' });
  const altBox = h('section', { class: 'card stack alt-panel' });
  const readyBtn = h('button', { class: 'btn btn--secondary btn--block', type: 'button', onclick: markReady }, icon('Flag'), 'Il mio piano è pronto');
  const reopenBtn = h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: reopen }, icon('Undo2'), 'Riapri il piano');
  const readyNote = h('p', { class: 'alert alert--ok', role: 'status' }, 'Il tuo piano è pronto. Aspettiamo gli altri: quando lo saranno tutti, l\'app assegna i turni.');
  const saveBar = h('div', { class: 'savebar', 'data-dirty': 'false' }, saveState, saveBtn, readyBtn, readyNote, reopenBtn);
  const mapBox = h('div', { class: 'map map--sm', role: 'img', 'aria-label': 'Mappa delle tue tappe' });
  const title = h('h1', { tabindex: '-1' }, `Fetta ${z.name}`);
  const subtitle = h('p', { class: 'hint' }); // "Il tuo turno: sabato mattina, 09:00-13:00", solo se il turno è noto
  const verdictBox = h('p', { class: 'verdict-line', role: 'status' });
  // Bozza locale: le modifiche non salvate sopravvivono a chiusura o ricarica (anche per un aggiornamento dell'app).
  // Resta sul telefono e non tocca plans/{s}: così non cambia lo stato "pronto" né il riassunto condiviso.
  // Il piano principale e le alternative hanno bozze separate (chiavi per modalità, come il resto).
  const draftKey = localKey(`draft:plan:${ctx.code}:${ctx.seat}`);
  const altsDraftKey = localKey(`draft:alts:${ctx.code}:${ctx.seat}`);
  const plainStop = (s) => ({ name: s.name, lat: s.lat, lng: s.lng, dur: s.dur, tag: s.tag, note: s.note, check: s.check, ...(s.cost > 0 ? { cost: toCost(s.cost) } : {}) });
  const plainOf = (list) => list.map(plainStop);
  const plain = () => plainOf(stops);
  const altsPlain = () => alts.map((a) => ({ title: a.title.trim() || a.title, stops: plainOf(a.stops), ...(a.manualOrder ? { manualOrder: true } : {}) }));
  const isManual = () => (tab ? alts[tab - 1]?.manualOrder === true : manualMain);
  const setManual = (on) => { if (tab) { if (on) alts[tab - 1].manualOrder = true; else delete alts[tab - 1].manualOrder; } else manualMain = !!on; };
  const mainDraft = () => ({ stops: plainOf(mainStops), ...(manualMain ? { manualOrder: true } : {}) });
  const fullStop = (s) => ({ dur: 60, tag: '', note: '', ...s });
  const altOf = (a) => ({ title: String(a.title || ''), stops: (a.stops || []).map(fullStop), ...(a.manualOrder === true ? { manualOrder: true } : {}) });
  const isDirty = () => (tab ? dirtyAlts : dirtyMain);
  const persist = (key, on, value) => { try { if (on) localStorage.setItem(key, JSON.stringify(value())); else localStorage.removeItem(key); } catch { /* niente */ } };
  const setDirty = (d) => {
    if (tab) { dirtyAlts = d; persist(altsDraftKey, d, altsPlain); } else { dirtyMain = d; persist(draftKey, d, mainDraft); }
    saveBar.dataset.dirty = String(d);
  };
  const readDraft = (key) => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; } };
  const dropDraft = (key) => { try { localStorage.removeItem(key); } catch { /* niente */ } };
  function restoreDraft() {
    let restored = false;
    const raw = readDraft(draftKey); // bozza: lista di tappe (vecchio formato) oppure { stops, manualOrder }
    const list = Array.isArray(raw) ? raw : raw?.stops ?? null;
    const man = !Array.isArray(raw) && raw?.manualOrder === true;
    if (raw !== null) {
      if (!Array.isArray(list) || mode().locked || (JSON.stringify(list) === JSON.stringify(plainOf(mainStops)) && man === manualMain)) dropDraft(draftKey);
      else { mainStops = list.map(fullStop); manualMain = man; stops = mainStops; dirtyMain = true; restored = true; }
    }
    const al = readDraft(altsDraftKey);
    if (al !== null) {
      if (!validAlts(al) || mode().closed || JSON.stringify(al) === JSON.stringify(altsPlain())) dropDraft(altsDraftKey);
      else { alts = al.map(altOf); dirtyAlts = true; restored = true; }
    }
    if (restored) {
      notice.textContent = 'Ho ripristinato le modifiche che non avevi ancora salvato. Controllale e salva.';
      notice.className = 'alert alert--info';
    }
    return restored;
  }
  // Ogni cambiamento riordina da solo le tappe, se l'ordine è automatico; una mossa a mano lo spegne (moved = true)
  const changed = (moved = false) => {
    if (moved && !isManual()) setManual(true);
    setDirty(true); renderList(); scheduleEval();
    if (!moved) autoOrder();
  };

  function addStop(p, check) {
    const stop = { name: p.name, lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)), dur: p.dur || 60, tag: p.tag || '', note: p.note || '', check: check.level };
    stops.push(stop);
    focusStop = stop;
    toast('Tappa aggiunta', { icon: 'MapPin' });
    changed();
  }

  // ---------- Ricerca ----------
  function renderSearch() {
    const m = mode();
    clear(searchBox);
    if (m.closed) { searchBox.append(h('p', { class: 'alert alert--info' }, 'Il turno è finito: il piano non si può più modificare.')); return; }
    if (m.locked) { searchBox.append(h('p', { class: 'alert alert--info' }, 'Il piano è pronto. Per modificarlo riaprilo.')); return; }
    function choose(r, box, q) {
      const check = classify(r, zone);
      clear(box);
      if (check.ok) {
        addStop(r, check);
        box.append(h('p', { class: `alert alert--${check.level === 'confine' ? 'warn' : 'ok'}`, role: 'status' }, `${r.name} aggiunta. ${check.msg}`));
        q.value = '';
        return;
      }
      const alts = placesOf(zone).map((p) => ({ p, d: haversine(r, p) })).sort((a, b) => a.d - b.d).slice(0, 3).map((x) => x.p);
      box.append(h('div', { class: 'alert', role: 'alert' }, h('div', { class: 'stack' },
        h('p', null, check.msg),
        h('p', null, 'Alternative nella tua fetta:'),
        h('div', { class: 'chips' }, alts.map((p) => h('button', { class: 'chip', type: 'button', onclick: () => { addStop(p, { level: 'dentro' }); clear(box); } }, p.name))),
        h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => {
          try { sessionStorage.setItem(localKey('chatdraft'), `Cerco un'alternativa a "${r.name}" nella mia fetta (${z.name}). Cosa mi consigli?`); } catch { /* niente */ }
          ctx.go('/chat');
        } }, icon('Sparkles', { size: 16 }), 'Chiedi all\'AI'))));
    }
    const quick = h('details', { class: 'disclosure' },
      h('summary', null, `Idee rapide per la fetta ${z.name}`),
      h('ul', { class: 'results' }, placesOf(zone).map((p) => resultRow(p.name, p.desc, () => addStop(p, { level: 'dentro' })))));
    searchBox.append(placeSearch({ id: 'q', title: 'Aggiungi una tappa', cls: 'card stack', onPick: choose }), quick);
  }

  // ---------- Elenco ----------
  function marker(ic, text) {
    return h('li', { class: 'tl-item tl-item--marker' }, h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, icon(ic))), h('div', { class: 'tl-body' }, text));
  }
  const select = (id, label, options, value, disabled, onchange) => [
    h('label', { for: id, class: 'sr' }, label),
    h('select', { id, disabled, onchange }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))),
  ];

  // Interruttore "Ordine automatico" per il piano o l'alternativa che si sta guardando
  function orderBox(m) {
    const manual = isManual();
    const toggle = (on) => {
      if (on) { setManual(false); setDirty(true); renderList(); autoOrder(true); } else { setManual(true); setDirty(true); renderList(); }
    };
    return h('div', { class: 'order-box', 'data-manual': String(manual) },
      h('label', { class: 'switch' },
        h('input', { type: 'checkbox', role: 'switch', checked: !manual, disabled: m.locked, onchange: (e) => toggle(e.target.checked) }),
        h('span', null, 'Ordine automatico')),
      manual
        ? h('p', { class: 'hint' }, 'Ordine manuale. ', m.locked || stops.length < 2 ? null : h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => toggle(true) }, 'Torna all\'automatico'))
        : h('p', { class: 'hint', role: 'status' }, orderInfo && stops.length ? `Ordine ottimizzato: ${orderInfo.driveMin} minuti di guida` : 'Le tappe si mettono nell\'ordine migliore da sole.'));
  }

  // Riordino automatico (silenzioso): ordine migliore con luce e sera; a turno noto non si adotta se peggiora il giudizio
  async function autoOrder(force = false) {
    const seq = ++orderSeq;
    const m = mode();
    if (m.locked || isManual() || !stops.length) { orderInfo = null; return; }
    const list = stops;
    const r = bestOrder(list, fromPoint(m), m.part === 'B' ? B_START : A_START, undefined, { part: m.part === 'B' ? 'B' : m.part === 'A' ? 'A' : null });
    let apply = r.gainMin >= 1 && list.length >= 2;
    if (apply && m.scheduled) {
      try {
        const ordered = r.order.map((i) => list[i]);
        const [a0, a1] = await Promise.all([measure(list), measure(ordered)]);
        const rank = { verde: 0, giallo: 1, rosso: 2 };
        const j0 = judgePlan({ part: m.part, stops: list, timeline: a0.tl, backMin: a0.back.min });
        const j1 = judgePlan({ part: m.part, stops: ordered, timeline: a1.tl, backMin: a1.back.min });
        if (rank[j1.level] > rank[j0.level]) apply = false;
      } catch { /* senza tempi di guida si procede con la stima */ }
    }
    if (seq !== orderSeq || list !== stops || isManual()) return;
    orderInfo = { driveMin: apply ? r.driveMin : r.baseDriveMin };
    if (apply) {
      list.splice(0, list.length, ...r.order.map((i) => list[i]));
      setDirty(true); renderList(); scheduleEval();
    } else if (force || list.length) renderList();
  }

  // "Apri in Google Maps": turno A parte da casa, altrimenti senza origine (Google usa la posizione attuale)
  const linkBox = h('section', { class: 'card stack maps-box' });
  function renderLinks() {
    clear(linkBox);
    const m = mode();
    const links = planLinks(stops, { part: m.part });
    linkBox.hidden = !links.length;
    if (!links.length) return;
    linkBox.append(h('h2', null, 'Apri in Google Maps'),
      h('p', { class: 'hint' }, m.part === 'A' ? 'Parte da casa e arriva all\'ultima tappa.' : 'Parte dalla tua posizione e arriva all\'ultima tappa.'),
      ...links.map((l) => h('div', { class: 'maps-part' },
        h('a', { class: 'btn btn--secondary btn--sm', href: l.url, target: '_blank', rel: 'noopener' }, icon('ExternalLink', { size: 16 }), l.parts > 1 ? `Apri in Google Maps, parte ${l.part}` : 'Apri in Google Maps'),
        h('span', { class: 'hint' }, `${l.parts > 1 ? `Parte ${l.part}: ` : ''}${stops.slice(l.from - 1, l.to).map((x) => x.name).join(' → ')}`),
        mapsNoteNeeded(l) ? h('span', { class: 'hint' }, `${MAPS_NOTE}.`) : null)));
  }

  function renderList() {
    const m = mode();
    clear(listBox);
    if (!stops.length) {
      listBox.append(h('div', { class: 'empty', 'data-zone': zone },
        h('span', { class: 'empty-icon' }, icon('MapPinned')),
        h('h3', null, 'Ancora nessuna tappa'),
        h('p', null, 'Cerca un luogo qui sotto o chiedi aiuto all\'AI.'),
        h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => ctx.go('/chat') }, icon('Sparkles', { size: 16 }), 'Chiedi all\'AI')));
    } else {
      const first = m.part === 'B'
        ? (lunch ? `Parti alle ${fmtHM(B_START)} dal pranzo${lunch.final ? '' : ' più votato finora'}: ${lunch.name}` : m.ho ? `Parti alle ${fmtHM(B_START)} dall'area di ${m.ho.label}, dove finisce la mattina` : `Parti alle ${fmtHM(B_START)} (da casa, finché la mattina non indica dove finisce)`)
        : (m.scheduled ? `Parti da casa alle ${fmtHM(A_START)}` : `Parti da casa alle ${fmtHM(A_START)} (mattina) o dal posto del pranzo alle ${fmtHM(B_START)} (pomeriggio)`);
      const last = m.part === 'A' ? `Fine turno, ${fmtHM(A_END)}: pranzo insieme lì vicino` : m.part === 'B' ? `Fine turno, ${fmtHM(B_END)}: cena insieme` : 'Fine del piano: l\'app deciderà il turno';
      let fresh = null;
      const items = stops.map((s, i) => {
        const t = timeline?.items[i];
        const li = h('li', { class: 'tl-item' + (s === focusStop ? ' is-new' : '') },
          h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, i + 1)),
          h('div', { class: 'tl-body' },
            h('div', { class: 'tl-title' }, h('strong', { class: 'tl-name' }, s.name), levelBadge(s.check)),
            t ? h('span', { class: 'tl-clock' }, `Arrivo ${fmtHM(Math.round(t.arrive))} · parti ${fmtHM(Math.round(t.depart))}`) : null,
            h('div', { class: 'stop-fields' },
              select(`d${i}`, `Durata della sosta a ${s.name}`, DURATIONS.map((d) => [d, `${d} min`]), s.dur, m.locked, (e) => { s.dur = Number(e.target.value); changed(); }),
              select(`g${i}`, `Etichetta di ${s.name}`, [['', 'Nessuna etichetta'], ...TAGS.map((g) => [g, TAG_LABELS[g]])], s.tag, m.locked, (e) => { s.tag = e.target.value; changed(); }),
              h('label', { for: `c${i}`, class: 'sr' }, `Costo di ${s.name}, in euro a persona (facoltativo)`),
              h('span', { class: 'cost-field' },
                h('input', { id: `c${i}`, type: 'number', inputmode: 'numeric', min: 0, max: STOP_COST_MAX, step: 1, value: s.cost > 0 ? s.cost : '', placeholder: '0', disabled: m.locked,
                  onchange: (e) => { const v = toCost(e.target.value); if (v > 0) s.cost = v; else delete s.cost; e.target.value = v > 0 ? v : ''; changed(); } }),
                h('span', { class: 'hint', 'aria-hidden': 'true' }, '€ a persona'))),
            h('label', { for: `o${i}`, class: 'sr' }, `Note su ${s.name}`),
            h('input', { id: `o${i}`, class: 'input--quiet', type: 'text', value: s.note, disabled: m.locked, placeholder: 'Note (cosa vedere, cosa fare...)', onchange: (e) => { s.note = e.target.value; setDirty(true); } }),
            m.locked ? null : h('div', { class: 'row between' },
              h('span', { class: 'stop-move' },
                h('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': `Sposta su ${s.name}`, disabled: i === 0, onclick: () => { [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]]; changed(true); } }, icon('ChevronUp')),
                h('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': `Sposta giù ${s.name}`, disabled: i === stops.length - 1, onclick: () => { [stops[i + 1], stops[i]] = [stops[i], stops[i + 1]]; changed(true); } }, icon('ChevronDown'))),
              h('button', { class: 'btn btn--ghost btn--icon is-danger tl-remove', type: 'button', 'aria-label': `Togli ${s.name}`, onclick: () => { stops.splice(i, 1); changed(); } }, icon('Trash2')))));
        if (s === focusStop) fresh = li;
        return li;
      });
      listBox.append(orderBox(m), h('ol', { class: 'timeline timeline--edit', 'data-zone': zone }, marker('House', first), items, marker('Car', last)));
      if (!m.locked && isManual() && stops.length >= 2) listBox.append(h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: reorder }, icon('Route', { size: 16 }), 'Riordina le tappe'));
      if (fresh) { fresh.querySelector('select').focus(); focusStop = null; }
    }
    drawMap();
    renderBar();
    renderLinks();
  }

  function drawMap() {
    if (map) map.remove();
    map = zoneMap(mapBox, zone, { stops });
  }

  function renderBar() {
    const m = mode();
    const alt = tab > 0;
    saveBtn.disabled = m.locked;
    saveBtn.hidden = m.locked && !m.closed ? true : false;
    saveBtn.textContent = alt ? 'Salva alternativa' : 'Salva il piano';
    saveBar.dataset.dirty = String(isDirty());
    readyBtn.hidden = alt || m.scheduled || m.ready || m.closed;
    readyBtn.disabled = !stops.length || !fits;
    readyNote.hidden = alt || !(m.ready && !m.scheduled);
    reopenBtn.hidden = alt || !(m.ready && !m.scheduled);
    subtitle.textContent = alt ? 'Alternativa: il piano principale non cambia' : m.scheduled ? `Il tuo turno: ${TURN_NAMES[m.shiftKey].toLowerCase()}, ${hours(m.shift)}` : '';
    subtitle.hidden = !subtitle.textContent;
  }

  // ---------- Misure e vincoli ----------
  const driveMemo = new Map();
  async function drive(a, b) {
    const k = [a.lat, a.lng, b.lat, b.lng].map((x) => x.toFixed(3)).join();
    if (!driveMemo.has(k)) driveMemo.set(k, await geo.drive(a, b));
    return driveMemo.get(k);
  }

  // Guida tra tappe, riassunto e (se il turno è noto) orari calcolati. appr = guida da casa alla prima tappa
  async function measure(list = stops) {
    const stops = list; // le misure valgono per la lista data (principale o alternativa)
    const m = mode();
    const between = [];
    let approx = false;
    for (let i = 1; i < stops.length; i++) { const d = await drive(stops[i - 1], stops[i]); between.push(Math.round(d.min)); approx ||= d.approx; }
    const summary = stops.length ? planSummary(stops, between) : null;
    let tl = null;
    let back = null;
    let appr = null;
    if (stops.length) {
      appr = await drive(CONFIG.home, stops[0]);
      back = await drive(stops.at(-1), CONFIG.home);
      approx ||= appr.approx || back.approx;
    }
    if (m.scheduled && stops.length) {
      const startMin = m.part === 'A' ? A_START : B_START;
      const first = m.part === 'B' ? await drive(fromPoint(m), stops[0]) : appr;
      approx ||= first.approx;
      tl = planTimeline(stops, startMin, [Math.round(first.min), ...between]);
    }
    return { summary, between, tl, back, appr, approx };
  }

  function scheduleEval() { clearTimeout(evalTimer); evalTimer = setTimeout(evaluate, 700); }

  async function evaluate() {
    const seq = ++evalSeq;
    const m = mode();
    refreshVerdicts();
    const out = [];
    if (!stops.length) {
      timeline = null;
      if (tab === 0) fits = true;
      out.push(h('p', { class: 'hint' }, 'Quando hai le tappe, calcolo la durata e controllo che il piano entri in un turno.'));
      return paint(out);
    }
    let r;
    try { r = await measure(); } catch { out.push(h('p', { class: 'hint' }, 'Non riesco a calcolare i tempi di guida adesso.')); return paint(out); }
    if (seq !== evalSeq) return;
    const hadTimeline = !!timeline;
    timeline = r.tl;
    const warnings = [];
    const cost = planCost(stops);
    const cap = CONFIG.budgetMaxEur;
    if (tab === 0 && typeof cap === 'number' && cost > cap / 4) warnings.push(`Da solo questo piano costa ${cost} € a persona, più di un quarto del tetto (${cap} € per i 4 piani insieme).`);
    const bits = [`Durata stimata ${fmtDur(r.summary.durMin)}${r.approx ? ' (guida stimata)' : ''}`];
    if (!m.scheduled) {
      warnings.push(...durationWarnings(r.summary.durMin, r.appr.min));
      if (tab === 0) fits = fitsAny(r);
      bits.push(`con la guida da casa ${fmtDur(r.appr.min + r.summary.durMin)}`);
    } else {
      if (tab === 0) fits = true;
      const end = r.tl.end;
      bits.push(`fine verso le ${fmtHM(Math.round(end))}`, `rientro a casa circa ${Math.round(r.back.min)} min`);
      warnings.push(...checkConstraints({ kind: m.part, endMin: end, driveMin: r.back.min }).warnings);
      stops.forEach((s, i) => {
        const t = r.tl.items[i];
        if (s.tag === 'luce' && t.depart > SUNSET) warnings.push(`"${s.name}" richiede la luce del giorno ma ne riparti verso le ${fmtHM(Math.round(t.depart))}: il sole tramonta verso le ${fmtHM(SUNSET)}.`);
        if (s.tag === 'sera' && t.arrive < EVENING_FROM) warnings.push(`"${s.name}" è meglio di sera ma ci arrivi verso le ${fmtHM(Math.round(t.arrive))}.`);
      });
    }
    if (cost > 0) bits.push(`costo ${cost} € a persona`);
    out.push(h('p', { class: 'status-main' }, `${bits.join(' · ')}.`));
    if (warnings.length) out.push(h('div', { class: 'alert alert--warn' }, h('ul', null, warnings.map((w) => h('li', null, w)))));
    if (tab === 0 && !fits) out.push(h('p', { class: 'hint' }, 'Il piano si può salvare, ma finché non entra in un turno non si può segnare pronto.'));
    paint(out);
    renderBar();
    if (!!r.tl !== hadTimeline || r.tl) renderList(); // aggiorna gli orari accanto alle tappe
  }
  const fitsAny = (r) => r.appr.min + r.summary.durMin <= Math.max(LIMIT_A, LIMIT_B);
  function paint(nodes) { clear(constraintBox); constraintBox.append(...nodes); }

  // ---------- Salvataggio, "pronto" e passaggio di consegne ----------
  // Scrive il piano principale con il percorso di sempre: plans/{s}; se è pronto o già assegnato aggiorna anche riassunto e consegne
  async function commitMain(list, m, manual = manualMain) {
    await ctx.store.savePlan(ctx.code, ctx.seat, list, manual);
    if (list.length && (m.ready || m.scheduled)) {
      const r = await measure(list);
      await ctx.store.saveSummary(ctx.code, ctx.seat, r.summary);
      return m.part === 'A' ? publishHandoff(r, list) : '';
    }
    return m.part === 'A' && !list.length ? publishEmptyHandoff() : '';
  }

  async function save() {
    const m = mode();
    if (m.locked) return;
    saveBtn.disabled = true;
    notice.textContent = '';
    notice.className = 'alert';
    try {
      const extra = await commitMain(plain(), m);
      setDirty(false);
      notice.className = 'alert alert--ok';
      notice.textContent = `Piano salvato.${extra}`;
      toast('Piano salvato');
      scheduleEval();
    } catch (e) {
      notice.className = 'alert';
      notice.textContent = `Non sono riuscito a salvare: ${e.message}`;
    }
    saveBtn.disabled = false;
  }

  // ---------- Alternative ----------
  const note = (msg, cls = 'alert') => { notice.className = cls; notice.textContent = msg; };
  const nextAltTitle = () => { let n = 1; while (alts.some((a) => a.title === defaultAltTitle(n))) n++; return defaultAltTitle(n); };

  // Salva tutte le alternative (un solo documento). Il piano principale e il riassunto non si toccano.
  async function writeAlts(items) {
    if (!validAlts(items)) throw new Error(`Ogni alternativa ha un titolo di 1-${ALT_TITLE_MAX} caratteri e al massimo 12 tappe, e sono al massimo ${ALTS_MAX}.`);
    await ctx.store.saveAlts(ctx.code, ctx.seat, items);
  }

  async function saveAlt() {
    if (mode().closed) return;
    saveBtn.disabled = true;
    note('');
    alts.forEach((a) => { a.title = a.title.trim() || nextAltTitle(); });
    try {
      await writeAlts(altsPlain());
      setDirty(false);
      note('Alternativa salvata. Il piano principale non è cambiato.', 'alert alert--ok');
      toast('Alternativa salvata');
      renderAltPanel(); renderTabs();
    } catch (e) { note(`Non sono riuscito a salvare l'alternativa: ${e.message}`); }
    saveBtn.disabled = false;
  }

  function addAlt() {
    if (alts.length >= ALTS_MAX || mode().closed) return;
    if (!altsOk) { note('Non riesco a leggere le tue alternative adesso: ricarica la pagina prima di aggiungerne.'); return; }
    alts.push({ title: nextAltTitle(), stops: [] }); // ordine automatico di default
    showTab(alts.length);
    setDirty(true);
    altBox.querySelector('input')?.focus();
  }

  async function deleteAlt() {
    const alt = alts[tab - 1];
    if (!alt || mode().closed) return;
    if (!(await ask(`Eliminare l'alternativa "${alt.title}"? Le sue tappe sparirebbero.`, { ok: 'Elimina', danger: true }))) return;
    const items = altsPlain().filter((_, i) => i !== tab - 1);
    try {
      await writeAlts(items);
      alts.splice(tab - 1, 1);
      setDirty(false); // salvate insieme anche le altre alternative
      showTab(0);
      toast('Alternativa eliminata', { icon: 'Trash2' });
    } catch (e) { note(`Non sono riuscito a eliminarla: ${e.message}`); }
  }

  // Scambia l'alternativa con il piano principale: plans/{s} col percorso di sempre (riassunto e consegne si aggiornano), poi le alternative
  async function makeMain() {
    const m = mode();
    const idx = tab - 1;
    const alt = alts[idx];
    if (!alt || m.closed) return;
    if (!alt.stops.length) { note('Questa alternativa è ancora vuota: aggiungi qualche tappa prima di renderla principale.'); return; }
    const r = swapWithMain(plainOf(mainStops), altsPlain(), idx, manualMain);
    if (!(await ask(`"${alt.title}" diventa il tuo piano principale${m.scheduled ? ': riassunto e passaggio di consegne si aggiornano' : ''}. Il piano principale di adesso va al suo posto tra le alternative.`, { ok: 'Rendi principale' }))) return;
    note('');
    try {
      if (m.ready && !m.scheduled && !fitsAny(await measure(r.main))) { note('Questo piano non entra in nessun turno (4 ore, guida compresa): accorcialo prima di renderlo principale.'); return; }
      const extra = await commitMain(r.main, m, r.mainManual);
      mainStops = r.main.map(fullStop);
      manualMain = r.mainManual;
      dirtyMain = false; persist(draftKey, false);
      alts = r.items.map(altOf);
      try { await writeAlts(r.items); } catch (e) { // il principale è già cambiato: le alternative restano in bozza, da salvare di nuovo
        dirtyAlts = true; persist(altsDraftKey, true, altsPlain);
        showTab(0);
        note(`Il piano principale è cambiato, ma non sono riuscito a salvare le alternative: ${e.message} Le trovi nella scheda delle alternative: salvale di nuovo.`);
        return;
      }
      dirtyAlts = false; persist(altsDraftKey, false);
      showTab(0);
      note(`Fatto: ora è il tuo piano principale.${extra}`, 'alert alert--ok');
      toast('Piano principale cambiato', { icon: 'Repeat' });
    } catch (e) { note(`Non sono riuscito a cambiare il piano principale: ${e.message}`); }
  }

  // ---------- Giudizio di ogni piano rispetto al proprio turno ----------
  const VERDICT = { rosso: ['Non entra nel turno', 'Non entra'], giallo: ['Entra, con avvisi', 'Avvisi'], verde: ['Entra bene', 'Ok'] };
  // Pallino colorato e testo: il colore non è l'unica informazione
  const verdictPill = (v, short) => (v ? h('span', { class: 'verdict', 'data-level': v.level, title: v.reason }, h('i', { 'aria-hidden': 'true' }), VERDICT[v.level][short ? 1 : 0]) : null);
  function renderVerdict() {
    clear(verdictBox);
    const m = mode();
    if (!m.scheduled) { verdictBox.append('Da valutare quando conosci il turno.'); return; }
    const v = verdicts[tab];
    if (!v) { if (stops.length) verdictBox.append('Controllo il turno...'); return; }
    verdictBox.append(verdictPill(v), h('span', null, v.reason));
  }
  // Calcola il giudizio di tutte le schede (principale e alternative) a turno noto
  async function refreshVerdicts() {
    const seq = ++verdictSeq;
    const m = mode();
    if (!m.scheduled) { verdicts = []; renderVerdict(); renderTabs(); return; }
    const lists = [mainStops, ...alts.map((a) => a.stops)];
    const next = [];
    try {
      for (const list of lists) {
        if (!list.length) { next.push(null); continue; }
        const r = await measure(list);
        if (seq !== verdictSeq) return;
        next.push(judgePlan({ part: m.part, stops: list, timeline: r.tl, backMin: r.back.min }));
      }
    } catch { return; } // senza tempi di guida niente giudizio
    verdicts = next;
    renderVerdict();
    renderTabs();
  }

  // Ordine migliore con la stima di guida (linea d'aria x 1,4 a 55 km/h) e le penalità di luce e sera
  async function reorder() {
    const m = mode();
    if (m.locked || stops.length < 2) return;
    const startMin = m.part === 'B' ? B_START : A_START;
    const r = bestOrder(stops, fromPoint(m), startMin, undefined, { part: m.part === 'B' ? 'B' : m.part === 'A' ? 'A' : null });
    if (r.gainMin < 5) { note('L\'ordine è già il migliore.', 'alert alert--ok'); return; }
    if (m.scheduled) { // con il turno noto non si propone un ordine che peggiora il giudizio
      try {
        const ordered = r.order.map((i) => stops[i]);
        const [now0, now1] = await Promise.all([measure(stops), measure(ordered)]);
        const rank = { verde: 0, giallo: 1, rosso: 2 };
        const j0 = judgePlan({ part: m.part, stops, timeline: now0.tl, backMin: now0.back.min });
        const j1 = judgePlan({ part: m.part, stops: ordered, timeline: now1.tl, backMin: now1.back.min });
        if (rank[j1.level] > rank[j0.level]) { note('L\'ordine è già il migliore per il tuo turno: un altro ordine peggiorerebbe il giudizio.', 'alert alert--ok'); return; }
      } catch { /* senza tempi di guida si procede con la stima */ }
    }
    const saved = r.baseDriveMin - r.driveMin;
    const msg = saved >= 1 ? `Risparmi circa ${saved} minuti di guida.` : `Cambia l'ordine per rispettare meglio luce e sera (circa ${r.gainMin} minuti di vantaggio).`;
    if (!(await ask(`${msg} Riordino le tappe? Poi salva il piano.`, { ok: 'Riordina' }))) return;
    const ordered = r.order.map((i) => stops[i]);
    stops.splice(0, stops.length, ...ordered);
    note('Tappe riordinate. Controlla e salva il piano.', 'alert alert--info');
    changed(true);
  }

  function renderTabs() {
    const m = mode();
    clear(tabsBox);
    const btn = (n, label) => {
      const c = planCost(n === 0 ? mainStops : alts[n - 1].stops);
      return h('button', { class: 'plan-tab', type: 'button', role: 'tab', 'aria-selected': String(tab === n), tabindex: tab === n ? 0 : -1, onclick: () => showTab(n) },
        h('span', { class: 'plan-tab-label' }, label), verdictPill(verdicts[n], true), c ? h('span', { class: 'plan-tab-cost' }, `${c} €`) : null);
    };
    tabsBox.append(btn(0, 'Piano principale'), ...alts.map((a, i) => btn(i + 1, a.title || defaultAltTitle(i + 1))));
    if (alts.length < ALTS_MAX && !m.closed && altsOk) tabsBox.append(h('button', { class: 'plan-tab plan-tab--add', type: 'button', onclick: addAlt }, icon('Plus', { size: 16 }), 'Aggiungi alternativa'));
    tabsBox.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); // su telefono la scheda scelta resta in vista
  }

  function renderAltPanel() {
    const m = mode();
    clear(altBox);
    altBox.hidden = tab === 0;
    if (tab === 0) return;
    const alt = alts[tab - 1];
    altBox.append(
      h('p', { class: 'hint' }, 'Un piano di riserva per pioggia, chiusure, traffico o stanchezza. Non conta per i turni: il principale resta quello di prima, finché non scegli di cambiarlo.'),
      h('label', { for: 'alt-title', class: 'label' }, 'Titolo (es. "Se piove")'),
      h('input', { id: 'alt-title', type: 'text', maxlength: ALT_TITLE_MAX, value: alt.title, disabled: m.closed, oninput: (e) => { alt.title = e.target.value; setDirty(true); renderTabs(); } }),
      h('div', { class: 'row alt-actions' },
        h('button', { class: 'btn btn--secondary btn--sm', type: 'button', disabled: m.closed || !alt.stops.length, onclick: makeMain }, icon('Repeat', { size: 16 }), 'Rendi principale'),
        h('button', { class: 'btn btn--ghost btn--sm is-danger', type: 'button', disabled: m.closed, onclick: deleteAlt }, icon('Trash2', { size: 16 }), 'Elimina alternativa')));
  }

  function showTab(n) {
    tab = n; orderInfo = null;
    stops = n === 0 ? mainStops : alts[n - 1].stops;
    focusStop = null;
    timeline = null;
    renderTabs(); renderAltPanel(); renderSearch(); renderList(); renderBar(); renderVerdict(); evaluate();
  }

  async function markReady() {
    if (!stops.length) return;
    readyBtn.disabled = true;
    notice.textContent = '';
    notice.className = 'alert';
    try {
      const r = await measure();
      if (!fitsAny(r)) { notice.textContent = `Il piano dura ${fmtDur(r.summary.durMin)}${r.appr.min ? `, più ${Math.round(r.appr.min)} minuti di guida da casa` : ''}: non entra in nessun turno (mattina e pomeriggio durano 4 ore, guida compresa). Accorcialo prima di dire che è pronto.`; readyBtn.disabled = false; return; }
      await ctx.store.savePlan(ctx.code, ctx.seat, plain(), manualMain);
      await ctx.store.saveSummary(ctx.code, ctx.seat, r.summary);
      setDirty(false);
      toast('Piano pronto', { icon: 'Flag' });
    } catch (e) {
      notice.textContent = `Non sono riuscito a segnare il piano come pronto: ${e.message}`;
      readyBtn.disabled = false;
    }
  }

  async function reopen() {
    reopenBtn.disabled = true;
    try { await ctx.store.deleteSummary(ctx.code, ctx.seat); toast('Piano riaperto', { icon: 'Undo2' }); } catch (e) { notice.className = 'alert'; notice.textContent = e.message; }
    reopenBtn.disabled = false;
  }

  // Piano A svuotato: il passaggio di consegne precedente non deve restare (le regole non permettono delete)
  async function publishEmptyHandoff() {
    const r = roundHandoff({ lat: CONFIG.home.lat, lng: CONFIG.home.lng, km: 0, min: 0, endMin: A_END });
    await ctx.store.saveHandoff(ctx.code, mode().day, { ...r, label: 'Nessun piano' });
    return ' Chi guida dopo di te vede che non c\'è ancora un piano.';
  }

  async function publishHandoff(r, list = stops) {
    const last = list.at(-1);
    const [d, label] = await Promise.all([drive(CONFIG.home, last), geo.reverseLabel(last.lat, last.lng)]);
    const out = roundHandoff({ lat: last.lat, lng: last.lng, km: d.km, min: d.min, endMin: r.tl.end });
    await ctx.store.saveHandoff(ctx.code, mode().day, { ...out, label: label.slice(0, 40) });
    return ` Chi guida dopo di te vede solo un'area approssimata (${label}) e l'orario di consegna${out.late ? `, con l'avviso che finisci dopo le ${fmtHM(A_END)}` : ''}.`;
  }

  // ---------- Proposte dall'AI ----------
  // Tappe proposte: quelle fuori fetta si scartano. `into` è la lista di destinazione.
  function takeStops(list, into) {
    let dropped = 0;
    for (const p of list) {
      const check = Number.isFinite(p.lat) && Number.isFinite(p.lng) ? classify(p, zone) : { ok: false };
      if (!check.ok) { dropped++; continue; }
      const dur = DURATIONS.reduce((a, b) => (Math.abs(b - Number(p.dur)) < Math.abs(a - Number(p.dur)) ? b : a), 60);
      into.push({ name: p.name, lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)), dur, tag: TAGS.includes(p.tag) ? p.tag : '', note: p.note || '', check: check.level, ...(toCost(p.cost) > 0 ? { cost: toCost(p.cost) } : {}) });
    }
    return dropped;
  }
  const readOnce = (key) => { try { const raw = sessionStorage.getItem(key); sessionStorage.removeItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; } };

  function takeProposal() {
    const altP = readOnce(ALT_PROPOSAL_KEY);
    if (altP && Array.isArray(altP.stops)) {
      if (!altsOk) {
        note('Non riesco a leggere le tue alternative adesso: ricarica la pagina e riprova dalla chat.', 'alert alert--info');
        return false;
      }
      if (alts.length >= ALTS_MAX || mode().closed) {
        note(mode().closed ? 'Il turno è finito: non si possono più salvare alternative.' : `Hai già ${ALTS_MAX} alternative: eliminane una per salvare questa proposta.`, 'alert alert--info');
        return false;
      }
      const fresh = [];
      const dropped = takeStops(altP.stops, fresh);
      alts.push({ title: String(altP.title || nextAltTitle()).slice(0, ALT_TITLE_MAX), stops: fresh.slice(0, 12) });
      tab = alts.length; stops = alts[tab - 1].stops;
      setDirty(true);
      note(`Proposta dell'AI inserita come alternativa, con ${fresh.length} tappe${dropped ? ` (${dropped} scartate perché fuori fetta)` : ''}. Controllala e salva.`, 'alert alert--info');
      return true;
    }
    const list = readOnce(PROPOSAL_KEY);
    if (!Array.isArray(list)) return false;
    const dropped = takeStops(list, stops);
    setDirty(true);
    notice.textContent = `Inserite ${list.length - dropped} tappe proposte dall'AI${dropped ? `, ${dropped} scartate perché fuori fetta` : ''}. Controllale e salva.`;
    notice.className = 'alert alert--info';
    return true;
  }

  // Regole del piano: elenco unico, ricavato dalle costanti dell'app
  function rulesBox() {
    const hrs = (min) => String(min / 60).replace('.', ',');
    const rules = [
      `Durata ideale: ${hrs(IDEAL_MIN)}-${hrs(IDEAL_MAX)} ore in tutto, viaggi compresi (guida alla prima tappa, tra le tappe e soste). Massimo ${hrs(Math.max(LIMIT_A, LIMIT_B))} ore: oltre, il piano non entra in nessun turno e non si può segnare pronto.`,
      `Di mattina (turno A) si parte da casa alle ${fmtHM(A_START)} in macchina e si finisce entro le ${fmtHM(A_END)}, vicino a un posto adatto al pranzo e a non più di ${CONFIG.handoffMaxMin} minuti di guida da casa.`,
      `Il pomeriggio (turno B) si parte dal posto del pranzo alle ${fmtHM(B_START)} e si finisce entro le ${fmtHM(B_END)}. Pranzo e cena non vanno nel piano: si decidono insieme nella scheda Pasti.`,
      `Le tappe "${TAG_LABELS.luce}" vanno finite entro il tramonto (${fmtHM(SUNSET)}); quelle "${TAG_LABELS.sera}" vanno dopo le ${fmtHM(EVENING_FROM)}. L'app mette il piano nel turno che le rispetta meglio.`,
      `Le tappe stanno nella tua fetta (settore di 90° attorno a Tirana, fino a ${CONFIG.radiusKm} km). La fascia urbana entro ${CONFIG.urbanKm} km dal centro va bene per tutti.${zone === 'O' ? ' La fetta Ovest è corta: la costa è a circa 35 km da Tirana.' : ''}`,
      `Oltre al piano principale puoi tenere fino a ${ALTS_MAX} alternative (pioggia, chiusure, traffico, stanchezza): il principale è l'unico che conta per "pronto" e per i turni.`,
      'Il piano si blocca quando lo segni pronto (finché i turni non sono assegnati puoi riaprirlo) e quando il tuo turno è finito. Le alternative si bloccano solo a turno finito. Salvando, l\'app comunica a chi ha il pomeriggio solo dove finisce la tua mattina, in modo approssimato.',
    ];
    return h('details', { class: 'disclosure rules-box' }, h('summary', null, 'Regole del piano'), h('ul', { class: 'rules' }, rules.map((x) => h('li', null, x))));
  }

  // ---------- Avvio ----------
  view.append(
    h('div', { class: 'stack' },
      h('header', { class: 'page-head' },
        title,
        subtitle,
        verdictBox,
        constraintBox,
        h('p', { class: 'secret-note' }, 'Solo tu vedi queste tappe, fino a quando il tuo turno non viene sbloccato.')),
      tabsBox, altBox, listBox, searchBox, rulesBox()),
    h('div', { class: 'split-aside' }, h('div', { class: 'map-card', 'data-zone': zone }, mapBox), linkBox, notice, saveBar));
  // Il pranzo vincitore (se visibile) è il punto di partenza del turno B
  function syncLunch() {
    const m = mode();
    const id = m.part === 'B' ? `${m.day}-pranzo` : null;
    if (watcher && watcher.ids[0] !== id) { watcher.destroy(); watcher = null; lunch = null; }
    if (!id) return;
    watcher ||= mealWatcher(ctx, [id], () => {
      const v = mealWinner(watcher.data[id]?.meal);
      if (JSON.stringify(v) === JSON.stringify(lunch)) return;
      lunch = v;
      timeline = null;
      scheduleEval(); renderList();
    });
    watcher.sync();
  }
  modeKey = keyOf(mode());
  syncLunch();
  renderSearch();
  renderBar();
  renderVerdict();
  drawMap();
  paint([h('p', { class: 'hint' }, 'Carico il tuo piano...')]);
  listBox.prepend(h('span', { class: 'skeleton skeleton--card' }));

  Promise.all([ctx.store.getPlan(ctx.code, ctx.seat, ctx.seat), ctx.store.loadAlts(ctx.code, ctx.seat).catch(() => { altsOk = false; return []; })]).then(([r, saved]) => {
    if (r.plan?.stops) { mainStops = r.plan.stops.map(fullStop); stops = mainStops; manualMain = r.plan.manualOrder === true; } // senza il campo: ordine automatico
    alts = (Array.isArray(saved) ? saved : []).map(altOf);
    restoreDraft();
    const proposed = takeProposal();
    renderTabs(); renderAltPanel(); renderSearch();
    renderList();
    renderBar();
    evaluate();
    if (proposed) title.focus();
    setDirty(isDirty());
  }).catch((e) => { notice.className = 'alert'; notice.textContent = `Non riesco a leggere il tuo piano: ${e.message}`; });

  return {
    update() { // il turno è stato assegnato, o il piano è stato segnato pronto/riaperto
      watcher?.sync(); // i voti possono aver aperto le proposte
      const k = keyOf(mode());
      if (k === modeKey) return;
      modeKey = k;
      timeline = null;
      syncLunch();
      renderTabs(); renderAltPanel(); renderSearch(); renderList(); renderBar(); evaluate();
    },
    destroy() { clearTimeout(evalTimer); evalSeq++; watcher?.destroy(); map?.remove(); },
  };
}
