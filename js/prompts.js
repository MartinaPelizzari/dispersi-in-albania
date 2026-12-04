// Prompt di sistema per l'assistente. Tutto il contesto di gioco passa da qui.
import { CONFIG } from './config.js';
import { ZONES } from './zone.js';
import { fmtHM, tiranaMinutes, describeAlts, stopCost } from './logic.js';

const BOUNDS = {
  N: 'tra il rilevamento 315° e 45° da Tirana (da nord-ovest a nord-est)',
  E: 'tra 45° e 135° (da nord-est a sud-est)',
  S: 'tra 135° e 225° (da sud-est a sud-ovest)',
  O: 'tra 225° e 315° (da sud-ovest a nord-ovest)',
};

// Costo delle tappe (solo le tappe: i pasti non contano)
const COST_RULE = 'Per ogni tappa indica un costo stimato in euro a persona (ingressi, attività, biglietti; 0 se è gratis; i pasti non contano).';

const DAYS = { sat: 'sabato 5 dicembre', sun: 'domenica 6 dicembre' };

export function describeContext(ctx) {
  const z = ZONES[ctx.zone];
  const known = !!ctx.shiftKey;
  const part = known ? (ctx.shiftKey.endsWith('A') ? 'A' : 'B') : null;
  const day = known ? DAYS[ctx.shiftKey.slice(0, 3)] : null;
  const sh = known ? (ctx.shift || CONFIG.shifts[ctx.shiftKey]) : null;
  const hours = known ? `${fmtHM(tiranaMinutes(sh.start))}-${fmtHM(tiranaMinutes(sh.end))}` : null;
  const A = `${fmtHM(tiranaMinutes(CONFIG.shifts.satA.start))}-${fmtHM(tiranaMinutes(CONFIG.shifts.satA.end))}`;
  const B = `${fmtHM(tiranaMinutes(CONFIG.shifts.satB.start))}-${fmtHM(tiranaMinutes(CONFIG.shifts.satB.end))}`;
  const aEnd = fmtHM(tiranaMinutes(CONFIG.shifts.satA.end));
  const aStart = fmtHM(tiranaMinutes(CONFIG.shifts.satA.start));
  const bStart = fmtHM(tiranaMinutes(CONFIG.shifts.satB.start));
  const bEnd = fmtHM(tiranaMinutes(CONFIG.shifts.satB.end));
  const light = 'A inizio dicembre a Tirana il sole sorge verso le 7:00 e tramonta verso le 16:00: le soste all\'aperto o panoramiche vogliono la luce del giorno (di pomeriggio solo fino alle 16:00), i locali e le città illuminate rendono di più di sera.';
  const noMeals = `Il piano non contiene pasti: pranzo (${aEnd}-${bStart}) e cena (dalle ${bEnd}) si decidono insieme, con posti proposti dopo l'assegnazione dei turni.`;
  let when;
  let start;
  let constraints;
  if (!known) {
    when = 'Il turno non è ancora deciso: lo assegna l\'app dopo che tutti hanno preparato il loro piano, quindi non sai se sarà di mattina o di pomeriggio, né se sabato o domenica.';
    start = 'non si sa ancora (da casa, a Tirana, se il turno sarà al mattino, dal posto del pranzo, vicino a dove finisce la mattina, se sarà al pomeriggio)';
    constraints = `Un solo piano, senza pasti, che funzioni sia di mattina (A: ${A}, partendo da casa, a Tirana, in macchina alle ${aStart}) sia di pomeriggio (B: ${B}, partendo alle ${bStart} dal posto del pranzo). ${noMeals} Durata ideale 3-3,5 ore, viaggi compresi (guida dalla partenza alla prima tappa e tra le tappe, più le soste): al massimo 4 ore, perché entri nel turno. Se sarà di mattina deve finire entro le ${aEnd} vicino a un posto adatto a pranzare e a non più di ${CONFIG.handoffMaxMin} minuti di guida da casa; se sarà di pomeriggio deve finire entro le ${bEnd}. ${light} Per ogni sosta indica la durata in minuti e, se serve, l'etichetta: "luce" (serve la luce del giorno) o "sera" (meglio di sera).`;
  } else {
    when = `Gli è toccato il turno ${part} di ${day} (${hours}).`;
    if (part === 'A') start = `si parte da casa, a Tirana (${CONFIG.home.lat.toFixed(3)}, ${CONFIG.home.lng.toFixed(3)}), in macchina alle ${fmtHM(tiranaMinutes(sh.start))}`;
    else if (ctx.handoff) start = `si parte alle ${bStart} dal posto del pranzo, vicino a ${ctx.handoff.label} (circa ${ctx.handoff.km} km e ${ctx.handoff.min} minuti di guida da casa, coordinate approssimate ${ctx.handoff.cellLat / 20}, ${ctx.handoff.cellLng / 20}), dove finisce la mattina verso le ${ctx.handoff.end}`;
    else start = `si parte alle ${bStart} dal posto del pranzo (la mattina non ha ancora indicato dove finisce: per ora considera casa, a Tirana)`;
    constraints = part === 'A'
      ? `Il turno deve finire entro le ${aEnd} vicino a un posto adatto al pranzo e a non più di ${CONFIG.handoffMaxMin} minuti di guida da casa, così chi guida dopo di te può partire in qualunque direzione. ${noMeals} Durata ideale 3-3,5 ore, viaggi compresi (guida dalla partenza e tra le tappe, più le soste), al massimo 4 ore. ${light}`
      : `Il turno B parte alle ${bStart} e deve finire entro le ${bEnd}; poi cena si decidono insieme. ${noMeals} Durata ideale 3-3,5 ore, viaggi compresi (guida dalla partenza e tra le tappe, più le soste), al massimo 4 ore. ${light}`;
  }
  const meal = ctx.meal ? `A questa persona tocca proporre ${ctx.meal.kind === 'pranzo' ? 'il pranzo' : 'la cena'} del ${DAYS[ctx.meal.day]} (2 o 3 posti, nella scheda Pasti): se non l'ha ancora fatto, ricordaglielo e suggerisci di chiederti 3 proposte.${ctx.lastStop ? ` La sua ultima tappa è ${ctx.lastStop.name}.` : ''} Non rivelare né ipotizzare chi propone gli altri pasti.` : '';
  // Alternative al piano principale: solo titoli e numero di tappe. Per i turni conta solo il piano principale.
  const altsList = describeAlts(ctx.alts);
  const alts = `Oltre al piano principale la persona può tenere fino a 3 itinerari alternativi (per pioggia, chiusure, traffico o stanchezza). Il piano principale è l'unico che conta per "pronto", per l'assegnazione dei turni e per il passaggio di consegne; le alternative sono riserve, rivelate agli altri solo quando il turno viene sbloccato (2 voti, o "rivela tutto" con 4), come il piano. ${altsList ? `Alternative già salvate: ${altsList}.` : 'Per ora non ne ha salvate.'} Se ti chiede un piano B o una versione più corta, proponi tappe diverse o più brevi e ricordale che può salvarle come alternativa dalla proposta di piano.`;
  return { z, part, known, when, hours, start, constraints, meal, alts };
}

export function systemPrompt(ctx) {
  const d = describeContext(ctx);
  const ovest = ctx.zone === 'O'
    ? '\nAttenzione: la fetta Ovest è corta, la costa è a circa 35 km da Tirana. Valorizza la costa, Durrës, il golfo di Lalëz, Golem, Shkëmbi i Kavajës e Capo Rodoni (che sta sul confine con il Nord).'
    : '';
  const stops = ctx.stops?.length
    ? `\nTappe già inserite dalla persona: ${ctx.stops.map((s) => `${s.name} (${s.dur} min${s.tag ? `, ${s.tag}` : ''}${stopCost(s) ? `, ${stopCost(s)} euro a persona` : ''})`).join('; ')}.`
    : '';
  return `Sei l'assistente di "Dispersi in Albania", un gioco per 4 amici in viaggio a Tirana con un'auto. Rispondi in italiano, con tono giocoso ma chiaro, in poche frasi.
Chi ti scrive si chiama ${ctx.name || 'un viaggiatore'}. Gli è toccata la fetta ${d.z.name}. ${d.when}
FETTA ${d.z.name.toUpperCase()}: il settore è ${BOUNDS[ctx.zone]}, con raggio massimo ${CONFIG.radiusKm} km dal centro di Tirana. La fascia entro ${CONFIG.urbanKm} km dal centro è neutra e va bene per tutti.${ovest}
PARTENZA: ${d.start}.
VINCOLI: ${d.constraints}${stops}${d.meal ? `\nPASTO: ${d.meal}` : ''}
ALTERNATIVE: ${d.alts}
COSTI: ${COST_RULE}${typeof CONFIG.budgetMaxEur === 'number' ? ` Il tetto di spesa per le tappe è ${CONFIG.budgetMaxEur} euro a persona sulla somma dei 4 piani: un piano da solo dovrebbe stare intorno a ${Math.round(CONFIG.budgetMaxEur / 4)} euro.` : ''}
REGOLE: proponi solo luoghi reali che stanno dentro la fetta ${d.z.name} (o nella fascia urbana). Non inventare luoghi, locali o orari di apertura: se non sei sicuro, dillo. Indica sempre tempi di guida realistici per le strade albanesi (strade lente e montagne comprese). Non svelare né chiedere piani degli altri giocatori: ognuno tiene il suo segreto.`;
}

export function planPrompt(ctx) {
  const d = describeContext(ctx);
  const target = d.known ? `per il turno ${d.part} (${d.hours}) nella fetta ${d.z.name}` : `di 3-3,5 ore viaggi compresi nella fetta ${d.z.name}, valido sia di mattina sia di pomeriggio (il turno non è ancora deciso)`;
  const main = ctx.stops?.length ? ` Il piano principale attuale ha queste tappe: ${ctx.stops.map((x) => `${x.name} (${x.dur} min${stopCost(x) ? `, ${stopCost(x)} euro` : ''})`).join('; ')}.` : '';
  const variant = ctx.variant === 'rain'
    ? `\nÈ un piano B per il maltempo (pioggia, vento, freddo): preferisci soste al coperto o brevi (musei, castelli con sale visitabili, mercati coperti, caffè storici, terme), poche soste all'aperto, e lascia vuota l'etichetta "luce" salvo dove serve davvero.${main}`
    : ctx.variant === 'short'
      ? `\nÈ un'alternativa più corta del piano principale, per quando si è stanchi o c'è traffico: 2 o 3 tappe vicine tra loro e a Tirana, durata complessiva intorno alle 2-2,5 ore viaggi compresi.${main}`
      : '';
  return `Genera un piano ${target}.${variant}
Partenza: ${d.start}. ${d.constraints}
Da 2 a 4 tappe, in ordine di visita, con durata della sosta in minuti (da 15 a 180), nome del luogo reale e coordinate (lat, lng) precise, dentro la fetta ${d.z.name}. Niente pasti nel piano. Usa l'etichetta "luce" per le soste che richiedono la luce del giorno, "sera" per quelle migliori di sera, altrimenti lasciala vuota. ${COST_RULE} Niente orari: li calcola l'app.
Rispondi solo con JSON: {"summary": string, "stops": [{"name": string, "lat": number, "lng": number, "dur": number, "cost": number, "tag": "" | "luce" | "sera", "note": string}]}.`;
}

// kind: 'pranzo' | 'cena'. Posti per il pasto comune, vicini all'ultima tappa del piano.
export function mealPrompt(ctx, kind) {
  const day = ctx.meal ? DAYS[ctx.meal.day] : 'il giorno del suo turno';
  const what = kind === 'pranzo' ? `il pranzo (${fmtHM(tiranaMinutes(CONFIG.shifts.satA.end))}-${fmtHM(tiranaMinutes(CONFIG.shifts.satB.start))}) di ${day}` : `la cena (dalle ${fmtHM(tiranaMinutes(CONFIG.shifts.satB.end))}) di ${day}`;
  const from = ctx.lastStop
    ? `dall'ultima tappa del piano, ${ctx.lastStop.name} (${ctx.lastStop.lat}, ${ctx.lastStop.lng})`
    : `da casa, a Tirana (${CONFIG.home.lat.toFixed(3)}, ${CONFIG.home.lng.toFixed(3)}), perché non c'è ancora un piano salvato`;
  return `Proponi 3 posti reali per ${what}, tutti entro ${CONFIG.mealMaxMin} minuti di guida ${from}. I posti devono essere vari tra loro (cucina, atmosfera o prezzo diversi) e adatti a 4 amici. ${kind === 'cena' ? 'Considera anche il rientro a Tirana dopo cena. ' : `Dopo pranzo si riparte alle ${fmtHM(tiranaMinutes(CONFIG.shifts.satB.start))}, quindi niente posti che richiedono più di un'ora e mezza. `}Nome del luogo reale, coordinate (lat, lng) precise in Albania e una nota breve (massimo 120 caratteri) su cosa lo rende adatto. Le note non devono svelare le tappe del piano né nominarle: gli altri giocatori leggono le proposte.${ctx.mealNext ? `
Dopo ${kind === 'pranzo' ? 'pranzo il gruppo riparte da un\'area intorno a' : 'cena il gruppo torna a casa, intorno a'} (${Number(ctx.mealNext.lat).toFixed(2)}, ${Number(ctx.mealNext.lng).toFixed(2)}): preferisci posti sulla strada tra l'ultima tappa e quel punto, che non allunghino il viaggio. Non nominare quel punto, quell'area o la direzione nelle note.` : ''}
Rispondi solo con JSON: {"options": [{"name": string, "lat": number, "lng": number, "note": string}]}.`;
}
