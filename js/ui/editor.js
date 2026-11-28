// Editor delle tappe. Le tappe non hanno un orario: hanno una durata di sosta e un'etichetta facoltativa
// (serve luce, meglio di sera). Niente pasti nel piano: pranzo e cena si decidono insieme (scheda Pasti). Il turno lo assegna l'app quando i 4 piani sono pronti; da quel momento il piano
// mostra gli orari calcolati. "Il mio piano è pronto" pubblica un riassunto approssimato (aree e durate, mai le tappe).
import { CONFIG } from '../config.js';
import { localKey } from '../keys.js';
import { now } from '../clock.js';
import {
  shiftDay, shiftPart, parseHM, fmtHM, roundHandoff, checkConstraints, planTimeline, planSummary, durationWarnings, fmtDur,
  cellPoint, SUNSET, EVENING_FROM, TAGS, TAG_LABELS, DURATIONS, LIMIT_A, LIMIT_B, A_START, B_START, A_END, B_END,
} from '../logic.js';
import { ZONES, classify, haversine } from '../zone.js';
import { placesOf } from '../places.js';
import * as geo from '../geo.js';
import { h, clear, SHIFT_WHEN, levelBadge, icon, zoneTag, toast } from './dom.js';
import { zoneMap } from './map.js';
import { placeSearch, resultRow } from './place-search.js';
import { mealWatcher, mealWinner } from './meal-watch.js';

export const PROPOSAL_KEY = localKey('proposal');

export function mount(root, ctx) {
  const zone = ctx.state.mine.zone;
  const z = ZONES[zone];
  let stops = [];
  let dirty = false;
  let map;
  let evalTimer;
  let evalSeq = 0;
  let timeline = null; // { items, end } quando il turno è noto
  let fits = true;     // il piano entra in almeno un turno (solo prima della pianificazione)
  let focusStop = null;
  let modeKey = '';
  let lunch = null; // pranzo vincitore del giorno, se il turno è B e le proposte sono visibili
  let watcher = null;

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
    const locked = closed || (ready && !scheduled);
    const ho = day && part === 'B' && st.handoffs?.[day] && st.handoffs[day].label !== 'Nessun piano' ? st.handoffs[day] : null;
    return { st, shiftKey, part, day, shift, scheduled, ready, closed, locked, ho };
  };
  const keyOf = (m) => JSON.stringify([m.shiftKey, m.ready, m.ho && [m.ho.end, m.ho.cellLat, m.ho.cellLng]]);

  const view = h('div', { class: 'split' });
  root.append(view);
  const notice = h('p', { class: 'alert', role: 'status' });
  const listBox = h('div', { class: 'stack' });
  const constraintBox = h('section', { class: 'card stack', 'aria-live': 'polite' });
  const searchBox = h('div', { class: 'stack' });
  const saveState = h('span', { class: 'savebar-state' }, 'Modifiche non salvate');
  const saveBtn = h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'button', onclick: save }, 'Salva il piano');
  const readyBtn = h('button', { class: 'btn btn--secondary btn--block', type: 'button', onclick: markReady }, icon('Flag'), 'Il mio piano è pronto');
  const reopenBtn = h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: reopen }, icon('Undo2'), 'Riapri il piano');
  const readyNote = h('p', { class: 'alert alert--ok', role: 'status' }, 'Il tuo piano è pronto. Aspettiamo gli altri: quando lo saranno tutti, l\'app assegna i turni.');
  const saveBar = h('div', { class: 'savebar', 'data-dirty': 'false' }, saveState, saveBtn, readyBtn, readyNote, reopenBtn);
  const mapBox = h('div', { class: 'map map--sm', role: 'img', 'aria-label': 'Mappa delle tue tappe' });
  const title = h('h1', { tabindex: '-1' }, 'Le tue tappe');
  const subtitle = h('span', { class: 'eyebrow' });
  // Bozza locale: le modifiche non salvate sopravvivono a chiusura o ricarica (anche per un aggiornamento dell'app).
  // Resta sul telefono e non tocca plans/{s}: così non cambia lo stato "pronto" né il riassunto condiviso.
  const draftKey = localKey(`draft:plan:${ctx.code}:${ctx.seat}`);
  const setDirty = (d) => {
    dirty = d; saveBar.dataset.dirty = String(d);
    try { if (d) localStorage.setItem(draftKey, JSON.stringify(plain())); else localStorage.removeItem(draftKey); } catch { /* niente */ }
  };
  function restoreDraft() {
    let raw = null;
    try { raw = localStorage.getItem(draftKey); } catch { return false; }
    if (!raw) return false;
    let list = null;
    try { list = JSON.parse(raw); } catch { /* bozza illeggibile */ }
    if (!Array.isArray(list) || mode().locked || raw === JSON.stringify(plain())) { try { localStorage.removeItem(draftKey); } catch { /* niente */ } return false; }
    stops = list.map((s) => ({ dur: 60, tag: '', note: '', ...s }));
    setDirty(true);
    notice.textContent = 'Ho ripristinato le modifiche che non avevi ancora salvato. Controllale e salva.';
    notice.className = 'alert alert--info';
    return true;
  }
  const changed = () => { setDirty(true); renderList(); scheduleEval(); };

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
        ? (lunch ? `Parti alle ${fmtHM(B_START)} dal pranzo${lunch.final ? '' : ' più votato finora'}: ${lunch.name}` : m.ho ? `Parti alle ${fmtHM(B_START)} dall'area di ${m.ho.label}, dove finisce la mattina` : `Parti alle ${fmtHM(B_START)} (da Tirana, finché la mattina non indica dove finisce)`)
        : (m.scheduled ? `Parti da Tirana alle ${fmtHM(A_START)}` : 'Partenza: da Tirana (mattina) o dal posto del pranzo (pomeriggio)');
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
              select(`g${i}`, `Etichetta di ${s.name}`, [['', 'Nessuna etichetta'], ...TAGS.map((g) => [g, TAG_LABELS[g]])], s.tag, m.locked, (e) => { s.tag = e.target.value; changed(); })),
            h('label', { for: `o${i}`, class: 'sr' }, `Note su ${s.name}`),
            h('input', { id: `o${i}`, class: 'input--quiet', type: 'text', value: s.note, disabled: m.locked, placeholder: 'Note (cosa vedere, cosa fare...)', onchange: (e) => { s.note = e.target.value; setDirty(true); } }),
            m.locked ? null : h('div', { class: 'row between' },
              h('span', { class: 'stop-move' },
                h('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': `Sposta su ${s.name}`, disabled: i === 0, onclick: () => { [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]]; changed(); } }, icon('ChevronUp')),
                h('button', { class: 'btn btn--ghost btn--icon', type: 'button', 'aria-label': `Sposta giù ${s.name}`, disabled: i === stops.length - 1, onclick: () => { [stops[i + 1], stops[i]] = [stops[i], stops[i + 1]]; changed(); } }, icon('ChevronDown'))),
              h('button', { class: 'btn btn--ghost btn--icon is-danger tl-remove', type: 'button', 'aria-label': `Togli ${s.name}`, onclick: () => { stops.splice(i, 1); changed(); } }, icon('Trash2')))));
        if (s === focusStop) fresh = li;
        return li;
      });
      listBox.append(h('ol', { class: 'timeline timeline--edit', 'data-zone': zone }, marker('House', first), items, marker('Car', last)));
      if (fresh) { fresh.querySelector('select').focus(); focusStop = null; }
    }
    drawMap();
    renderBar();
  }

  function drawMap() {
    if (map) map.remove();
    map = zoneMap(mapBox, zone, { stops });
  }

  function renderBar() {
    const m = mode();
    saveBtn.disabled = m.locked;
    saveBtn.hidden = m.locked && !m.closed ? true : false;
    readyBtn.hidden = m.scheduled || m.ready || m.closed;
    readyBtn.disabled = !stops.length || !fits;
    readyNote.hidden = !(m.ready && !m.scheduled);
    reopenBtn.hidden = !(m.ready && !m.scheduled);
    subtitle.textContent = m.scheduled ? `Il tuo piano va ${SHIFT_WHEN[m.shiftKey]}` : 'Turno da decidere';
  }

  // ---------- Misure e vincoli ----------
  const driveMemo = new Map();
  async function drive(a, b) {
    const k = [a.lat, a.lng, b.lat, b.lng].map((x) => x.toFixed(3)).join();
    if (!driveMemo.has(k)) driveMemo.set(k, await geo.drive(a, b));
    return driveMemo.get(k);
  }

  // Guida tra tappe, riassunto e (se il turno è noto) orari calcolati. appr = guida da Tirana alla prima tappa
  async function measure() {
    const m = mode();
    const between = [];
    let approx = false;
    for (let i = 1; i < stops.length; i++) { const d = await drive(stops[i - 1], stops[i]); between.push(Math.round(d.min)); approx ||= d.approx; }
    const summary = stops.length ? planSummary(stops, between) : null;
    let tl = null;
    let back = null;
    let appr = null;
    if (stops.length) {
      appr = await drive(CONFIG.center, stops[0]);
      back = await drive(stops.at(-1), CONFIG.center);
      approx ||= appr.approx || back.approx;
    }
    if (m.scheduled && stops.length) {
      const startMin = m.part === 'A' ? A_START : B_START;
      const from = m.part === 'B' ? (lunch || (m.ho ? cellPoint({ lat: m.ho.cellLat, lng: m.ho.cellLng }) : CONFIG.center)) : CONFIG.center;
      const first = m.part === 'B' ? await drive(from, stops[0]) : appr;
      approx ||= first.approx;
      tl = planTimeline(stops, startMin, [Math.round(first.min), ...between]);
    }
    return { summary, between, tl, back, appr, approx };
  }

  function scheduleEval() { clearTimeout(evalTimer); evalTimer = setTimeout(evaluate, 700); }

  async function evaluate() {
    const seq = ++evalSeq;
    const m = mode();
    const out = [h('h2', null, 'Durata e vincoli')];
    if (!stops.length) {
      timeline = null;
      fits = true;
      out.push(h('p', { class: 'hint' }, 'Quando hai le tappe, calcolo la durata del piano e controllo che entri in un turno.'));
      return paint(out);
    }
    let r;
    try { r = await measure(); } catch { out.push(h('p', null, 'Non riesco a calcolare i tempi di guida adesso.')); return paint(out); }
    if (seq !== evalSeq) return;
    const hadTimeline = !!timeline;
    timeline = r.tl;
    const warnings = [];
    const soste = stops.reduce((a, s) => a + s.dur, 0);
    out.push(h('p', null, `Durata stimata: ${fmtDur(r.summary.durMin)} (soste ${fmtDur(soste)}, guida tra le tappe ${fmtDur(r.between.reduce((a, b) => a + b, 0))})${r.approx ? ', tempi di guida stimati' : ''}.`));
    if (!m.scheduled) {
      const dw = durationWarnings(r.summary.durMin, r.appr.min);
      warnings.push(...dw);
      fits = fitsAny(r);
      out.push(h('p', { class: 'hint' }, `Da Tirana alla prima tappa: circa ${Math.round(r.appr.min)} minuti; in tutto, viaggi compresi, ${fmtDur(r.appr.min + r.summary.durMin)}. Ideale: 3-3,5 ore, massimo 4. Di pomeriggio la luce c'è solo fino alle ${fmtHM(SUNSET)}.`));
    } else {
      fits = true;
      const end = r.tl.end;
      out.push(h('p', null, `Fine stimata: ${fmtHM(Math.round(end))}. Rientro a Tirana dall'ultima tappa: circa ${Math.round(r.back.min)} minuti.`));
      warnings.push(...checkConstraints({ kind: m.part, endMin: end, driveMin: r.back.min }).warnings);
      stops.forEach((s, i) => {
        const t = r.tl.items[i];
        if (s.tag === 'luce' && t.depart > SUNSET) warnings.push(`"${s.name}" richiede la luce del giorno ma ci arrivi verso le ${fmtHM(Math.round(t.arrive))}: il sole tramonta verso le 16:00.`);
        if (s.tag === 'sera' && t.arrive < EVENING_FROM) warnings.push(`"${s.name}" è meglio di sera ma ci arrivi verso le ${fmtHM(Math.round(t.arrive))}.`);
      });
    }
    out.push(warnings.length
      ? h('div', { class: 'alert alert--warn' }, h('ul', null, warnings.map((w) => h('li', null, w))))
      : h('p', { class: 'alert alert--ok' }, 'Tutto in regola.'));
    out.push(h('p', { class: 'hint' }, fits ? 'Gli avvisi non bloccano il salvataggio.' : 'Il piano si può salvare, ma finché non entra in un turno non si può segnare pronto.'));
    paint(out);
    renderBar();
    if (!!r.tl !== hadTimeline || r.tl) renderList(); // aggiorna gli orari accanto alle tappe
  }
  const fitsAny = (r) => r.appr.min + r.summary.durMin <= Math.max(LIMIT_A, LIMIT_B);
  function paint(nodes) { clear(constraintBox); constraintBox.append(...nodes); }

  // ---------- Salvataggio, "pronto" e passaggio di consegne ----------
  const plain = () => stops.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng, dur: s.dur, tag: s.tag, note: s.note, check: s.check }));

  async function save() {
    const m = mode();
    if (m.locked) return;
    saveBtn.disabled = true;
    notice.textContent = '';
    notice.className = 'alert';
    try {
      await ctx.store.savePlan(ctx.code, ctx.seat, plain());
      let extra = '';
      if (stops.length && (m.ready || m.scheduled)) { // dopo la pianificazione le modifiche aggiornano il riassunto
        const r = await measure();
        await ctx.store.saveSummary(ctx.code, ctx.seat, r.summary);
        if (m.part === 'A') extra = await publishHandoff(r);
      } else if (m.part === 'A' && !stops.length) extra = await publishEmptyHandoff();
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

  async function markReady() {
    if (!stops.length) return;
    readyBtn.disabled = true;
    notice.textContent = '';
    notice.className = 'alert';
    try {
      const r = await measure();
      if (!fitsAny(r)) { notice.textContent = `Il piano dura ${fmtDur(r.summary.durMin)}${r.appr.min ? `, più ${Math.round(r.appr.min)} minuti di guida da Tirana` : ''}: non entra in nessun turno (mattina e pomeriggio durano 4 ore, guida compresa). Accorcialo prima di dire che è pronto.`; readyBtn.disabled = false; return; }
      await ctx.store.savePlan(ctx.code, ctx.seat, plain());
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
    const r = roundHandoff({ lat: CONFIG.center.lat, lng: CONFIG.center.lng, km: 0, min: 0, endMin: A_END });
    await ctx.store.saveHandoff(ctx.code, mode().day, { ...r, label: 'Nessun piano' });
    return ' Chi guida dopo di te vede che non c\'è ancora un piano.';
  }

  async function publishHandoff(r) {
    const last = stops.at(-1);
    const [d, label] = await Promise.all([drive(CONFIG.center, last), geo.reverseLabel(last.lat, last.lng)]);
    const out = roundHandoff({ lat: last.lat, lng: last.lng, km: d.km, min: d.min, endMin: r.tl.end });
    await ctx.store.saveHandoff(ctx.code, mode().day, { ...out, label: label.slice(0, 40) });
    return ` Chi guida dopo di te vede solo un'area approssimata (${label}) e l'orario di consegna${out.late ? `, con l'avviso che finisci dopo le ${fmtHM(A_END)}` : ''}.`;
  }

  // ---------- Proposte dall'AI ----------
  function takeProposal() {
    let raw;
    try { raw = sessionStorage.getItem(PROPOSAL_KEY); sessionStorage.removeItem(PROPOSAL_KEY); } catch { return false; }
    if (!raw) return false;
    let list = [];
    try { list = JSON.parse(raw); } catch { return false; }
    let dropped = 0;
    for (const p of list) {
      const check = Number.isFinite(p.lat) && Number.isFinite(p.lng) ? classify(p, zone) : { ok: false };
      if (!check.ok) { dropped++; continue; }
      const dur = DURATIONS.reduce((a, b) => (Math.abs(b - Number(p.dur)) < Math.abs(a - Number(p.dur)) ? b : a), 60);
      stops.push({ name: p.name, lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)), dur, tag: TAGS.includes(p.tag) ? p.tag : '', note: p.note || '', check: check.level });
    }
    setDirty(true);
    notice.textContent = `Inserite ${list.length - dropped} tappe proposte dall'AI${dropped ? `, ${dropped} scartate perché fuori fetta` : ''}. Controllale e salva.`;
    notice.className = 'alert alert--info';
    return true;
  }

  // ---------- Avvio ----------
  view.append(
    h('div', { class: 'stack' },
      h('header', { class: 'page-head' },
        h('div', { class: 'row' }, zoneTag(zone), subtitle),
        title,
        h('p', { class: 'secret-note' }, 'Solo tu vedi queste tappe, fino alla rivelazione.')),
      listBox, searchBox),
    h('div', { class: 'split-aside' }, h('div', { class: 'map-card', 'data-zone': zone }, mapBox), constraintBox, notice, saveBar));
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
  drawMap();
  paint([h('h2', null, 'Durata e vincoli'), h('p', { class: 'hint' }, 'Carico il tuo piano...')]);
  listBox.prepend(h('span', { class: 'skeleton skeleton--card' }));

  ctx.store.getPlan(ctx.code, ctx.seat, ctx.seat).then((r) => {
    if (r.plan?.stops) stops = r.plan.stops.map((s) => ({ dur: 60, tag: '', ...s }));
    restoreDraft();
    const proposed = takeProposal();
    renderList();
    renderBar();
    evaluate();
    if (proposed) title.focus();
    setDirty(dirty);
  }).catch((e) => { notice.className = 'alert'; notice.textContent = `Non riesco a leggere il tuo piano: ${e.message}`; });

  return {
    update() { // il turno è stato assegnato, o il piano è stato segnato pronto/riaperto
      watcher?.sync(); // i voti possono aver aperto le proposte
      const k = keyOf(mode());
      if (k === modeKey) return;
      modeKey = k;
      timeline = null;
      syncLunch();
      renderSearch(); renderList(); renderBar(); evaluate();
    },
    destroy() { clearTimeout(evalTimer); evalSeq++; watcher?.destroy(); map?.remove(); },
  };
}
