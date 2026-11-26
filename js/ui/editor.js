// Editor delle tappe: ricerca luogo, verifica zona, vincoli di consegna, passaggio di consegne.
import { CONFIG } from '../config.js';
import { now } from '../clock.js';
import { SEATS, shiftDay, shiftPart, parseHM, fmtHM, roundHandoff, checkConstraints, windowWarnings, tiranaMinutes } from '../logic.js';
import { ZONES, classify, gatePoint, haversine } from '../zone.js';
import { placesOf } from '../places.js';
import * as geo from '../geo.js';
import { h, clear, SHIFT_NAMES, lc, hours, levelBadge } from './dom.js';
import { zoneMap } from './map.js';

export const PROPOSAL_KEY = 'dispersi:proposal';

export function mount(root, ctx) {
  const st0 = ctx.state;
  const mine = st0.draw[ctx.seat];
  const zone = mine.zone;
  const z = ZONES[zone];
  const part = shiftPart(mine.shift);
  const day = shiftDay(mine.shift);
  const shift = st0.trip.shifts[mine.shift];
  const closed = now() >= new Date(shift.end);
  const startMin = tiranaMinutes(shift.start);
  let stops = [];
  let dirty = false;
  let map;
  let evalTimer;
  let evalSeq = 0;

  const view = h('div', { class: 'stack' });
  root.append(view);
  const notice = h('p', { class: 'msg', role: 'status' });
  const listBox = h('ol', { class: 'stops' });
  const constraintBox = h('section', { class: 'card', 'aria-live': 'polite' });
  const searchBox = h('div', { class: 'stack' });
  const saveBtn = h('button', { class: 'btn big', type: 'button', onclick: save }, 'Salva il piano');
  const mapBox = h('div', { class: 'map small', role: 'img', 'aria-label': 'Mappa delle tue tappe' });

  const sorted = () => [...stops].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const changed = () => { dirty = true; saveBtn.textContent = 'Salva il piano (modifiche non salvate)'; renderList(); scheduleEval(); };

  function defaultTime() {
    const last = sorted().at(-1);
    const t = last ? parseHM(last.time) + 90 : startMin + 60;
    return fmtHM(Math.min(t, 23 * 60 + 55));
  }

  function addStop(p, check) {
    stops.push({ name: p.name, lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)), time: p.time || defaultTime(), note: p.note || '', check: check.level });
    changed();
  }

  // ---------- Ricerca ----------
  function renderSearch() {
    clear(searchBox);
    if (closed) { searchBox.append(h('p', { class: 'card note' }, 'Il turno è finito: il piano non si può più modificare.')); return; }
    const q = h('input', { id: 'q', type: 'search', placeholder: 'es. Berat, castello di Krujë...', autocomplete: 'off' });
    const results = h('div', { class: 'stack', 'aria-live': 'polite' });
    async function run(e) {
      e.preventDefault();
      const text = q.value.trim();
      if (!text) return;
      clear(results);
      results.append(h('p', { class: 'note' }, 'Cerco...'));
      try {
        const rows = await geo.search(text);
        clear(results);
        if (!rows.length) { results.append(h('p', { class: 'note' }, 'Non trovo nulla: prova un altro nome o scrivilo in modo diverso.')); return; }
        results.append(h('ul', { class: 'results' }, rows.map((r) => h('li', null,
          h('button', { class: 'result', type: 'button', onclick: () => choose(r, results) },
            h('strong', null, r.name), h('small', null, r.display))))));
      } catch (err) {
        clear(results);
        results.append(h('p', { class: 'msg' }, 'La ricerca non risponde (servizio gratuito, a volte è lento). Riprova tra poco o scegli dalle idee rapide.'));
      }
    }
    function choose(r, box) {
      const check = classify(r, zone);
      clear(box);
      if (check.ok) {
        addStop(r, check);
        box.append(h('p', { class: `verdict ${check.level}`, role: 'status' }, levelBadge(check), ` ${r.name} aggiunta. ${check.msg}`));
        q.value = '';
        return;
      }
      const alts = placesOf(zone).map((p) => ({ p, d: haversine(r, p) })).sort((a, b) => a.d - b.d).slice(0, 3).map((x) => x.p);
      box.append(h('div', { class: 'card verdict fuori', role: 'alert' },
        h('p', null, levelBadge(check), ` ${check.msg}`),
        h('p', null, 'Alternative nella tua fetta:'),
        h('div', { class: 'chips' }, alts.map((p) => h('button', { class: 'chip', type: 'button', onclick: () => { addStop(p, { level: 'dentro' }); clear(box); } }, p.name))),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => {
          try { sessionStorage.setItem('dispersi:chatdraft', `Cerco un'alternativa a "${r.name}" nella mia fetta (${z.name}). Cosa mi consigli?`); } catch { /* niente */ }
          ctx.go('/chat');
        } }, 'Chiedi all\'AI')));
    }
    const quick = h('details', { class: 'card' },
      h('summary', null, `Idee rapide per la fetta ${z.name}`),
      h('ul', { class: 'results' }, placesOf(zone).map((p) => h('li', null,
        h('button', { class: 'result', type: 'button', onclick: () => addStop(p, { level: 'dentro' }) }, h('strong', null, p.name), h('small', null, p.desc))))));
    searchBox.append(
      h('form', { class: 'card stack', onsubmit: run },
        h('div', { class: 'field' }, h('label', { for: 'q' }, 'Cerca un luogo'), h('div', { class: 'row' }, q, h('button', { class: 'btn', type: 'submit' }, 'Cerca'))),
        results),
      quick);
  }

  // ---------- Elenco ----------
  function renderList() {
    clear(listBox);
    const list = sorted();
    if (!list.length) listBox.append(h('li', { class: 'empty' }, 'Ancora nessuna tappa. Cerca un luogo qui sotto o chiedi aiuto all\'AI.'));
    list.forEach((s, i) => {
      const idx = stops.indexOf(s);
      listBox.append(h('li', { class: 'stop' },
        h('span', { class: 'num', style: `background:${z.color}` }, i + 1),
        h('div', { class: 'stack tight' },
          h('div', { class: 'row between' }, h('strong', null, s.name), levelBadge(s.check)),
          h('div', { class: 'row' },
            h('label', { for: `t${idx}`, class: 'sr' }, `Orario di ${s.name}`),
            h('input', { id: `t${idx}`, type: 'time', value: s.time, disabled: closed, onchange: (e) => { s.time = e.target.value; changed(); } }),
            closed ? null : h('button', { class: 'btn small ghost', type: 'button', 'aria-label': `Togli ${s.name}`, onclick: () => { stops.splice(idx, 1); changed(); } }, 'Togli')),
          h('label', { for: `o${idx}`, class: 'sr' }, `Note su ${s.name}`),
          h('input', { id: `o${idx}`, type: 'text', value: s.note, disabled: closed, placeholder: 'Note (pranzo, cosa vedere...)', onchange: (e) => { s.note = e.target.value; dirty = true; saveBtn.textContent = 'Salva il piano (modifiche non salvate)'; } }))));
    });
    saveBtn.disabled = closed;
    drawMap();
  }

  function drawMap() {
    if (map) map.remove();
    map = zoneMap(mapBox, zone, { stops: sorted() });
  }

  // ---------- Vincoli ----------
  function scheduleEval() { clearTimeout(evalTimer); evalTimer = setTimeout(evaluate, 700); }

  async function evaluate() {
    const seq = ++evalSeq;
    const list = sorted();
    const out = [h('h2', null, 'Vincoli di consegna')];
    if (!list.length) {
      out.push(h('p', { class: 'note' }, part === 'A' ? 'Quando hai le tappe, controllo che il turno B possa partire.' : 'Quando hai le tappe, controllo che si rientri a Tirana entro le 23:30.'));
      return paint(out);
    }
    const last = list.at(-1);
    const endMin = parseHM(last.time) + CONFIG.stopMin;
    const warnings = windowWarnings(list, shift);
    let info = '';
    try {
      if (part === 'A') {
        const otherSeat = SEATS.find((s) => ctx.state.draw[s].shift === day + 'B');
        const gate = gatePoint(ctx.state.draw[otherSeat].zone);
        const d = await geo.drive(last, gate);
        if (seq !== evalSeq) return;
        info = `Dall'ultima tappa alla "porta" della fetta ${ZONES[ctx.state.draw[otherSeat].zone].name}: circa ${Math.round(d.min)} minuti${d.approx ? ' (stima)' : ''}. Fine turno stimata: ${fmtHM(endMin)}.`;
        warnings.push(...checkConstraints({ kind: 'A', endMin, driveMin: d.min }).warnings);
      } else {
        const d = await geo.drive(last, CONFIG.center);
        if (seq !== evalSeq) return;
        info = `Rientro a Tirana dall'ultima tappa: circa ${Math.round(d.min)} minuti${d.approx ? ' (stima)' : ''}. Arrivo stimato: ${fmtHM(Math.round(endMin + d.min))}.`;
        warnings.push(...checkConstraints({ kind: 'B', endMin, driveMin: d.min }).warnings);
      }
    } catch { info = 'Non riesco a calcolare i tempi di guida adesso.'; }
    out.push(h('p', null, info));
    out.push(warnings.length
      ? h('ul', { class: 'warn' }, warnings.map((w) => h('li', null, w)))
      : h('p', { class: 'verdict dentro' }, 'Tutto in regola.'));
    out.push(h('p', { class: 'note' }, `La fine del turno si stima come orario dell'ultima tappa più ${CONFIG.stopMin} minuti di sosta. Gli avvisi non bloccano il salvataggio.`));
    paint(out);
  }
  function paint(nodes) { clear(constraintBox); constraintBox.append(...nodes); }

  // ---------- Salvataggio e passaggio di consegne ----------
  async function save() {
    if (closed) return;
    saveBtn.disabled = true;
    notice.textContent = 'Salvo...';
    notice.className = 'msg';
    try {
      stops = sorted();
      await ctx.store.savePlan(ctx.code, ctx.seat, mine.shift, stops);
      let extra = '';
      if (part === 'A') extra = stops.length ? await publishHandoff() : await publishEmptyHandoff();
      dirty = false;
      saveBtn.textContent = 'Salva il piano';
      notice.textContent = `Piano salvato.${extra}`;
    } catch (e) {
      notice.textContent = `Non sono riuscito a salvare: ${e.message}`;
    }
    saveBtn.disabled = false;
  }

  // Piano A svuotato: il passaggio di consegne precedente non deve restare (le regole non permettono delete)
  async function publishEmptyHandoff() {
    const r = roundHandoff({ lat: CONFIG.center.lat, lng: CONFIG.center.lng, km: 0, min: 0, endMin: 15 * 60 });
    await ctx.store.saveHandoff(ctx.code, day, { ...r, label: 'Nessun piano' });
    return ' Il turno B vede che non c\'è ancora un piano.';
  }

  async function publishHandoff() {
    const last = stops.at(-1);
    const [d, label] = await Promise.all([geo.drive(CONFIG.center, last), geo.reverseLabel(last.lat, last.lng)]);
    const endMin = parseHM(last.time) + CONFIG.stopMin;
    const r = roundHandoff({ lat: last.lat, lng: last.lng, km: d.km, min: d.min, endMin });
    await ctx.store.saveHandoff(ctx.code, day, { ...r, label: label.slice(0, 40) });
    return ` Il turno B vede solo un'area approssimata (${label}) e l'orario di consegna${r.late ? ', con l\'avviso che finisci dopo le 15:00' : ''}.`;
  }

  // ---------- Proposte dall'AI ----------
  function takeProposal() {
    let raw;
    try { raw = sessionStorage.getItem(PROPOSAL_KEY); sessionStorage.removeItem(PROPOSAL_KEY); } catch { return; }
    if (!raw) return;
    let list = [];
    try { list = JSON.parse(raw); } catch { return; }
    let dropped = 0;
    for (const p of list) {
      const check = Number.isFinite(p.lat) && Number.isFinite(p.lng) ? classify(p, zone) : { ok: false };
      if (check.ok) stops.push({ name: p.name, lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)), time: /^\d{2}:\d{2}$/.test(p.time) ? p.time : defaultTime(), note: p.note || '', check: check.level });
      else dropped++;
    }
    dirty = true;
    notice.textContent = `Inserite ${list.length - dropped} tappe proposte dall'AI${dropped ? `, ${dropped} scartate perché fuori fetta` : ''}. Controllale e salva.`;
    notice.className = 'msg';
  }

  // ---------- Avvio ----------
  view.append(
    h('section', { class: 'card' },
      h('h1', null, 'Le tue tappe'),
      h('p', { class: 'lead' }, `Fetta ${z.name}, ${lc(SHIFT_NAMES[mine.shift])} (${hours(shift)})`),
      h('p', { class: 'note' }, 'Solo tu vedi queste tappe, fino alla rivelazione.')),
    listBox, mapBox, constraintBox, searchBox, notice, saveBtn);
  renderSearch();
  renderList();
  paint([h('h2', null, 'Vincoli di consegna'), h('p', { class: 'note' }, 'Carico il tuo piano...')]);

  ctx.store.getPlan(ctx.code, ctx.seat, ctx.seat).then((r) => {
    if (r.plan?.stops) stops = r.plan.stops.map((s) => ({ ...s }));
    takeProposal();
    renderList();
    evaluate();
    if (dirty) saveBtn.textContent = 'Salva il piano (modifiche non salvate)';
  }).catch((e) => { notice.textContent = `Non riesco a leggere il tuo piano: ${e.message}`; });

  return { update() {}, destroy() { clearTimeout(evalTimer); evalSeq++; map?.remove(); } };
}
