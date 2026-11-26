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
  const part = ctx.shiftKey.endsWith('A') ? 'A' : 'B';
  const day = DAYS[ctx.shiftKey.slice(0, 3)];
  const sh = ctx.shift || CONFIG.shifts[ctx.shiftKey];
  const hours = `${fmtHM(tiranaMinutes(sh.start))}-${fmtHM(tiranaMinutes(sh.end))}`;
  let start;
  if (part === 'A') start = `si parte da Tirana (${CONFIG.center.lat}, ${CONFIG.center.lng}) alle ${fmtHM(tiranaMinutes(sh.start))}`;
  else if (ctx.handoff) start = `si parte dall'area di ${ctx.handoff.label}, a circa ${ctx.handoff.km} km e ${ctx.handoff.min} minuti di guida da Tirana (coordinate approssimate ${ctx.handoff.cellLat / 20}, ${ctx.handoff.cellLng / 20}), dalle ${ctx.handoff.end}`;
  else start = `si parte da Tirana alle ${fmtHM(tiranaMinutes(sh.start))} (il turno A non ha ancora indicato dove lascerà l'auto)`;
  const constraints = part === 'A'
    ? `Il turno deve finire entro le 15:00 con l'auto in un punto da cui il turno B possa partire: al massimo ${CONFIG.handoffMaxMin} minuti di guida dalla "porta" della fetta del turno B${ctx.otherZone ? ` (nello stesso giorno il turno B è nella fetta ${ZONES[ctx.otherZone].name}; la porta è il punto ${ctx.gate.lat.toFixed(4)}, ${ctx.gate.lng.toFixed(4)}, a ${CONFIG.gateKm} km da Tirana)` : ''}. Pranzo incluso. Tieni l'ultima tappa vicina a quella porta.`
    : `Il turno B deve far rientrare tutti a Tirana entro le 23:30 (si dorme a Tirana). Prevedi la cena e il tempo di rientro.`;
  return { z, part, day, hours, start, constraints };
}

export function systemPrompt(ctx) {
  const d = describeContext(ctx);
  const ovest = ctx.zone === 'O'
    ? '\nAttenzione: la fetta Ovest è corta, la costa è a circa 35 km da Tirana. Valorizza la costa, Durrës, il golfo di Lalëz, Golem, Shkëmbi i Kavajës e Capo Rodoni (che sta sul confine con il Nord).'
    : '';
  const stops = ctx.stops?.length
    ? `\nTappe già inserite dalla persona: ${ctx.stops.map((s) => `${s.time} ${s.name}`).join('; ')}.`
    : '';
  return `Sei l'assistente di "Dispersi in Albania", un gioco per 4 amici in viaggio a Tirana con un'auto. Rispondi in italiano, con tono giocoso ma chiaro, in poche frasi.
Chi ti scrive si chiama ${ctx.name || 'un viaggiatore'}. Gli è toccata la fetta ${d.z.name} e il turno ${d.part} di ${d.day} (${d.hours}).
FETTA ${d.z.name.toUpperCase()}: il settore è ${BOUNDS[ctx.zone]}, con raggio massimo ${CONFIG.radiusKm} km dal centro di Tirana. La fascia entro ${CONFIG.urbanKm} km dal centro è neutra e va bene per tutti.${ovest}
PARTENZA: ${d.start}.
VINCOLI: ${d.constraints}${stops}
REGOLE: proponi solo luoghi reali che stanno dentro la fetta ${d.z.name} (o nella fascia urbana). Non inventare luoghi, locali o orari di apertura: se non sei sicuro, dillo. Indica sempre tempi di guida realistici per le strade albanesi (strade lente e montagne comprese). Non svelare né chiedere piani degli altri giocatori: ognuno tiene il suo segreto.`;
}

export function planPrompt(ctx) {
  const d = describeContext(ctx);
  return `Genera un piano completo per il turno ${d.part} di ${d.day} (${d.hours}) nella fetta ${d.z.name}.
Partenza: ${d.start}. ${d.constraints}
Da 3 a 5 tappe, con orario di arrivo (HH:MM), tempi di guida tra una tappa e l'altra, e ${d.part === 'A' ? 'il pranzo' : 'la cena'} come tappa o nota. Ogni tappa deve avere nome del luogo reale e coordinate (lat, lng) precise, dentro la fetta ${d.z.name}.
Rispondi solo con JSON: {"summary": string, "stops": [{"name": string, "lat": number, "lng": number, "time": "HH:MM", "note": string}]}.`;
}
