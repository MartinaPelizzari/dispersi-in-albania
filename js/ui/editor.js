// Editor delle tappe: ricerca luogo, verifica zona, vincoli di consegna, passaggio di consegne.
import { CONFIG } from '../config.js';
import { now } from '../clock.js';
import { shiftDay, shiftPart, parseHM, fmtHM, roundHandoff, checkConstraints, windowWarnings, tiranaMinutes } from '../logic.js';
import { ZONES, classify, haversine } from '../zone.js';
import { placesOf } from '../places.js';
import * as geo from '../geo.js';
import { h, clear, SHIFT_NAMES, hours, levelBadge, icon, zoneTag, toast } from './dom.js';
import { zoneMap } from './map.js';

export const PROPOSAL_KEY = 'dispersi:proposal';

export function mount(root, ctx) {
  const st0 = ctx.state;
  const mine = st0.mine;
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

  const view = h('div', { class: 'split' });
  root.append(view);
  const notice = h('p', { class: 'alert', role: 'status' });
  const listBox = h('div', { class: 'stack' });
  const constraintBox = h('section', { class: 'card stack', 'aria-live': 'polite' });
  const searchBox = h('div', { class: 'stack' });
  const saveState = h('span', { class: 'savebar-state' }, 'Modifiche non salvate');
  const saveBtn = h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'button', onclick: save }, 'Salva il piano');
  const saveBar = h('div', { class: 'savebar', 'data-dirty': 'false' }, saveState, saveBtn);
  const mapBox = h('div', { class: 'map map--sm', role: 'img', 'aria-label': 'Mappa delle tue tappe' });
  const title = h('h1', { tabindex: '-1' }, 'Le tue tappe');
  let focusStop = null;
  const setDirty = (d) => { dirty = d; saveBar.dataset.dirty = String(d); };

  const sorted = () => [...stops].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const changed = () => { setDirty(true); renderList(); scheduleEval(); };

  function defaultTime() {
    const last = sorted().at(-1);
    const t = last ? parseHM(last.time) + 90 : startMin + 60;
    return fmtHM(Math.min(t, 23 * 60 + 55));
  }

  function addStop(p, check) {
    const stop = { name: p.name, lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)), time: p.time || defaultTime(), note: p.note || '', check: check.level };
    stops.push(stop);
    focusStop = stop;
    toast('Tappa aggiunta', { icon: 'MapPin' });
    changed();
  }

  // ---------- Ricerca ----------
  function resultRow(name, sub, onclick) {
    return h('li', null, h('button', { class: 'result', type: 'button', onclick }, icon('MapPin'), h('span', null, h('strong', null, name), h('small', null, sub)), icon('Plus')));
  }

  function renderSearch() {
    clear(searchBox);
    if (closed) { searchBox.append(h('p', { class: 'alert alert--info' }, 'Il turno è finito: il piano non si può più modificare.')); return; }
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
        if (!rows.length) { results.append(h('p', { class: 'alert alert--info' }, 'Non trovo nulla: prova un altro nome o scrivilo in modo diverso.')); return; }
        results.append(h('ul', { class: 'results' }, rows.map((r) => resultRow(r.name, r.display, () => choose(r, results)))));
      } catch (err) {
        clear(results);
        results.append(h('p', { class: 'alert', role: 'alert' }, 'La ricerca non risponde (servizio gratuito, a volte è lento). Riprova tra poco o scegli dalle idee rapide.'));
      }
    }
    function choose(r, box) {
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
          try { sessionStorage.setItem('dispersi:chatdraft', `Cerco un'alternativa a "${r.name}" nella mia fetta (${z.name}). Cosa mi consigli?`); } catch { /* niente */ }
          ctx.go('/chat');
        } }, icon('Sparkles', { size: 16 }), 'Chiedi all\'AI'))));
    }
    const quick = h('details', { class: 'disclosure' },
      h('summary', null, `Idee rapide per la fetta ${z.name}`),
      h('ul', { class: 'results' }, placesOf(zone).map((p) => resultRow(p.name, p.desc, () => addStop(p, { level: 'dentro' })))));
    searchBox.append(
      h('form', { class: 'card stack', onsubmit: run },
        h('h2', null, 'Aggiungi una tappa'),
        h('div', { class: 'field' }, h('label', { class: 'sr', for: 'q' }, 'Cerca un luogo'),
          h('div', { class: 'search-row' }, h('div', { class: 'search' }, icon('Search'), q), h('button', { class: 'btn btn--primary', type: 'submit' }, 'Cerca'))),
        results),
      quick);
  }

  // ---------- Elenco ----------
  function marker(ic, text) {
    return h('li', { class: 'tl-item tl-item--marker' }, h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, icon(ic))), h('div', { class: 'tl-body' }, text));
  }
  function renderList() {
    clear(listBox);
    const list = sorted();
    if (!list.length) {
      listBox.append(h('div', { class: 'empty', 'data-zone': zone },
        h('span', { class: 'empty-icon' }, icon('MapPinned')),
        h('h3', null, 'Ancora nessuna tappa'),
        h('p', null, 'Cerca un luogo qui sotto o chiedi aiuto all\'AI.'),
        h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => ctx.go('/chat') }, icon('Sparkles', { size: 16 }), 'Chiedi all\'AI')));
    } else {
      const ho = ctx.state.handoffs?.[day];
      const first = part === 'B' && ho && ho.label !== 'Nessun piano' ? `L'auto ti aspetta vicino a ${ho.label}, dalle ${ho.end}` : 'Partenza da Tirana';
      const last = part === 'A' ? 'Fine turno, 15:00: consegna dell\'auto' : 'Rientro a Tirana entro le 23:30';
      let fresh = null;
      const items = list.map((s, i) => {
        const idx = stops.indexOf(s);
        const li = h('li', { class: 'tl-item' + (s === focusStop ? ' is-new' : '') },
          h('span', { class: 'tl-rail' }, h('span', { class: 'tl-dot' }, i + 1)),
          h('div', { class: 'tl-body' },
            h('div', { class: 'tl-title' },
              h('label', { for: `t${idx}`, class: 'sr' }, `Orario di ${s.name}`),
              h('input', { id: `t${idx}`, class: 'time-pill', type: 'time', value: s.time, disabled: closed, onchange: (e) => { s.time = e.target.value; changed(); } }),
              levelBadge(s.check),
              closed ? null : h('button', { class: 'btn btn--ghost btn--icon is-danger tl-remove', type: 'button', 'aria-label': `Togli ${s.name}`, onclick: () => { stops.splice(idx, 1); changed(); } }, icon('Trash2'))),
            h('strong', { class: 'tl-name' }, s.name),
            h('label', { for: `o${idx}`, class: 'sr' }, `Note su ${s.name}`),
            h('input', { id: `o${idx}`, class: 'input--quiet', type: 'text', value: s.note, disabled: closed, placeholder: 'Note (pranzo, cosa vedere...)', onchange: (e) => { s.note = e.target.value; setDirty(true); } })));
        if (s === focusStop) fresh = li;
        return li;
      });
      listBox.append(h('ol', { class: 'timeline timeline--edit', 'data-zone': zone }, marker('House', first), items, marker('Car', last)));
      if (fresh) { fresh.querySelector('input[type="time"]').focus({ preventScroll: false }); focusStop = null; }
    }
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
      out.push(h('p', { class: 'hint' }, part === 'A' ? 'Quando hai le tappe, controllo che l\'auto sia entro ' + CONFIG.handoffMaxMin + ' minuti da Tirana alle 15:00.' : 'Quando hai le tappe, controllo che si rientri a Tirana entro le 23:30.'));
      return paint(out);
    }
    const last = list.at(-1);
    const endMin = parseHM(last.time) + CONFIG.stopMin;
    const warnings = windowWarnings(list, shift);
    let info = '';
    try {
      if (part === 'A') {
        const d = await geo.drive(last, CONFIG.center);
        if (seq !== evalSeq) return;
        info = `Dall'ultima tappa a Tirana: circa ${Math.round(d.min)} minuti${d.approx ? ' (stima)' : ''}. Fine turno stimata: ${fmtHM(endMin)}.`;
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
      ? h('div', { class: 'alert alert--warn' }, h('ul', null, warnings.map((w) => h('li', null, w))))
      : h('p', { class: 'alert alert--ok' }, 'Tutto in regola.'));
    out.push(h('p', { class: 'hint' }, `La fine del turno si stima come orario dell'ultima tappa più ${CONFIG.stopMin} minuti di sosta. Gli avvisi non bloccano il salvataggio.`));
    paint(out);
  }
  function paint(nodes) { clear(constraintBox); constraintBox.append(...nodes); }

  // ---------- Salvataggio e passaggio di consegne ----------
  async function save() {
    if (closed) return;
    saveBtn.disabled = true;
    notice.textContent = '';
    notice.className = 'alert';
    try {
      stops = sorted();
      await ctx.store.savePlan(ctx.code, ctx.seat, mine.shift, stops);
      let extra = '';
      if (part === 'A') extra = stops.length ? await publishHandoff() : await publishEmptyHandoff();
      setDirty(false);
      notice.className = 'alert alert--ok';
      notice.textContent = `Piano salvato.${extra}`;
      toast('Piano salvato');
    } catch (e) {
      notice.className = 'alert';
      notice.textContent = `Non sono riuscito a salvare: ${e.message}`;
    }
    saveBtn.disabled = false;
  }

  // Piano A svuotato: il passaggio di consegne precedente non deve restare (le regole non permettono delete)
  async function publishEmptyHandoff() {
    const r = roundHandoff({ lat: CONFIG.center.lat, lng: CONFIG.center.lng, km: 0, min: 0, endMin: 15 * 60 });
    await ctx.store.saveHandoff(ctx.code, day, { ...r, label: 'Nessun piano' });
    return ' Chi guida dopo di te vede che non c\'è ancora un piano.';
  }

  async function publishHandoff() {
    const last = stops.at(-1);
    const [d, label] = await Promise.all([geo.drive(CONFIG.center, last), geo.reverseLabel(last.lat, last.lng)]);
    const endMin = parseHM(last.time) + CONFIG.stopMin;
    const r = roundHandoff({ lat: last.lat, lng: last.lng, km: d.km, min: d.min, endMin });
    await ctx.store.saveHandoff(ctx.code, day, { ...r, label: label.slice(0, 40) });
    return ` Chi guida dopo di te vede solo un'area approssimata (${label}) e l'orario di consegna${r.late ? ', con l\'avviso che finisci dopo le 15:00' : ''}.`;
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
      if (check.ok) stops.push({ name: p.name, lat: Number(p.lat.toFixed(5)), lng: Number(p.lng.toFixed(5)), time: /^\d{2}:\d{2}$/.test(p.time) ? p.time : defaultTime(), note: p.note || '', check: check.level });
      else dropped++;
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
        h('div', { class: 'row' }, zoneTag(zone), h('span', { class: 'eyebrow' }, `${SHIFT_NAMES[mine.shift]}, ${hours(shift)}`)),
        title,
        h('p', { class: 'secret-note' }, 'Solo tu vedi queste tappe, fino alla rivelazione.')),
      listBox, searchBox),
    h('div', { class: 'split-aside' }, h('div', { class: 'map-card', 'data-zone': zone }, mapBox), constraintBox, notice, saveBar));
  renderSearch();
  drawMap();
  saveBtn.disabled = closed;
  paint([h('h2', null, 'Vincoli di consegna'), h('p', { class: 'hint' }, 'Carico il tuo piano...')]);
  listBox.prepend(h('span', { class: 'skeleton skeleton--card' }));

  ctx.store.getPlan(ctx.code, ctx.seat, ctx.seat).then((r) => {
    if (r.plan?.stops) stops = r.plan.stops.map((s) => ({ ...s }));
    const proposed = takeProposal();
    renderList();
    evaluate();
    if (proposed) title.focus();
    setDirty(dirty);
  }).catch((e) => { notice.className = 'alert'; notice.textContent = `Non riesco a leggere il tuo piano: ${e.message}`; });

  return { update() {}, destroy() { clearTimeout(evalTimer); evalSeq++; map?.remove(); } };
}
