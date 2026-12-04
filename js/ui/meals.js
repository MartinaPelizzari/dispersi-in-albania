// Scheda "Pasti": chi ha la mattina propone 2-3 posti per il pranzo, chi ha il pomeriggio per la cena.
// Le proposte si aprono a tutti quando il turno A del giorno è sbloccato (2 voti) o con i 4 voti "rivela tutto"; ognuno vota il preferito.
import { CONFIG } from '../config.js';
import { localKey } from '../keys.js';
import { generateMeals, explainAiError } from '../ai.js';
import { now } from '../clock.js';
import { shiftDay, shiftPart, mealOfShift, fmtHM, tiranaMinutes, A_END, B_START, B_END, tallyMeal, validMealOptions, mealDistanceWarning, mealNextPoint, mealFromPoint, mealDetour, mealDetourLabel } from '../logic.js';
import { h, clear, fmtDay, icon, toast } from './dom.js';
import { placeSearch } from './place-search.js';
import { mealWatcher, mealIsOpen } from './meal-watch.js';

const DAY_NAMES = { sat: 'sabato', sun: 'domenica' };
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const KINDS = {
  pranzo: { title: 'Pranzo', when: `${fmtHM(A_END)}-${fmtHM(B_START)}`, ic: 'Utensils', of: 'il pranzo', near: 'dove finisce la tua mattina' },
  cena: { title: 'Cena', when: `dalle ${fmtHM(B_END)}`, ic: 'Moon', of: 'la cena', near: 'dove finisce il tuo pomeriggio' },
};
const mapLink = (p) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`;

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  let watcher = null;
  let shiftKey = null;
  let dead = false;
  let draft = [null, null, null]; // proposte in modifica
  let dirty = false;
  let savedKey = '';
  let lastStop = null;
  let busy = false;
  // Bozza locale delle proposte: sopravvive a chiusura o ricarica. Resta sul telefono (non su meals/{id}: ogni scrittura azzererebbe i voti).
  const draftKey = () => localKey(`draft:meal:${ctx.code}:${ctx.seat}:${myId()}`);
  const setDraft = (v) => { try { if (v) localStorage.setItem(draftKey(), JSON.stringify(v)); else localStorage.removeItem(draftKey()); } catch { /* niente */ } };
  const touch = () => { dirty = true; setDraft(draft); };
  function restoreDraft() {
    const id = myId();
    if (!id || locked(id)) { if (id) setDraft(null); return; }
    let v = null;
    try { v = JSON.parse(localStorage.getItem(draftKey())); } catch { /* bozza illeggibile */ }
    if (!Array.isArray(v) || v.length !== 3 || !v.some(Boolean)) return;
    draft = v.map((p) => (p && p.name ? p : null)); dirty = true;
    renderEditor();
    say('Ho ripristinato le proposte che non avevi ancora salvato.', 'info');
  }
  const editorBox = h('section', { class: 'card stack meal-editor' });
  const cardsBox = h('div', { class: 'stack' });
  const msg = h('p', { class: 'alert', role: 'status', hidden: true });

  const say = (text, kind = '') => { msg.textContent = text; msg.className = `alert${kind ? ` alert--${kind}` : ''}`; msg.hidden = !text; };
  const opensLabel = (id) => `lo sblocco della mattina di ${DAY_NAMES[id.slice(0, 3)]} (2 voti in Piani)`;

  // ---------- Le tue proposte ----------
  const myId = () => { const k = ctx.state.slot?.shift; return k ? `${shiftDay(k)}-${shiftPart(k) === 'A' ? 'pranzo' : 'cena'}` : null; };
  const locked = (id) => now() >= new Date(ctx.state.trip.shifts[ctx.state.slot.shift].end);

  // "Sulla strada": quanto un posto allunga il viaggio verso la fase dopo (inizio del pomeriggio o casa), senza mostrare dove.
  // Chi propone usa la sua ultima tappa; gli altri l'area approssimata dove finisce il turno di chi propone.
  function onWay(id, place) {
    const st = ctx.state;
    const geo = { basis: st.basis, summaries: st.summaries, home: CONFIG.home };
    const from = (id === myId() && lastStop) || mealFromPoint(id, geo);
    return mealDetourLabel(mealDetour(from, place, mealNextPoint(id, geo)), id.split('-')[1]);
  }

  function renderEditor() {
    const id = myId();
    if (!id) return;
    const [day, kind] = id.split('-');
    const k = KINDS[kind];
    clear(editorBox);
    editorBox.append(h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon(k.ic)), h('h2', null, `Le tue proposte per ${k.of} di ${DAY_NAMES[day]}`)));
    if (locked(id)) {
      editorBox.append(h('p', { class: 'alert alert--info' }, 'Il pasto è iniziato: le proposte non si possono più modificare.'));
      return;
    }
    editorBox.append(
      h('p', null, `Proponi 2 o 3 posti vicino a ${k.near}, entro ${CONFIG.mealMaxMin} minuti di guida dall'ultima tappa. ${kind === 'cena' ? 'Pensa anche al rientro a Tirana. ' : ''}Le note non devono svelare le tue tappe.`),
      h('p', { class: 'hint' }, mealIsOpen(ctx, id) ? 'Gli altri le vedono già: se le modifichi, i voti ripartono da zero.' : `Gli altri le vedono dopo ${opensLabel(id)}. Se modifichi le proposte i voti ripartono da zero.`));
    if (!lastStop) editorBox.append(h('p', { class: 'hint' }, 'Salva prima il piano nella scheda Tappe: così posso avvisarti se un posto è troppo lontano dall\'ultima tappa.'));

    draft.forEach((p, i) => {
      const label = `Posto ${i + 1}${i === 2 ? ' (facoltativo)' : ''}`;
      if (!p) {
        editorBox.append(h('div', { class: 'stack tight' }, h('p', { class: 'eyebrow' }, label),
          placeSearch({ id: `mq${i}`, label, placeholder: 'es. trattoria, lungomare, centro di Krujë...', onPick: (r, box) => pick(i, r, box) })));
        return;
      }
      const warn = mealDistanceWarning(lastStop, p);
      const way = onWay(myId(), p);
      editorBox.append(h('div', { class: 'meal-pick stack tight' },
        h('div', { class: 'row between' }, h('div', null, h('p', { class: 'eyebrow' }, label), h('strong', null, p.name),
          way ? h('p', { class: 'hint meal-way' }, icon('Route', { size: 14 }), ` ${way}`) : null),
          h('button', { class: 'btn btn--ghost btn--icon is-danger', type: 'button', 'aria-label': `Togli ${p.name}`, onclick: () => { draft[i] = null; touch(); renderEditor(); } }, icon('Trash2'))),
        warn ? h('p', { class: 'alert alert--warn' }, warn) : null,
        h('label', { class: 'sr', for: `mn${i}` }, `Nota su ${p.name}`),
        h('input', { id: `mn${i}`, class: 'input--quiet', type: 'text', maxlength: 160, value: p.note || '', placeholder: 'Nota facoltativa (cosa si mangia, atmosfera...)',
          oninput: (e) => { p.note = e.target.value; touch(); syncSave(); } })));
    });

    const aiBtn = h('button', { class: 'btn btn--secondary btn--block', type: 'button', onclick: () => ask(aiBtn) }, icon('WandSparkles'), 'Chiedimi 3 proposte');
    aiBtn.disabled = busy;
    const saveBtn = h('button', { class: 'btn btn--primary btn--block', type: 'button', id: 'meal-save', onclick: save }, icon('Check'), 'Salva le proposte');
    editorBox.append(aiBtn, saveBtn, msg);
    syncSave();
  }

  function filled() { return draft.filter(Boolean).map((p) => ({ name: p.name, lat: p.lat, lng: p.lng, ...(p.note?.trim() ? { note: p.note.trim().slice(0, 160) } : {}) })); }
  function syncSave() {
    const b = editorBox.querySelector('#meal-save');
    if (b) b.disabled = busy || !validMealOptions(filled());
  }

  function pick(i, r, box) {
    const p = { name: r.name.slice(0, 60), lat: Number(r.lat.toFixed(5)), lng: Number(r.lng.toFixed(5)), note: '' };
    if (!validMealOptions([p, p])) {
      clear(box);
      box.append(h('p', { class: 'alert', role: 'alert' }, 'Questo posto è fuori dall\'Albania: scegline uno vicino a Tirana o al tuo percorso.'));
      return;
    }
    draft[i] = p; touch(); say('');
    renderEditor();
  }

  async function save() {
    const id = myId();
    const opts = filled();
    if (!validMealOptions(opts)) { say('Servono almeno 2 posti (al massimo 3).', 'warn'); return; }
    busy = true; syncSave();
    try {
      await ctx.store.saveMeal(ctx.code, id, opts, ctx.seat);
      dirty = false; setDraft(null); savedKey = JSON.stringify(opts);
      toast('Proposte salvate', { icon: 'Utensils' });
      say('Proposte salvate. Se le avevi già salvate, i voti sono ripartiti da zero.', 'ok');
    } catch (e) { say(`Non sono riuscito a salvare: ${e.message}`); }
    busy = false; syncSave();
  }

  async function spend() {
    try { await ctx.store.bumpUsage(ctx.code, ctx.seat, CONFIG.aiMsgLimit); } catch (e) {
      if (e?.code === 'permission-denied') { const l = new Error('Messaggi finiti.'); l.limit = true; throw l; }
      throw e;
    }
  }

  async function ask(btn) {
    if (busy) return;
    busy = true; btn.disabled = true; say('Cerco 3 posti...', 'info');
    try {
      await spend();
      const kind = myId().split('-')[1];
      const res = await generateMeals(await ctx.aiContext(), kind);
      const list = (res.options || []).filter((o) => o && o.name && Number.isFinite(o.lat) && Number.isFinite(o.lng))
        .map((o) => ({ name: String(o.name).slice(0, 60), lat: Number(o.lat.toFixed(5)), lng: Number(o.lng.toFixed(5)), note: String(o.note || '').slice(0, 160) }))
        .filter((o) => validMealOptions([o, o])).slice(0, 3);
      if (list.length < 2) { const own = new Error('L\'AI non ha proposto posti validi: riprova o cerca tu i posti.'); own.own = true; throw own; }
      draft = [list[0], list[1], list[2] || null]; touch();
      busy = false;
      renderEditor();
      say('Ecco le proposte: controllale, ritocca le note e salva.', 'info');
    } catch (e) {
      busy = false;
      if (!dead) { renderEditor(); say(e.own ? e.message : explainAiError(e)); }
    }
  }

  // ---------- Schede dei pasti ----------
  function optionRow(id, meal, i, t, myVote) {
    const o = meal.options[i];
    const win = t.winner === i;
    return h('li', { class: `meal-opt${win ? ' is-winner' : ''}${myVote === i ? ' is-mine' : ''}` },
      h('div', { class: 'meal-opt-main' },
        h('div', { class: 'row between' }, h('strong', null, o.name),
          win ? h('span', { class: 'status status--ok' }, icon('Trophy', { size: 14 }), t.total === 4 ? 'Si va qui' : 'In testa') : null),
        o.note ? h('p', { class: 'tl-note' }, o.note) : null,
        (() => { const way = onWay(id, o); return way ? h('p', { class: 'hint meal-way' }, icon('Route', { size: 14 }), ` ${way}`) : null; })(),
        h('a', { class: 'link', href: mapLink(o), target: '_blank', rel: 'noopener' }, icon('MapPin', { size: 14 }), 'Apri sulla mappa')),
      h('div', { class: 'meal-opt-vote' },
        h('span', { class: 'meal-count' }, h('b', null, t.counts[i]), t.counts[i] === 1 ? ' voto' : ' voti'),
        h('button', { class: `btn btn--sm ${myVote === i ? 'btn--primary' : 'btn--secondary'}`, type: 'button', 'aria-pressed': String(myVote === i), 'aria-label': `Vota ${o.name}`, 'data-vote': `${id}:${i}`,
          onclick: async (e) => {
            e.currentTarget.disabled = true;
            try { await ctx.store.voteMeal(ctx.code, id, ctx.seat, i); } catch (err) { toast(err.message || 'Non puoi votare ora.', { icon: 'CircleAlert', error: true }); }
            renderCards();
            cardsBox.querySelector(`[data-vote="${id}:${i}"]`)?.focus();
          } }, myVote === i ? 'Il tuo voto' : 'Voto questo')));
  }

  function mealCard(id) {
    const [day, kind] = id.split('-');
    const k = KINDS[kind];
    const mine = id === myId();
    const d = watcher.data[id];
    const head = h('div', { class: 'card-head' }, h('span', { class: 'card-icon' }, icon(k.ic)),
      h('div', null, h('h3', null, k.title), h('p', { class: 'hint' }, k.when)));
    let body;
    if (!mealIsOpen(ctx, id)) {
      body = mine
        ? h('p', { class: 'hint' }, `Le tue proposte, qui sopra, restano segrete: gli altri le vedono dopo ${opensLabel(id)}.`)
        : h('div', null, h('span', { class: 'stamp' }, 'Segreto'), h('p', { class: 'hint' }, `Segreto fino a ${opensLabel(id)}, o prima se tutti e 4 rivelate tutto.`));
    } else if (!d) body = h('p', { class: 'hint' }, 'Carico...');
    else if (d.error) body = h('p', { class: 'alert', role: 'alert' }, 'Non riesco a leggere le proposte adesso.');
    else if (d.secret || !d.meal) body = h('p', { class: 'hint' }, mine ? 'Non hai ancora salvato le tue proposte: scrivile qui sopra.' : 'Ancora nessuna proposta per questo pasto.');
    else {
      const t = tallyMeal(d.meal.votes, d.meal.options.length);
      const myVote = Number.isInteger(d.meal.votes?.[ctx.seat]) ? d.meal.votes[ctx.seat] : null;
      body = h('div', { class: 'stack tight' },
        h('ul', { class: 'meal-opts' }, d.meal.options.map((_, i) => optionRow(id, d.meal, i, t, myVote))),
        h('p', { class: 'hint', role: 'status' }, t.total ? `${t.total} su 4 hanno votato. Scegli il tuo preferito: puoi cambiarlo.` : 'Nessun voto ancora: scegli il tuo preferito, puoi cambiarlo.'));
    }
    return h('section', { class: 'card stack meal-card' }, head, body);
  }

  function renderCards() {
    if (dead || !watcher) return;
    clear(cardsBox);
    for (const day of ['sat', 'sun']) {
      cardsBox.append(h('h2', { class: 'meal-day' }, cap(fmtDay(ctx.state.trip.shifts[`${day}A`].start))),
        mealCard(`${day}-pranzo`), mealCard(`${day}-cena`));
    }
  }

  function adoptSaved() {
    const id = myId();
    const d = watcher.data[id];
    if (!d) return;
    const key = d.meal ? JSON.stringify(d.meal.options) : '';
    if (key === savedKey) return;
    savedKey = key;
    if (!dirty && d.meal) { draft = [0, 1, 2].map((i) => (d.meal.options[i] ? { ...d.meal.options[i] } : null)); renderEditor(); }
  }

  function build() {
    watcher?.destroy(); watcher = null; savedKey = ''; draft = [null, null, null]; dirty = false; lastStop = null;
    clear(view);
    const st = ctx.state;
    shiftKey = st.slot?.shift || null;
    if (!shiftKey) {
      view.append(h('header', { class: 'page-head' }, h('h1', { tabindex: '-1' }, 'Pasti')),
        h('section', { class: 'empty' },
          h('span', { class: 'empty-icon' }, icon('Utensils')),
          h('h3', null, 'I pasti arrivano dopo i turni'),
          h('p', null, 'Il pranzo e la cena non fanno parte del piano: si decidono insieme. Quando i 4 piani sono pronti l\'app assegna i turni; poi chi ha la mattina propone 2-3 posti per il pranzo, chi ha il pomeriggio per la cena, e qui si vota.'),
          h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => ctx.go('/tappe') }, icon('Route', { size: 16 }), 'Vai alle tappe')));
      return;
    }
    watcher = mealWatcher(ctx, ['sat-pranzo', 'sat-cena', 'sun-pranzo', 'sun-cena'], () => { if (dead) return; adoptSaved(); renderCards(); });
    view.append(
      h('header', { class: 'page-head' }, h('h1', { tabindex: '-1' }, 'Pasti'),
        h('p', { class: 'hint' }, 'Pranzo e cena si decidono insieme. Le proposte restano segrete finché non si sblocca la mattina di quel giorno e non mostrano chi le ha fatte; la serata si decide fuori dall\'app.')),
      h('div', { class: 'alert alert--warn meal-todo', role: 'status' }, h('span', null, `Tocca a te proporre ${mealOfShift(shiftKey).label}: inserisci 2 o 3 posti qui sotto.`),
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => editorBox.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, icon('Utensils', { size: 16 }), 'Inserisci le proposte')),
      editorBox, cardsBox);
    renderEditor();
    restoreDraft();
    renderCards();
    watcher.sync();
    ctx.store.getPlan(ctx.code, ctx.seat, ctx.seat).then((r) => {
      const s = r.plan?.stops?.at(-1);
      lastStop = s ? { name: s.name, lat: s.lat, lng: s.lng } : null;
      if (!dead && lastStop) renderEditor();
    }).catch(() => {});
  }

  function update() {
    const k = ctx.state.slot?.shift || null;
    if (k !== shiftKey) { build(); return; }
    watcher?.sync();
    renderCards();
  }

  build();
  return { update, destroy() { dead = true; watcher?.destroy(); } };
}
