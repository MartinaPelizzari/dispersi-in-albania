// AI simulata per la modalità demo: risposte costruite dai luoghi curati di places.js.
import { CONFIG } from './config.js';
import { placesOf } from './places.js';
import { haversine, ZONES } from './zone.js';
import { parseHM, fmtHM, tiranaMinutes, cellCenter } from './logic.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const driveMin = (a, b) => Math.round((haversine(a, b) * 1.4) / 55 * 60);
const fromTirana = (p) => driveMin(CONFIG.center, p);

export async function chat(history, ctx) {
  await sleep(500 + Math.random() * 400);
  const q = history.at(-1).text.toLowerCase();
  const z = ZONES[ctx.zone];
  const all = placesOf(ctx.zone);
  const by = (tag) => all.filter((p) => p.tag === tag);
  const fmt = (list) => list.slice(0, 3).map((p) => `${p.name} (circa ${fromTirana(p)} min da Tirana): ${p.desc}`).join('\n');
  let body;
  if (/mangi|pranzo|cena|ristorant|cibo|trattoria/.test(q)) {
    body = `Per mangiare nella fetta ${z.name} punta sul locale, senza cercare l'indirizzo perfetto: tave kosi, fërgesë, byrek e, vicino al mare, pesce alla griglia. Ti consiglio di decidere il posto per il pranzo o la cena in base a dove sei alle 13:00 o alle 20:00, e di verificare gli orari prima.`;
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
  const part = ctx.shiftKey.endsWith('A') ? 'A' : 'B';
  const sh = ctx.shift || CONFIG.shifts[ctx.shiftKey];
  const shiftStart = tiranaMinutes(sh.start);
  let pos = CONFIG.center;
  let t = shiftStart;
  if (part === 'B' && ctx.handoff) {
    pos = cellCenter(ctx.handoff);
    t = Math.max(parseHM(ctx.handoff.end), shiftStart);
  }
  const dwell = 75;
  const limit = part === 'A' ? 15 * 60 : 23 * 60 + 30;
  const left = [...placesOf(ctx.zone)];
  const stops = [];
  while (stops.length < 4 && left.length) {
    left.sort((a, b) => haversine(pos, a) - haversine(pos, b));
    const p = left.shift();
    const arrive = Math.ceil((t + driveMin(pos, p)) / 5) * 5;
    const back = part === 'B' ? fromTirana(p) : 0;
    if (arrive + dwell + back > limit) continue;
    const meal = arrive >= 12 * 60 + 30 && arrive <= 14 * 60 ? 'Pranzo veloce nei dintorni. ' : arrive >= 19 * 60 && arrive <= 21 * 60 + 30 ? 'Cena nei dintorni. ' : '';
    stops.push({ name: p.name, lat: p.lat, lng: p.lng, time: fmtHM(arrive), note: `${meal}${p.desc}` });
    t = arrive + dwell;
    pos = p;
  }
  return { summary: 'Piano simulato (demo): tappe vicine tra loro, scelte dai luoghi curati della fetta.', stops };
}
