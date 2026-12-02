// "La mia missione": fetta, turno (quando l'app lo ha deciso), vincoli, passaggio di consegne ricevuto, mappa.
import { CONFIG } from '../config.js';
import { SEATS, ALTS_MAX, scheduleShifts, hasAllSummaries, shiftDay, shiftPart, mealOfShift, fmtHM, tripCost, A_START, A_END, B_START, B_END } from '../logic.js';
import { swapState, shiftNote, clearShiftNote } from '../reschedule.js';
import { localKey } from '../keys.js';
import { ZONES } from '../zone.js';
import { h, clear, SHIFT_NAMES, SHIFT_WHEN, hours, fmtDay, icon } from './dom.js';
import { zoneMap } from './map.js';
import { unlockPanel } from './unlock.js';

export function mount(root, ctx) {
  const view = h('div', { class: 'stack' });
  root.append(view);
  let map;
  let lastKey = '';
  let swapMsg = '';
  // Il sì dato a una proposta si ricorda (per fotografia): se la proposta viene sostituita se ne avvisa
  const votedKey = localKey(`swap-voted:${ctx.code}:${ctx.seat}`);
  const getVoted = () => { try { return localStorage.getItem(votedKey); } catch { return null; } };
  const setVoted = (basis) => { try { if (basis) localStorage.setItem(votedKey, JSON.stringify(basis)); else localStorage.removeItem(votedKey); } catch { /* niente */ } };
  // Riga sulle alternative: un nodo solo, aggiornato dall'ascolto del documento alts/{seat} (non dipende dal resto della pagina)
  const altText = h('span', null, 'Leggo le tue alternative...');
  const altLine = h('section', { class: 'card stack alt-line' },
    h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Repeat')), h('h2', null, 'Alternative al piano')),
    h('p', null, altText),
    h('div', null, h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => ctx.go('/tappe') }, icon('Route', { size: 16 }), 'Gestisci le alternative')));
  const stopAlts = ctx.store.watchAlts(ctx.code, ctx.seat, (r) => {
    if (r.error) { altText.textContent = 'Non riesco a leggere le tue alternative adesso.'; return; }
    const n = r.items.length;
    altText.textContent = n
      ? `Hai ${n} ${n === 1 ? 'alternativa' : 'alternative'} al piano principale: se piove, se c'è traffico o se siete stanchi puoi cambiare. Il piano principale resta quello che conta per i turni.`
      : `Nessuna alternativa per ora: per pioggia, chiusure, traffico o stanchezza puoi tenerne fino a ${ALTS_MAX} accanto al piano principale.`;
  });

  function render() {
    const st = ctx.state;
    if (!st.drawn) { ctx.go('/lobby'); return; }
    const shift = st.slot?.shift || null;
    const ready = SEATS.filter((s) => st.summaries?.[s]).length;
    const iReady = !!st.summaries?.[ctx.seat];
    const swap = shift ? swapState(st) : null;
    const tc = tripCost(st.summaries);
    const note = shift ? shiftNote(ctx, shift) : null;
    const iVotedSwap = !!swap?.votes.includes(ctx.seat);
    const changedVote = !!swap && !iVotedSwap && !!getVoted() && getVoted() !== JSON.stringify(swap.p.basis);
    const key = JSON.stringify([st.mine, shift, ready, iReady, st.trip.names, st.trip.shifts, shift && st.handoffs?.[shiftDay(shift)], tc, swap && [swap.p, swap.votes, !!swap.doc], note, swapMsg, changedVote, hasAllSummaries(st.basis) && st.slot && scheduleShifts(st.basis).slots[ctx.seat]?.shift, st.trip.unlock, st.trip.votes, !!st.scheduled]);
    if (key === lastKey) return; // niente da ridisegnare: la mappa resta com'è
    lastKey = key;
    if (map) { map.remove(); map = null; }
    clear(view);
    const mine = st.mine;
    const z = ZONES[mine.zone];
    const part = shift ? shiftPart(shift) : null;
    const day = shift ? shiftDay(shift) : null;
    const sh = shift ? st.trip.shifts[shift] : null;
    const rawHandoff = part === 'B' ? st.handoffs?.[day] : null;
    const handoff = rawHandoff?.label === 'Nessun piano' ? null : rawHandoff;

    const rules = [];
    if (!shift) {
      rules.push(`Prepara un solo piano, senza pasti: non sai se sarà di mattina (${fmtHM(A_START)}-${fmtHM(A_END)}, partendo da casa in macchina alle ${fmtHM(A_START)}) o di pomeriggio (${fmtHM(B_START)}-${fmtHM(B_END)}, partendo dal posto del pranzo), di sabato o di domenica. Lo decide l'app quando tutti e 4 hanno detto che il piano è pronto.`);
      rules.push('Punta a 3-3,5 ore in tutto, viaggi compresi: guida dalla partenza alla prima tappa e tra le tappe, più le soste. Oltre 4 ore non entra in nessun turno e l\'app non ti lascia dire che è pronto.');
      rules.push(`Pranzo (${fmtHM(A_END)}-${fmtHM(B_START)}) e cena (dalle ${fmtHM(B_END)}) non vanno nel piano: si decidono insieme, con i posti proposti da chi ha il turno prima.`);
      rules.push(`Se il piano sarà di mattina, deve finire entro le ${fmtHM(A_END)} vicino a un posto adatto al pranzo e a non più di ${CONFIG.handoffMaxMin} minuti da casa. Se sarà di pomeriggio, parte alle ${fmtHM(B_START)} da lì e finisce entro le ${fmtHM(B_END)}.`);
      rules.push(`A inizio dicembre il sole tramonta verso le 16: segna "serve luce" le soste all'aperto e "meglio di sera" i locali, così l'app le mette nel turno giusto (di pomeriggio la luce c'è solo fino alle 16).`);
    } else if (part === 'A') {
      rules.push(`Il piano dura circa 3-3,5 ore, viaggi compresi (massimo 4): la guida da casa alla prima tappa e tra le tappe conta. Parti da casa alle ${fmtHM(A_START)}.`);
      rules.push(`Finisci entro le ${fmtHM(A_END)} vicino a un posto adatto al pranzo e a non più di ${CONFIG.handoffMaxMin} minuti di guida da casa, così chi guida dopo di te può partire in qualunque direzione.`);
      rules.push('Salva il piano: l\'app comunica a chi ha il pomeriggio solo dove finisce la tua mattina, in modo approssimato.');
      rules.push('Entro la fine del turno proponi 2 o 3 posti per il pranzo (scheda Pasti): gli altri votano.');
    } else {
      rules.push('Il piano dura circa 3-3,5 ore, viaggi compresi (massimo 4): la guida dal posto del pranzo alla prima tappa e tra le tappe conta.');
      rules.push(`Parti alle ${fmtHM(B_START)} dal posto del pranzo e finisci entro le ${fmtHM(B_END)}. La cena si propone e si vota nella scheda Pasti; la serata si decide insieme, fuori dall'app${day === 'sat' ? ', e si dorme a Tirana' : ' (è l\'ultima sera, poi si rientra a Tirana)'}.`);
      rules.push('Proponi 2 o 3 posti per la cena (scheda Pasti): gli altri votano. Pensa anche al rientro a casa.');
    }
    rules.push(`Le tappe devono stare nella tua fetta (settore di 90° attorno a Tirana, fino a ${CONFIG.radiusKm} km). La fascia urbana entro ${CONFIG.urbanKm} km dal centro va bene per tutti.`);
    if (mine.zone === 'O') rules.push('Attenzione: la fetta Ovest è corta, la costa è a circa 35 km da Tirana. Puntate su mare, Durrës e dintorni.');

    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const pill = (ic, ...kids) => h('span', { class: 'meta-pill' }, icon(ic, { size: 16 }), ...kids);
    const meta = shift
      ? h('div', { class: 'mission-meta' }, pill('CalendarDays', cap(fmtDay(sh.start))), pill('Clock', h('span', { class: 'mono' }, hours(sh))), h('span', { class: 'meta-pill' }, `Turno ${part}`))
      : h('div', { class: 'mission-meta' }, pill('Hourglass', 'Turno da decidere'));
    const missionCard = h('section', { class: 'mission-card', 'data-zone': mine.zone },
      h('div', { class: 'mission-top' },
        h('div', { class: 'stack tight' }, h('p', { class: 'eyebrow' }, 'La tua missione'), h('span', { class: 'stamp' }, 'Riservato')),
        h('span', { class: 'zone-disc', 'aria-hidden': 'true' }, z.key)),
      h('h1', null, `Fetta ${z.name}`),
      meta,
      shift ? null : h('p', { class: 'lead small' }, 'Il turno lo assegna l\'app, dopo che tutti hanno preparato il loro piano.'));

    // Stato della pianificazione: attesa dei piani, oppure il turno assegnato e da dove si parte
    let turnCard;
    if (shift) {
      const from = part === 'A' ? 'casa' : (handoff ? `${handoff.label} (il posto del pranzo)` : 'casa');
      turnCard = h('section', { class: 'card stack' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('CalendarCheck')), h('h2', null, 'Il tuo turno')),
        h('p', { class: 'lead' }, `Il tuo piano va ${SHIFT_WHEN[shift]}.`),
        h('p', null, `Partirai da: ${from}.`));
    } else if (ready === 4) {
      turnCard = h('section', { class: 'card stack', role: 'status' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, h('span', { class: 'is-loading' }, icon('LoaderCircle'))), h('h2', null, 'Incastro i vostri piani')),
        h('p', null, 'L\'app sta incastrando i vostri piani nei quattro turni...'));
      turnCard.querySelector('svg')?.classList.add('spin');
    } else {
      turnCard = h('section', { class: 'card stack', role: 'status' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Hourglass')), h('h2', null, 'Il turno non è ancora deciso')),
        h('p', null, `${ready} su 4 piani pronti${iReady ? ': il tuo è pronto, aspettiamo gli altri' : ''}.`),
        h('p', { class: 'hint' }, 'Quando saranno pronti tutti e 4, l\'app assegna i turni e ti dice quando parti.'));
    }

    // Cambio del proprio turno dopo uno scambio approvato da tutti
    const changedCard = !note ? null : h('section', { class: 'card stack', role: 'status' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Repeat')), h('h2', null, 'Il tuo turno è cambiato')),
      h('p', { class: 'alert alert--warn' }, `Ora vai ${SHIFT_WHEN[shift]}.${mealOfShift(note.from).id !== mealOfShift(shift).id ? ` Ora tocca a te proporre ${mealOfShift(shift).label}: le proposte già inserite per l'altro pasto restano dove sono e le modifica chi lo propone adesso.` : ''}`),
      h('div', null, h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: () => { clearShiftNote(ctx); lastKey = ''; render(); } }, 'Ho capito')));

    // Il turno scritto deve coincidere con il calcolo dalla fotografia: le regole non possono verificarlo, quindi lo controlla ogni client
    const mismatch = !!(shift && hasAllSummaries(st.basis) && scheduleShifts(st.basis).slots[ctx.seat].shift !== shift);
    const mismatchCard = !mismatch ? null : h('p', { class: 'alert alert--info', role: 'status' }, 'Il tuo turno non corrisponde al calcolo: scrivete nel gruppo.');
    // Proposta di scambio dei turni: serve il sì di tutti e 4; il banner non dice chi ha quale turno
    let swapCard = null;
    if (swap) {
      const bits = [];
      if (swap.p.driveSaved >= 5) bits.push(`circa ${swap.p.driveSaved} minuti di guida in meno`);
      if (swap.p.overSaved > 0) bits.push(swap.noOver ? 'nessuno sfora più il turno' : 'meno minuti oltre il turno');
      if (!bits.length) bits.push(`orari più adatti a luce e sera (vantaggio stimato: circa ${swap.p.gain} minuti)`);
      swapCard = h('section', { class: 'card stack swap-banner', role: 'status' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Repeat')), h('h2', null, 'Un ordine dei turni migliore')),
        h('p', null, `C'è un ordine dei turni migliore: ${bits.join(' e ')}. Servono 4 sì entro sabato alle ${fmtHM(A_START)}. Se accettate, può cambiare il turno di qualcuno e il pasto da proporre.`),
        h('div', { class: 'actions' },
          h('button', { class: iVotedSwap ? 'btn btn--secondary btn--sm' : 'btn btn--primary btn--sm', type: 'button', disabled: !swap.doc, onclick: async () => {
            try { swapMsg = ''; await ctx.store.voteSwap(ctx.code, ctx.seat, !iVotedSwap, swap.p.basis); setVoted(!iVotedSwap ? swap.p.basis : null); } catch (e) { swapMsg = e.message; if (e.code === 'changed') setVoted(null); lastKey = ''; render(); }
          } }, iVotedSwap ? 'Ritira il mio sì' : 'Sì, ricalcola'),
          h('span', { class: 'note' }, swap.doc ? `${swap.count} su 4` : 'Preparo la proposta...')),
        changedVote ? h('p', { class: 'alert alert--warn', role: 'status' }, 'La proposta è cambiata: serve di nuovo il tuo sì.') : null,
        swapMsg ? h('p', { class: 'alert', role: 'alert' }, swapMsg) : null);
    }

    // Spesa delle tappe di tutto il gruppo: solo il totale, mai i costi dei singoli piani
    const tetto = CONFIG.budgetMaxEur;
    const hasCap = typeof tetto === 'number';
    const budgetCard = h('section', { class: 'card stack budget-total' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Flag')), h('h2', null, 'Spesa delle tappe')),
      h('p', null, tc.plans === 4
        ? `Spesa stimata delle tappe: ${tc.total} € a persona (somma dei 4 piani)${hasCap ? `, su un tetto di ${tetto} €` : ''}.`
        : `Spesa stimata delle tappe: ${tc.total} € a persona, calcolata su ${tc.plans} ${tc.plans === 1 ? 'piano' : 'piani'} su 4${hasCap ? `, su un tetto di ${tetto} €` : ''}.`),
      hasCap && tc.total > tetto ? h('p', { class: 'alert alert--warn', role: 'status' }, `Il totale supera il tetto di ${tc.total - tetto} €: conviene tagliare qualche tappa a pagamento.`) : null,
      h('p', { class: 'hint' }, 'Solo le tappe: pasti e benzina non sono compresi.'));

    const mealTodo = !shift ? null : h('section', { class: 'card stack meal-todo', role: 'status' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Utensils')), h('h2', null, `Tocca a te proporre ${mealOfShift(shift).label}`)),
      h('p', { class: 'alert alert--warn' }, part === 'A'
        ? `Quando i piani sono pronti, chi ha la mattina propone il pranzo: 2 o 3 posti vicino a dove finisce la tua mattina. Gli altri li vedono quando si sblocca la mattina di ${day === 'sat' ? 'sabato' : 'domenica'} e votano, senza sapere chi li ha proposti.`
        : `Chi ha il pomeriggio propone la cena: 2 o 3 posti vicino a dove finisce il tuo pomeriggio. Gli altri li vedono quando si sblocca la mattina di ${day === 'sat' ? 'sabato' : 'domenica'} e votano, senza sapere chi li ha proposti.`),
      h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => ctx.go('/pasti') }, icon('Utensils', { size: 16 }), 'Inserisci le proposte'));
    const actions = h('div', { class: 'actions' },
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => ctx.go('/tappe') }, icon('Route'), 'Pianifica le tappe'),
      h('button', { class: 'btn btn--secondary', type: 'button', onclick: () => ctx.go('/chat') }, icon('Sparkles'), 'Chiedi all\'AI'));
    const fact = (b, t) => h('div', { class: 'fact' }, h('b', null, b), h('span', null, t));
    const handoffCard = part !== 'B' ? null : h('section', { class: 'card stack' },
      h('div', { class: 'card-head' }, h('span', { class: 'card-icon card-icon--brand' }, icon('Car')), h('h2', null, 'Passaggio di consegne')),
      handoff
        ? [h('div', { class: 'facts' }, fact(`${handoff.end}`, 'fine mattina'), fact(`${handoff.km} km`, 'da casa'), fact(`${handoff.min} min`, 'di guida')),
          h('p', null, `La mattina finisce verso le ${handoff.end} vicino a ${handoff.label}: lì vicino si pranza insieme e alle ${fmtHM(B_START)} parti da lì. È a circa ${handoff.km} km da casa (${handoff.min} minuti di guida); l'area è approssimata, il riquadro rosso sulla mappa.`),
          handoff.late ? h('p', { class: 'alert alert--warn' }, `Attenzione: la mattina prevede di finire dopo le ${fmtHM(A_END)}, quindi il pranzo potrebbe slittare.`) : null]
        : h('p', { class: 'alert alert--info' }, `La mattina non ha ancora salvato il suo piano, quindi per ora non si sa dove si pranza. Se non cambia nulla, parti da casa alle ${fmtHM(B_START)}.`));
    const sw = (cls, text) => h('li', null, h('span', { class: `swatch ${cls}`, 'data-zone': mine.zone }), text);
    const mapCard = h('section', { class: 'map-card', 'data-zone': mine.zone },
      h('div', { class: 'map', id: 'mapbox', role: 'img', 'aria-label': `Mappa della fetta ${z.name}` }),
      h('ul', { class: 'map-legend' }, sw('', `Fetta ${z.name}`), sw('swatch--urban', 'Tirana, fascia urbana'), handoff ? sw('swatch--area', 'Area dell\'auto') : null));
    const rulesCard = h('section', { class: 'card stack', 'data-zone': mine.zone }, h('h2', null, 'Vincoli'), h('ul', { class: 'rules' }, rules.map((r) => h('li', null, r))));
    view.append(h('div', { class: 'split' },
      h('div', { class: 'stack' }, missionCard, mismatchCard, changedCard, swapCard, mealTodo, turnCard, budgetCard, unlockPanel(ctx), actions, altLine, handoffCard, rulesCard),
      h('div', { class: 'split-aside' }, mapCard)));
    map = zoneMap(view.querySelector('#mapbox'), mine.zone, { handoff });
  }

  render();
  return { update: render, destroy() { map?.remove(); stopAlts(); } };
}
