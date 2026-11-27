// Prompt di sistema per l'assistente. Tutto il contesto di gioco passa da qui.
import { CONFIG } from './config.js';
import { ZONES } from './zone.js';
import { fmtHM, tiranaMinutes } from './logic.js';

const BOUNDS = {
  N: 'tra il rilevamento 315° e 45° da Tirana (da nord-ovest a nord-est)',
  E: 'tra 45° e 135° (da nord-est a sud-est)',
  S: 'tra 135° e 225° (da sud-est a sud-ovest)',
  O: 'tra 225° e 315° (da sud-ovest a nord-ovest)',
};

const DAYS = { sat: 'sabato 5 dicembre', sun: 'domenica 6 dicembre' };

export function describeContext(ctx) {
  const z = ZONES[ctx.zone];
  const known = !!ctx.shiftKey;
  const part = known ? (ctx.shiftKey.endsWith('A') ? 'A' : 'B') : null;
  const day = known ? DAYS[ctx.shiftKey.slice(0, 3)] : null;
  const sh = known ? (ctx.shift || CONFIG.shifts[ctx.shiftKey]) : null;
  const hours = known ? `${fmtHM(tiranaMinutes(sh.start))}-${fmtHM(tiranaMinutes(sh.end))}` : null;
  const light = 'A inizio dicembre a Tirana il sole sorge verso le 7:00 e tramonta verso le 16:00: le soste all\'aperto o panoramiche vogliono la luce del giorno, i locali e le città illuminate rendono di più di sera.';
  let when;
  let start;
  let constraints;
  if (!known) {
    when = 'Il turno non è ancora deciso: lo assegna l\'app dopo che tutti hanno preparato il loro piano, quindi non sai se sarà di mattina o di pomeriggio, né se sabato o domenica.';
    start = 'non si sa ancora (da Tirana se il turno sarà al mattino, da un\'area vicina a Tirana se sarà al pomeriggio)';
    constraints = `Il piano deve funzionare sia di mattina (09:00-15:00, partendo da Tirana) sia di pomeriggio (15:00-23:30). Durata ideale 5-6 ore tra soste e guida (oltre 6 ore entra solo di pomeriggio, oltre 8 ore e mezza in nessun turno). Prevedi una sosta pasto (pranzo o cena, lo deciderà il turno). ${light} Per ogni sosta indica la durata in minuti e, se serve, l'etichetta: "luce" (serve la luce del giorno), "sera" (meglio di sera), "pasto". L'ultima tappa deve restare entro ${CONFIG.handoffMaxMin} minuti di guida da Tirana se il piano sarà di mattina.`;
  } else {
    when = `Gli è toccato il turno ${part} di ${day} (${hours}).`;
    if (part === 'A') start = `si parte da Tirana (${CONFIG.center.lat}, ${CONFIG.center.lng}) alle ${fmtHM(tiranaMinutes(sh.start))}`;
    else if (ctx.handoff) start = `si parte dall'area di ${ctx.handoff.label}, a circa ${ctx.handoff.km} km e ${ctx.handoff.min} minuti di guida da Tirana (coordinate approssimate ${ctx.handoff.cellLat / 20}, ${ctx.handoff.cellLng / 20}), dalle ${ctx.handoff.end}`;
    else start = `si parte da Tirana alle ${fmtHM(tiranaMinutes(sh.start))} (il turno prima del tuo non ha ancora indicato dove lascerà l'auto)`;
    constraints = part === 'A'
      ? `Il turno deve finire entro le 15:00 con l'auto a non più di ${CONFIG.handoffMaxMin} minuti di guida da Tirana, così chi guida dopo di te può partire in qualunque direzione. Pranzo incluso. ${light}`
      : `Il turno B deve far rientrare tutti a Tirana entro le 23:30 (si dorme a Tirana). Prevedi la cena e il tempo di rientro. ${light}`;
  }
  return { z, part, known, when, hours, start, constraints };
}

export function systemPrompt(ctx) {
  const d = describeContext(ctx);
  const ovest = ctx.zone === 'O'
    ? '\nAttenzione: la fetta Ovest è corta, la costa è a circa 35 km da Tirana. Valorizza la costa, Durrës, il golfo di Lalëz, Golem, Shkëmbi i Kavajës e Capo Rodoni (che sta sul confine con il Nord).'
    : '';
  const stops = ctx.stops?.length
    ? `\nTappe già inserite dalla persona: ${ctx.stops.map((s) => `${s.name} (${s.dur} min${s.tag ? `, ${s.tag}` : ''})`).join('; ')}.`
    : '';
  return `Sei l'assistente di "Dispersi in Albania", un gioco per 4 amici in viaggio a Tirana con un'auto. Rispondi in italiano, con tono giocoso ma chiaro, in poche frasi.
Chi ti scrive si chiama ${ctx.name || 'un viaggiatore'}. Gli è toccata la fetta ${d.z.name}. ${d.when}
FETTA ${d.z.name.toUpperCase()}: il settore è ${BOUNDS[ctx.zone]}, con raggio massimo ${CONFIG.radiusKm} km dal centro di Tirana. La fascia entro ${CONFIG.urbanKm} km dal centro è neutra e va bene per tutti.${ovest}
PARTENZA: ${d.start}.
VINCOLI: ${d.constraints}${stops}
REGOLE: proponi solo luoghi reali che stanno dentro la fetta ${d.z.name} (o nella fascia urbana). Non inventare luoghi, locali o orari di apertura: se non sei sicuro, dillo. Indica sempre tempi di guida realistici per le strade albanesi (strade lente e montagne comprese). Non svelare né chiedere piani degli altri giocatori: ognuno tiene il suo segreto.`;
}

export function planPrompt(ctx) {
  const d = describeContext(ctx);
  const target = d.known ? `per il turno ${d.part} (${d.hours}) nella fetta ${d.z.name}` : `di mezza giornata nella fetta ${d.z.name}, valido sia di mattina sia di pomeriggio (il turno non è ancora deciso)`;
  return `Genera un piano ${target}.
Partenza: ${d.start}. ${d.constraints}
Da 3 a 5 tappe, in ordine di visita, con durata della sosta in minuti (da 15 a 180), nome del luogo reale e coordinate (lat, lng) precise, dentro la fetta ${d.z.name}. Una tappa deve avere l'etichetta "pasto". Usa "luce" per le soste che richiedono la luce del giorno, "sera" per quelle migliori di sera, altrimenti lascia l'etichetta vuota. Niente orari: li calcola l'app.
Rispondi solo con JSON: {"summary": string, "stops": [{"name": string, "lat": number, "lng": number, "dur": number, "tag": "" | "luce" | "sera" | "pasto", "note": string}]}.`;
}
