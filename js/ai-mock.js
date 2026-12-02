// AI simulata per la modalità demo: risposte costruite dai luoghi curati di places.js.
import { CONFIG } from './config.js';
import { placesOf } from './places.js';
import { haversine, ZONES } from './zone.js';


const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const driveMin = (a, b) => Math.round((haversine(a, b) * 1.4) / 55 * 60);
const fromTirana = (p) => driveMin(CONFIG.home, p); // si parte da casa, a Tirana

export async function chat(history, ctx) {
  await sleep(500 + Math.random() * 400);
  const q = history.at(-1).text.toLowerCase();
  const z = ZONES[ctx.zone];
  const all = placesOf(ctx.zone);
  const by = (tag) => all.filter((p) => p.tag === tag);
  const fmt = (list) => list.slice(0, 3).map((p) => `${p.name} (circa ${fromTirana(p)} min da Tirana): ${p.desc}`).join('\n');
  let body;
  if (/mangi|pranzo|cena|ristorant|cibo|trattoria/.test(q)) {
    body = `Per mangiare nella fetta ${z.name} punta sul locale, senza cercare l'indirizzo perfetto: tave kosi, fërgesë, byrek e, vicino al mare, pesce alla griglia. Il pranzo e la cena non vanno nel piano: li decidete insieme nella scheda Pasti, con i posti proposti da chi ha il turno prima. Verifica sempre gli orari.${ctx.meal ? ` A te tocca proporre ${ctx.meal.kind === 'pranzo' ? 'il pranzo' : 'la cena'} del ${ctx.meal.day === 'sat' ? 'sabato' : 'domenica'}: apri la scheda Pasti e inserisci 2 o 3 posti (o chiedimi 3 proposte lì).` : ''}`;
  } else if (/piov|pioggia|maltempo|piano b|alternativ|imprevist|traffico|stanc/.test(q)) {
    const ins = all.filter((p) => p.tag === 'storia');
    body = `Per un piano B nella fetta ${z.name} punta su soste brevi e al coperto${ins.length ? `:\n${fmt(ins)}` : ', vicino a Tirana, che è più facile da raggiungere'}. Quando hai un'idea, apri la scheda Tappe: lì puoi tenere fino a 3 alternative al piano principale, che resta quello che conta per i turni. Oppure usa i suggerimenti "Piano B se piove" e "Alternativa più corta" qui sotto, e salva la proposta come alternativa.`;
  } else if (/mare|spiagg|costa/.test(q)) {
    const m = by('mare');
    body = m.length ? `Per il mare nella fetta ${z.name}:\n${fmt(m)}` : `La fetta ${z.name} non ha costa. Per il mare servirebbe la fetta Ovest o Nord: qui meglio puntare su altro.`;
  } else if (/storia|castell|musei|arte|cultura/.test(q)) {
    const m = by('storia');
    body = m.length ? `Per la storia nella fetta ${z.name}:\n${fmt(m)}` : `Per la storia qui non ho luoghi curati: prova a chiedermi di natura o di città.`;
  } else if (/natura|monti|lago|trekking|panoram/.test(q)) {
    const m = by('natura');
    body = m.length ? `Per la natura nella fetta ${z.name}:\n${fmt(m)}` : `Per la natura qui ho poco: prova a chiedermi di storia o di città.`;
  } else if (/quanto|tempi|guida|ore|minuti|distan/.test(q)) {
    body = `Tempi indicativi in auto da Tirana (strade albanesi, stima prudente):\n${all.slice(0, 5).map((p) => `${p.name}: circa ${fromTirana(p)} min`).join('\n')}`;
  } else {
    body = `Nella fetta ${z.name} potresti guardare:\n${fmt(all)}\nDimmi se preferisci mare, storia, natura o cibo, oppure premi "Genera il mio piano".`;
  }
  return `${body}\n\n(Risposta simulata: in modalità demo l'AI vera non è collegata.)`;
}

export async function generatePlan(ctx) {
  await sleep(900);
  // Piano senza orari né pasti: 3 tappe vicine tra loro, partendo dal punto più vicino a Tirana
  let pos = CONFIG.home;
  const rain = ctx.variant === 'rain';
  const short = ctx.variant === 'short';
  // piano B per il maltempo: niente luoghi di natura o di mare, se ce ne sono altri; versione corta: 2 tappe
  let left = [...placesOf(ctx.zone)];
  if (rain && left.some((p) => p.tag !== 'natura' && p.tag !== 'mare')) left = left.filter((p) => p.tag !== 'natura' && p.tag !== 'mare');
  const stops = [];
  while (stops.length < (short ? 2 : 3) && left.length) {
    left.sort((a, b) => haversine(pos, a) - haversine(pos, b));
    const p = left.shift();
    const tag = !rain && (p.tag === 'natura' || p.tag === 'mare' || p.tag === 'storia') ? 'luce' : '';
    stops.push({ name: p.name, lat: p.lat, lng: p.lng, dur: short ? 45 : 60, cost: p.tag === 'storia' ? 5 : 0, tag, note: p.desc });
    pos = p;
  }
  const what = rain ? 'Piano B per la pioggia simulato' : short ? 'Alternativa più corta simulata' : 'Piano simulato';
  return { summary: `${what} (demo): tappe vicine tra loro, scelte dai luoghi curati della fetta, senza orari e senza pasti.`, stops };
}

// Posti per pranzo o cena: i luoghi curati della fetta più vicini all'ultima tappa (o a Tirana)
export async function generateMeals(ctx, kind) {
  await sleep(700);
  const from = ctx.lastStop || CONFIG.home;
  const near = [...placesOf(ctx.zone)].sort((a, b) => haversine(from, a) - haversine(from, b)).slice(0, 3);
  return {
    options: near.map((p) => ({
      name: `${p.name} (simulato)`.slice(0, 60), lat: p.lat, lng: p.lng,
      note: `${kind === 'pranzo' ? 'Pranzo' : 'Cena'} ${driveMin(from, p) < 5 ? 'proprio lì vicino' : `a circa ${driveMin(from, p)} minuti di guida`}. Proposta simulata.`,
    })),
  };
}
