// "Missione": cruscotto rapido. Adesso (turno in corso o prossimo sbloccato), la giornata, e gli avvisi solo quando servono.
// Il resto sta altrove: tappe e regole del piano in Tappe, sblocco, spesa e piani sbloccati in Piani.
import { now } from '../clock.js';
import {
  SEATS, SHIFT_KEYS, MEAL_IDS, scheduleShifts, hasAllSummaries, shiftDay, shiftPart, mealOfShift, fmtHM, tiranaMinutes, nowShift, tripDayAt, dayCost, planCost, tallyMeal,
  tiranaRoute, tiranaLabel, isRevealed, TIRANA_START_MIN, isEatPlace, stopCost, A_START, A_END, B_START,
} from '../logic.js';
import { swapState, shiftNote, clearShiftNote } from '../reschedule.js';
import { localKey } from '../keys.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_WHEN, hours, fmtDay, icon } from './dom.js';
import { TURN_NAMES } from './unlock.js';
import { mealWatcher, mealIsOpen } from './meal-watch.js';
import { revealWatcher, revealedEntries, timesOf, mapsBlock } from './revealed.js';

const DAY_LABEL = { sat: 'Sabato', sun: 'Domenica' };

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  let swapMsg = '';
  let lastHtml = '';
  let tirana = []; // posti della giornata a Tirana (visibili a tutti)
  // Il sì dato a una proposta si ricorda (per fotografia): se la proposta viene sostituita se ne avvisa
  const votedKey = localKey(`swap-voted:${ctx.code}:${ctx.seat}`);
  const getVoted = () => { try { return localStorage.getItem(votedKey); } catch { return null; } };
  const setVoted = (basis) => { try { if (basis) localStorage.setItem(votedKey, JSON.stringify(basis)); else localStorage.removeItem(votedKey); } catch { /* niente */ } };

  const mealLine = (id) => {
    if (!mealIsOpen(ctx, id)) return 'Da sbloccare';
    const d = meals.data[id];
    if (!d) return 'Carico...';
    if (!d.meal) return 'Nessuna proposta';
    const t = tallyMeal(d.meal.votes, d.meal.options.length);
    return t.winner == null ? `Nessun voto ancora (${d.meal.options.length} proposte)` : `${d.meal.options[t.winner].name} (${t.counts[t.winner]} ${t.counts[t.winner] === 1 ? 'voto' : 'voti'})`;
  };
  const row = (label, value) => h('li', null, h('span', { class: 'eyebrow' }, label), h('span', null, value));

  // ---------- Adesso ----------
  function nowCard(st, entries) {
    const pick = nowShift({ unlock: st.trip.unlock, votes: st.trip.votes, shifts: st.trip.shifts, at: now() });
    const head = (text) => h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Clock')), h('h2', null, text));
    if (!pick) {
      const opened = SHIFT_KEYS.some((k) => isRevealed({ unlock: st.trip.unlock, votes: st.trip.votes, shift: k }));
      return h('section', { class: 'card stack now-card' }, head('Adesso'),
        h('p', null, opened ? 'Tutti i turni sbloccati sono finiti.' : 'Nessun turno sbloccato'),
        h('div', null, h('a', { class: 'btn btn--secondary btn--sm', href: '#/piani' }, icon(opened ? 'Route' : 'LockOpen', { size: 16 }), opened ? 'Vai a Piani' : 'Vai a Piani per sbloccare')));
    }
    const e = entries.find((x) => x.shiftKey === pick.key);
    if (!e) return h('section', { class: 'card stack now-card', role: 'status' }, head(pick.live ? 'Adesso' : 'Prossimo turno'), h('p', { class: 'hint' }, 'Carico il piano...'));
    const tl = timesOf(ctx, e, render);
    const nowMin = tiranaMinutes(now());
    const mine = e.seat === ctx.seat;
    const at = (t) => `~${fmtHM(Math.round(t))}`;
    const lines = [];
    if (e.loading) lines.push('Carico il piano...');
    else if (e.secret) lines.push('Piano ancora segreto.');
    else if (!e.stops.length) lines.push('Nessuna tappa inserita.');
    else if (!tl) lines.push(`Tappe: ${e.stops.map((y) => y.name).join(' → ')}`);
    else if (pick.live) {
      const i = tl.items.findIndex((t) => nowMin < t.depart);
      if (i < 0) lines.push('Il turno sta finendo.');
      else {
        const t = tl.items[i];
        lines.push(nowMin >= t.arrive ? `Ora: ${e.stops[i].name}, fino alle ${at(t.depart).slice(1)}` : `In viaggio verso: ${e.stops[i].name}, arrivo ${at(t.arrive)}`);
        if (e.stops[i + 1]) lines.push(`Dopo: ${e.stops[i + 1].name}, arrivo ${at(tl.items[i + 1].arrive)}`);
      }
    } else {
      lines.push(`Prima tappa: ${e.stops[0].name}, arrivo ${at(tl.items[0].arrive)}`);
      if (e.stops[1]) lines.push(`Poi: ${e.stops[1].name}, arrivo ${at(tl.items[1].arrive)}`);
    }
    const cost = planCost(e.stops);
    return h('section', { class: 'card stack now-card', 'data-zone': e.zone, role: 'status' }, head(pick.live ? 'Adesso' : 'Prossimo turno'),
      h('div', { class: 'stack tight' },
        h('p', { class: 'lead' }, `${TURN_NAMES[e.shiftKey]}, Fetta ${ZONES[e.zone].name}`),
        h('p', { class: 'hint' }, `di ${e.name}${mine ? ' (è il tuo turno)' : ''} · ${hours(st.trip.shifts[e.shiftKey])}`)),
      lines.length ? h('ul', { class: 'now-lines' }, lines.map((l) => h('li', null, l))) : null,
      cost > 0 ? h('p', { class: 'plan-cost' }, `Costo del turno: ${cost} € a persona`) : null,
      mapsBlock(e, { big: true }));
  }

  // ---------- La giornata ----------
  function dayCard(st, entries) {
    const day = tripDayAt(now());
    const byShift = Object.fromEntries(entries.map((e) => [e.shiftKey, e]));
    if (day === 'mon') {
      const visits = tirana.filter((p) => p.picked && !isEatPlace(p));
      const eat = tirana.filter((p) => p.picked && isEatPlace(p));
      // mezzo e orario scelti nella pagina Tirana (stessa fonte), altrimenti a piedi dalle 10:00
      let pref = null;
      try { pref = JSON.parse(localStorage.getItem(localKey('tirana-route'))); } catch { /* niente */ }
      const mode = pref?.mode === 'drive' ? 'drive' : 'walk';
      const startMin = Number.isFinite(pref?.startMin) ? pref.startMin : TIRANA_START_MIN;
      const how = `${mode === 'drive' ? 'in macchina' : 'a piedi'} dalle ${fmtHM(startMin)}${pref ? '' : ', predefinito'}`;
      const route = visits.length ? tiranaRoute({ places: visits, mode, startMin }) : null;
      const names = (list) => list.map((p) => p.name).join(', ') || 'Da scegliere';
      // costo: le visite spuntate e, per pranzo, cena e dopo cena, al massimo un locale (il più caro)
      const priciest = (kinds) => Math.max(0, ...eat.filter((p) => kinds.includes(p.kind)).map(stopCost));
      const cost = (route?.costTotal || 0) + priciest(['pranzo', 'pranzo-cena']) + priciest(['cena', 'pranzo-cena']) + priciest(['notte']);
      return h('section', { class: 'card stack' }, h('h2', null, tiranaLabel()),
        h('ol', { class: 'day-rows' },
          row(`Visite (${how})`, route ? `${route.items.map((x) => `${x.place.name} (~${fmtHM(Math.round(x.arrive))})`).join(' → ')}; rientro verso le ${fmtHM(Math.round(route.backAt))}` : 'Nessun posto scelto'),
          row('Pranzo', names(eat.filter((p) => p.kind !== 'cena' && p.kind !== 'notte'))),
          row('Cena', names(eat.filter((p) => p.kind === 'cena' || p.kind === 'pranzo-cena'))),
          eat.some((p) => p.kind === 'notte') ? row('Dopo cena', names(eat.filter((p) => p.kind === 'notte'))) : null),
        cost > 0 ? h('p', { class: 'plan-cost' }, `Costo stimato della giornata: ${cost} € a persona (visite più un locale per pasto, il più caro)`) : null,
        h('div', null, h('a', { class: 'btn btn--secondary btn--sm', href: '#/tirana' }, icon('Building2', { size: 16 }), 'Apri Tirana')));
    }
    const turn = (k) => {
      const e = byShift[k];
      return e ? `Fetta ${ZONES[e.zone].name}, ${hours(st.trip.shifts[k])}, di ${e.name}` : 'Da sbloccare';
    };
    const shown = ['A', 'B'].map((p) => byShift[`${day}${p}`]).filter(Boolean);
    const cost = dayCost(shown.map((e) => e.stops));
    return h('section', { class: 'card stack' }, h('h2', null, `La giornata: ${DAY_LABEL[day].toLowerCase()}`),
      h('ol', { class: 'day-rows' }, row('Mattina', turn(`${day}A`)), row('Pranzo', mealLine(`${day}-pranzo`)), row('Pomeriggio', turn(`${day}B`)), row('Cena', mealLine(`${day}-cena`))),
      shown.length ? h('p', { class: 'plan-cost' }, `${shown.length === 2 ? 'Costo della giornata' : 'Costo dei turni sbloccati'}: ${cost} € a persona`) : null);
  }

  function render() {
    const st = ctx.state;
    if (!st.drawn) { ctx.go('/lobby'); return; }
    rw.sync();
    meals.sync();
    const shift = st.slot?.shift || null;
    const ready = SEATS.filter((s) => st.summaries?.[s]).length;
    const iReady = !!st.summaries?.[ctx.seat];
    const swap = shift ? swapState(st) : null;
    const note = shift ? shiftNote(ctx, shift) : null;
    const iVotedSwap = !!swap?.votes.includes(ctx.seat);
    const changedVote = !!swap && !iVotedSwap && !!getVoted() && getVoted() !== JSON.stringify(swap.p.basis);
    const mine = st.mine;
    const z = ZONES[mine.zone];
    const part = shift ? shiftPart(shift) : null;
    const day = shift ? shiftDay(shift) : null;
    const sh = shift ? st.trip.shifts[shift] : null;
    const rawHandoff = part === 'B' ? st.handoffs?.[day] : null;
    const handoff = rawHandoff?.label === 'Nessun piano' ? null : rawHandoff;
    // solo i turni sbloccati contano nel cruscotto (il proprio turno si legge sempre, ma resta nella riga di stato finché non è sbloccato)
    const entries = revealedEntries(ctx, rw.info).filter((e) => isRevealed({ unlock: st.trip.unlock, votes: st.trip.votes, shift: e.shiftKey }));

    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const pill = (ic, ...kids) => h('span', { class: 'meta-pill' }, icon(ic, { size: 16 }), ...kids);
    const statusText = shift ? null : ready === 4 ? 'L\'app sta incastrando i piani nei quattro turni...' : `${ready} su 4 piani pronti${iReady ? ': il tuo è pronto, aspettiamo gli altri' : ''}. Poi l'app assegna i turni.`;
    const missionCard = h('section', { class: 'mission-card', 'data-zone': mine.zone },
      h('div', { class: 'mission-top' },
        h('div', { class: 'stack tight' }, h('p', { class: 'eyebrow' }, 'La tua missione'), h('span', { class: 'stamp' }, 'Riservato')),
        h('span', { class: 'zone-disc', 'aria-hidden': 'true' }, z.key)),
      h('h1', null, `Fetta ${z.name}`),
      shift
        ? h('div', { class: 'mission-meta' }, pill('CalendarDays', cap(fmtDay(sh.start))), pill('Clock', h('span', { class: 'mono' }, hours(sh))), h('span', { class: 'meta-pill' }, `Turno ${part}`))
        : h('div', { class: 'mission-meta' }, pill('Hourglass', 'Turno da decidere')),
      statusText ? h('p', { class: 'lead small', role: 'status' }, statusText) : null);

    // Avvisi: solo quando servono
    const alerts = [];
    if (note) alerts.push(h('section', { class: 'card stack', role: 'status' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Repeat')), h('h2', null, 'Il tuo turno è cambiato')),
      h('p', { class: 'alert alert--warn' }, `Ora vai ${SHIFT_WHEN[shift]}.${mealOfShift(note.from).id !== mealOfShift(shift).id ? ` Ora tocca a te proporre ${mealOfShift(shift).label}: le proposte già inserite per l'altro pasto restano dove sono e le modifica chi lo propone adesso.` : ''}`),
      h('div', null, h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => { clearShiftNote(ctx); render(); } }, 'Ho capito'))));
    // Il turno scritto deve coincidere con il calcolo dalla fotografia: le regole non possono verificarlo, quindi lo controlla ogni client
    if (shift && hasAllSummaries(st.basis) && scheduleShifts(st.basis).slots[ctx.seat].shift !== shift) alerts.push(h('p', { class: 'alert alert--info', role: 'status' }, 'Il tuo turno non corrisponde al calcolo: scrivete nel gruppo.'));
    // Proposta di scambio dei turni: serve il sì di tutti e 4; il banner non dice chi ha quale turno
    if (swap) {
      const bits = [];
      if (swap.p.driveSaved >= 5) bits.push(`circa ${swap.p.driveSaved} minuti di guida in meno`);
      if (swap.p.overSaved > 0) bits.push(swap.noOver ? 'nessuno sfora più il turno' : 'meno minuti oltre il turno');
      if (!bits.length) bits.push(`orari più adatti a luce e sera (vantaggio stimato: circa ${swap.p.gain} minuti)`);
      alerts.push(h('section', { class: 'card stack swap-banner', role: 'status' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Repeat')), h('h2', null, 'Un ordine dei turni migliore')),
        h('p', null, `C'è un ordine dei turni migliore: ${bits.join(' e ')}. Servono 4 sì entro sabato alle ${fmtHM(A_START)}. Se accettate, può cambiare il turno di qualcuno e il pasto da proporre.`),
        h('div', { class: 'actions' },
          h('button', { class: iVotedSwap ? 'btn btn--secondary btn--sm' : 'btn btn--primary btn--sm', type: 'button', disabled: !swap.doc, onclick: async () => {
            try { swapMsg = ''; await ctx.store.voteSwap(ctx.code, ctx.seat, !iVotedSwap, swap.p.basis); setVoted(!iVotedSwap ? swap.p.basis : null); } catch (e) { swapMsg = e.message; if (e.code === 'changed') setVoted(null); render(); }
          } }, iVotedSwap ? 'Ritira il mio sì' : 'Sì, ricalcola'),
          h('span', { class: 'note' }, swap.doc ? `${swap.count} su 4` : 'Preparo la proposta...')),
        changedVote ? h('p', { class: 'alert alert--warn', role: 'status' }, 'La proposta è cambiata: serve di nuovo il tuo sì.') : null,
        swapMsg ? h('p', { class: 'alert', role: 'alert' }, swapMsg) : null));
    }
    // Pasto da proporre (finché il turno non è finito)
    if (shift && now() < new Date(sh.end)) {
      alerts.push(h('section', { class: 'card stack meal-todo', role: 'status' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Utensils')), h('h2', null, `Tocca a te proporre ${mealOfShift(shift).label}`)),
        h('p', null, '2 o 3 posti vicino a dove finisce il tuo turno: gli altri li vedono quando si sblocca la mattina e votano, senza sapere chi li ha proposti.'),
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => ctx.go('/pasti') }, icon('Utensils', { size: 16 }), 'Inserisci le proposte')));
    }
    if (part === 'B' && handoff) alerts.push(h('p', { class: 'alert alert--info' }, `La mattina finisce verso le ${handoff.end} vicino a ${handoff.label} (circa ${handoff.km} km da casa): alle ${fmtHM(B_START)} parti da lì.${handoff.late ? ` Attenzione: finisce dopo le ${fmtHM(A_END)}, il pranzo potrebbe slittare.` : ''}`));

    // Si ridisegna solo se cambia qualcosa di visibile: così focus e annunci (role=status) non si perdono a ogni aggiornamento
    const next = h('div', { class: 'stack' }, missionCard, nowCard(st, entries), dayCard(st, entries), ...alerts);
    if (next.innerHTML === lastHtml) return;
    lastHtml = next.innerHTML;
    clear(view);
    view.append(...next.childNodes);
  }

  // I tre ascolti partono per ultimi: l'ascolto di Tirana in demo risponde subito e disegna la pagina
  const rw = revealWatcher(ctx, () => render());
  const meals = mealWatcher(ctx, MEAL_IDS, () => render());
  const stopTirana = ctx.store.watchTirana(ctx.code, (r) => { if (!r.error) { tirana = r.places; render(); } });
  render();
  return { update() { meals.sync(); render(); }, destroy() { rw.destroy(); meals.destroy(); stopTirana(); } };
}
