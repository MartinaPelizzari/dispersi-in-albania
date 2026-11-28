// Logica pura: estrazione, regole di lettura dei piani, passaggio di consegne, vincoli.
import { CONFIG } from './config.js';
import { haversine } from './zone.js';

export const SEATS = ['s1', 's2', 's3', 's4'];
export const ZONE_KEYS = ['N', 'E', 'S', 'O'];
export const SHIFT_KEYS = ['satA', 'satB', 'sunA', 'sunB'];

export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Estrazione: solo la fetta di ciascun posto, { s1: {zone}, ... }. I turni li decide scheduleShifts.
export function drawAssignments(rng = Math.random) {
  const zones = shuffle(ZONE_KEYS, rng);
  const a = {};
  SEATS.forEach((s, i) => { a[s] = { zone: zones[i] }; });
  return a;
}

export const shiftDay = (shift) => (shift.startsWith('sat') ? 'sat' : 'sun');
export const shiftPart = (shift) => shift.slice(-1); // 'A' | 'B'
// Il pasto che deve proporre chi ha quel turno: pranzo per la mattina, cena per il pomeriggio
export function mealOfShift(shift) {
  const day = shiftDay(shift);
  const kind = shiftPart(shift) === 'A' ? 'pranzo' : 'cena';
  return { id: `${day}-${kind}`, kind, day, label: `${kind === 'pranzo' ? 'il pranzo' : 'la cena'} di ${day === 'sat' ? 'sabato' : 'domenica'}` };
}

// Specchio delle regole Firestore su slot/{s}, assign/{s} e plans/{s}: stessa condizione.
// slots = { s1: {shift}, ... } (nel backend vero ogni documento è letto a parte, qui basta la mappa).
// Il titolare legge sempre; gli altri membri solo quando il turno assegnato al posto è iniziato o i 4 voti sono arrivati.
export function canReadSlot({ viewer, owner, slots, votes, now, shifts }) {
  if (!viewer) return false;
  if (viewer === owner) return true;
  if (!slots || !slots[owner]) return false;
  if (Object.keys(votes || {}).length === 4) return true;
  return now >= new Date(shifts[slots[owner].shift].start);
}
export const canReadAssign = canReadSlot;
export const canReadPlan = canReadSlot;
export const canReadAlts = canReadSlot; // alts/{s}: stesse regole del piano

// Specchio delle regole su handoffs/{day}: lo legge solo chi ha il turno B di quel giorno
export function canReadHandoff({ viewer, day, slots }) {
  return !!viewer && slots?.[viewer]?.shift === day + 'B';
}

// I riassunti li legge qualunque membro (servono per il calcolo dei turni)
export const canReadSummary = ({ viewer }) => !!viewer;

// Le 4 fette formano una permutazione valida sui 4 posti? (specchio di validPerm nelle regole)
export function validAssignments(a) {
  if (!a || Object.keys(a).sort().join() !== SEATS.join()) return false;
  return SEATS.map((s) => a[s]?.zone).sort().join() === [...ZONE_KEYS].sort().join();
}

// I 4 turni formano una permutazione valida sui 4 posti?
export function validSlots(a) {
  if (!a || Object.keys(a).sort().join() !== SEATS.join()) return false;
  return SEATS.map((s) => a[s]?.shift).sort().join() === [...SHIFT_KEYS].sort().join();
}

// Orari dei turni ricavati da CONFIG.shifts (minuti dall'inizio della giornata, ora di Tirana)
export const A_START = tiranaMinutes(CONFIG.shifts.satA.start);
export const A_END = tiranaMinutes(CONFIG.shifts.satA.end);
export const B_START = tiranaMinutes(CONFIG.shifts.satB.start);
export const B_END = tiranaMinutes(CONFIG.shifts.satB.end);
const HANDOFF_END_MAX = A_END + 20; // fine A + 20 minuti (13:20): la regola Firestore accetta fino a quest'ora

export const parseHM = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
export const fmtHM = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// Minuti dall'inizio della giornata in ora di Tirana (stesso fuso di Roma), da Date o ISO
export function tiranaMinutes(d) {
  const parts = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(d));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return get('hour') * 60 + get('minute');
}

// Arrotondamento del passaggio di consegne (compatibile con validHandoff delle regole)
// input: { lat, lng, km, min, endMin }. Cella 0,05 gradi come interi, km a 5, minuti a 10, fine a 10 minuti tra 10:00 e 13:20.
export function roundHandoff({ lat, lng, km, min, endMin }) {
  const end = Math.min(HANDOFF_END_MAX, Math.max(10 * 60, Math.round(endMin / 10) * 10));
  return {
    end: fmtHM(end),
    cellLat: Math.round(lat * 20),
    cellLng: Math.round(lng * 20),
    km: Math.round(km / 5) * 5,
    min: Math.round(min / 10) * 10,
    late: endMin > A_END, // la fine reale sfora le 13:00 (il valore "end" resta limitato per le regole)
  };
}

export const cellCenter = (h) => ({ lat: h.cellLat / 20, lng: h.cellLng / 20 });

// Vincoli di consegna. kind 'A': endMin = fine del turno, driveMin = guida dall'ultima tappa a Tirana
// (entro handoffMaxMin minuti da Tirana il turno B può partire in qualunque direzione, senza sapere la sua fetta).
// kind 'B': endMin = fine ultima tappa, driveMin = rientro a Tirana; oltre le 19:00 è un avviso, il rientro solo un'informazione.
export function checkConstraints({ kind, endMin, driveMin, cfg = CONFIG }) {
  const warnings = [];
  const info = [];
  if (kind === 'A') {
    if (endMin > A_END) warnings.push(`Il turno finisce alle ${fmtHM(endMin)}: deve finire entro le ${fmtHM(A_END)}.`);
    if (driveMin > cfg.handoffMaxMin) warnings.push(`Da lì a Tirana servono ${Math.round(driveMin)} minuti di guida: alle ${fmtHM(A_END)} l'auto deve essere entro ${cfg.handoffMaxMin} minuti da Tirana.`);
  } else {
    if (endMin > B_END) warnings.push(`Il turno finisce alle ${fmtHM(endMin)}: deve finire entro le ${fmtHM(B_END)}.`);
    info.push(`Rientro a Tirana: circa ${Math.round(driveMin)} minuti di guida, arrivo verso le ${fmtHM(Math.round(endMin + driveMin))}.`);
  }
  return { ok: warnings.length === 0, warnings, info };
}

// Avvisi sugli orari delle tappe rispetto alla finestra del turno (shift: {start,end})
export function windowWarnings(stops, shift) {
  const s = tiranaMinutes(shift.start);
  const e = tiranaMinutes(shift.end);
  const out = [];
  for (const st of stops) {
    if (!st.time) { out.push(`"${st.name}" non ha un orario.`); continue; }
    const t = parseHM(st.time);
    if (t < s || t > e) out.push(`"${st.name}" è alle ${st.time}, fuori dal turno (${fmtHM(s)}-${fmtHM(e)}).`);
  }
  return out;
}

// sha256(codice:posto:PIN) in esadecimale
export async function pinHash(code, seat, pin) {
  const text = `${code}:${seat}:${pin}`;
  if (globalThis.crypto?.subtle) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Solo demo su contesti non sicuri: hash debole, non usato con Firebase
  let h = 5381;
  for (const c of text) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return 'weak' + h.toString(16);
}

// ---------- Piani senza orari fissi ----------
export const SUNRISE = 7 * 60;
export const SUNSET = 16 * 60;            // Tirana, inizio dicembre
export const EVENING_FROM = 16 * 60 + 30; // "meglio di sera" (a dicembre è già buio)
export const LIMIT_A = A_END - A_START;   // turno A: 09:00-13:00 (4 ore), guida dalla partenza compresa
export const LIMIT_B = B_END - B_START;   // turno B: 15:00-19:00 (4 ore), guida dalla partenza compresa
export const IDEAL_MIN = 180;             // durata ideale del piano, viaggi compresi: 3-3,5 ore
export const IDEAL_MAX = 210;
export const TAGS = ['luce', 'sera'];     // un vecchio tag 'pasto' si legge come nessun tag
export const TAG_LABELS = { luce: 'Serve luce', sera: 'Meglio di sera' };
export const DURATIONS = [15, 30, 45, 60, 90, 120, 150, 180];

export const cellOf = (p) => ({ lat: Math.round(p.lat * 20), lng: Math.round(p.lng * 20) });
export const cellPoint = (c) => ({ lat: c.lat / 20, lng: c.lng / 20 });
// Guida stimata (linea d'aria x 1,4 a 55 km/h), la stessa del fallback di geo.drive
export const estDrive = (a, b) => Math.round((haversine(a, b) * 1.4 / 55) * 60);

// legs[i] = minuti di guida tra la tappa i-1 e la i (legs[0] = dal punto di partenza alla prima tappa).
// -> { items: [{ arrive, depart }], end } in minuti dall'inizio della giornata
export function planTimeline(stops, start, legs) {
  let t = start;
  const items = stops.map((s, i) => {
    const arrive = t + (legs[i] || 0);
    t = arrive + (s.dur || 0);
    return { arrive, depart: t };
  });
  return { items, end: t };
}

// Riassunto da condividere: solo aree approssimate e durate. legs = guida tra tappe consecutive (n-1 valori).
export function planSummary(stops, legs) {
  const sum = (f) => stops.reduce((a, s) => a + (f(s) ? s.dur : 0), 0);
  const dur = sum(() => true) + legs.reduce((a, b) => a + b, 0);
  return {
    startCell: cellOf(stops[0]), endCell: cellOf(stops.at(-1)),
    durMin: Math.round(dur / 10) * 10,
    lightMin: sum((s) => s.tag === 'luce'),
    eveningMin: sum((s) => s.tag === 'sera'),
  };
}

// Avvisi sulla durata (prima di sapere il turno), viaggi compresi. driveMin = guida dalla partenza (Tirana) alla prima tappa.
export function durationWarnings(durMin, driveMin = 0) {
  const tot = durMin + driveMin;
  const det = `${fmtDur(durMin)}${driveMin ? `, più ${Math.round(driveMin)} minuti di guida da Tirana` : ''}`;
  if (tot > Math.max(LIMIT_A, LIMIT_B)) {
    return [`Durata stimata ${det}: non entra in nessun turno (mattina e pomeriggio durano 4 ore, guida compresa). Ideale: 3-3,5 ore.`];
  }
  if (tot > IDEAL_MAX) return [`Durata stimata ${det}: entra nel turno ma con poco margine. Ideale: 3-3,5 ore, viaggi compresi.`];
  return [];
}
export const fmtDur = (min) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;

const PERMS = (() => {
  const out = [];
  const rec = (rest, acc) => { if (!rest.length) { out.push(acc); return; } rest.forEach((x, i) => rec([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x])); };
  rec(SEATS, []);
  return out; // ordine lessicografico
})();

const OVER = 100; // costo per ogni minuto oltre il limite del turno
function planPenalty(sm, start) {
  if (!sm.durMin) return 0;
  const end = start + sm.durMin;
  const lateLight = sm.lightMin * (Math.max(0, end - Math.max(start, SUNSET)) / sm.durMin);
  const earlyEve = sm.eveningMin * (Math.max(0, Math.min(end, EVENING_FROM) - start) / sm.durMin);
  return 3 * lateLight + 2 * earlyEve;
}

// Costo di un'assegnazione: map = { satA: riassunto, satB, sunA, sunB }
// A parte alle 09:00 da Tirana, B alle 15:00 dal posto del pranzo (area dove finisce A): la guida fino alla prima tappa conta nel turno.
export function scheduleCost(map, center = CONFIG.center, est = estDrive) {
  let total = 0;
  for (const day of ['sat', 'sun']) {
    const A = map[day + 'A'];
    const B = map[day + 'B'];
    const appA = est(center, cellPoint(A.startCell));
    const startA = A_START + appA;
    const endA = startA + A.durMin;
    const ab = est(cellPoint(A.endCell), cellPoint(B.startCell));
    const startB = B_START + ab;
    const endB = startB + B.durMin;
    const back = est(cellPoint(B.endCell), center); // rientro: conta nel costo, senza limite
    total += appA + ab + back;
    total += OVER * (Math.max(0, endA - A_END) + Math.max(0, endB - B_END));
    total += planPenalty(A, startA) + planPenalty(B, startB);
  }
  return total;
}

// Prova le 24 permutazioni dei turni usando solo i riassunti; a parità vince la prima in ordine lessicografico.
// -> { slots: { s1: {shift}, ... }, cost }
export function scheduleShifts(summaries, center = CONFIG.center, est = estDrive) {
  let best = null;
  for (const perm of PERMS) {
    const map = {};
    SHIFT_KEYS.forEach((k, i) => { map[k] = summaries[perm[i]]; });
    const cost = scheduleCost(map, center, est);
    if (!best || cost < best.cost - 1e-9) best = { cost, perm };
  }
  const slots = {};
  SHIFT_KEYS.forEach((k, i) => { slots[best.perm[i]] = { shift: k }; });
  return { slots, cost: best.cost };
}

export function genCode(rng = Math.random) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += abc[Math.floor(rng() * abc.length)];
  return s;
}

export function fail(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

// ---------- Pranzo e cena ----------
// Specchio delle regole su meals/{id}. Pranzo: lo propone chi ha la mattina del giorno; cena: chi ha il pomeriggio.
// Le proposte si leggono dall'inizio del turno A del giorno (o con i 4 voti "rivela tutto").
export const MEAL_IDS = ['sat-pranzo', 'sat-cena', 'sun-pranzo', 'sun-cena'];
const MEAL_AUTHOR = { 'sat-pranzo': 'satA', 'sat-cena': 'satB', 'sun-pranzo': 'sunA', 'sun-cena': 'sunB' };
export const mealAuthorShift = (id) => MEAL_AUTHOR[id];
export const mealOpenShift = (id) => (id.startsWith('sat') ? 'satA' : 'sunA');

const mealVisible = ({ id, votes, now, shifts }) =>
  Object.keys(votes || {}).length === 4 || now >= new Date(shifts[mealOpenShift(id)].start);

// slots = { s1: {shift}, ... } come per canReadSlot
export function canReadMeal({ viewer, id, slots, votes, now, shifts }) {
  if (!viewer || !MEAL_AUTHOR[id] || !slots?.[viewer]) return false;
  return slots[viewer].shift === MEAL_AUTHOR[id] || mealVisible({ id, votes, now, shifts });
}
export function canWriteMeal({ viewer, id, slots, now, shifts }) {
  if (!viewer || !MEAL_AUTHOR[id] || !slots?.[viewer]) return false;
  return slots[viewer].shift === MEAL_AUTHOR[id] && now < new Date(shifts[MEAL_AUTHOR[id]].end);
}
// seat = la chiave del voto che si scrive (deve essere la propria), idx = indice della proposta, n = quante sono
export function canVoteMeal({ viewer, seat, id, idx, n, slots, votes, now, shifts }) {
  if (!viewer || seat !== viewer || !MEAL_AUTHOR[id] || !slots?.[viewer]) return false;
  return Number.isInteger(idx) && idx >= 0 && idx < n && mealVisible({ id, votes, now, shifts });
}

const inAlbania = (lat, lng) => typeof lat === 'number' && typeof lng === 'number'
  && lat >= 39 && lat <= 43.5 && lng >= 18.5 && lng <= 21.5;
export function validMealOptions(opts) {
  if (!Array.isArray(opts) || opts.length < 2 || opts.length > 3) return false;
  return opts.every((o) => o && typeof o === 'object'
    && Object.keys(o).every((k) => ['name', 'lat', 'lng', 'note'].includes(k))
    && typeof o.name === 'string' && o.name.length >= 1 && o.name.length <= 60
    && inAlbania(o.lat, o.lng)
    && (o.note === undefined || (typeof o.note === 'string' && o.note.length <= 160)));
}

// votes = { s1: indice, ... } -> { counts, total, winner }; a parità vince la proposta elencata per prima, senza voti winner è null
export function tallyMeal(votes, n) {
  const counts = Array.from({ length: n }, () => 0);
  for (const v of Object.values(votes || {})) if (Number.isInteger(v) && v >= 0 && v < n) counts[v]++;
  const total = counts.reduce((a, b) => a + b, 0);
  const winner = total ? counts.indexOf(Math.max(...counts)) : null;
  return { counts, total, winner };
}

// Avviso se il posto proposto è oltre mealMaxMin di guida stimata dall'ultima tappa (lastStop e option: { lat, lng })
export function mealDistanceWarning(lastStop, option, cfg = CONFIG) {
  if (!lastStop || !option) return null;
  const min = estDrive(lastStop, option);
  return min > cfg.mealMaxMin ? `"${option.name || 'Il posto'}" è a circa ${min} minuti di guida dall'ultima tappa: meglio entro ${cfg.mealMaxMin}.` : null;
}

// ---------- Chat con l'AI (privata) ----------
// Solo il titolare del posto la legge e la scrive (specchio di trips/{t}/chats/{s} nelle regole).
export const CHAT_MAX = 60;
export const CHAT_TEXT_MAX = 4000;
export const canAccessChat = ({ viewer, owner }) => !!viewer && viewer === owner;
export const validChat = (m) => Array.isArray(m) && m.length <= CHAT_MAX
  && m.every((x) => x && (x.role === 'user' || x.role === 'model') && typeof x.text === 'string' && x.text.length <= CHAT_TEXT_MAX);

// ---------- Alternative al piano principale (alts/{s}, specchio di firestore.rules) ----------
export const ALTS_MAX = 3;
export const ALT_TITLE_MAX = 40;
export const ALT_STOPS_MAX = 12;
export const OLD_MAIN_TITLE = 'Piano di prima';
export const defaultAltTitle = (n) => `Alternativa ${n}`;

// Scrive solo il titolare, dopo l'estrazione e prima della fine del proprio turno (se il turno è noto): come plans/{s}
export function canWriteAlts({ viewer, owner, drawn, slots, now, shifts }) {
  if (!viewer || viewer !== owner || !drawn) return false;
  const sh = slots?.[owner]?.shift;
  return !sh || now < new Date(shifts[sh].end);
}

// Controllo del client sulle voci (le regole verificano solo che sia una lista di al massimo 3)
export function validAlts(items) {
  return Array.isArray(items) && items.length <= ALTS_MAX && items.every((a) => a && typeof a === 'object'
    && typeof a.title === 'string' && a.title.trim().length >= 1 && a.title.length <= ALT_TITLE_MAX
    && Array.isArray(a.stops) && a.stops.length <= ALT_STOPS_MAX
    && a.stops.every((x) => x && typeof x === 'object' && typeof x.name === 'string' && x.name.length >= 1));
}

// Rende principale l'alternativa `idx`: il vecchio principale prende il suo posto (o sparisce se era vuoto).
// -> { main: stops, items } oppure null se l'alternativa non esiste o è vuota.
export function swapWithMain(mainStops, items, idx) {
  const alt = items?.[idx];
  if (!alt || !alt.stops.length) return null;
  const rest = items.map((a, i) => (i === idx ? (mainStops.length ? { title: OLD_MAIN_TITLE, stops: mainStops } : null) : a)).filter(Boolean);
  return { main: alt.stops, items: rest };
}

// Una riga per il contesto AI: titoli e numero di tappe, niente di più
export const describeAlts = (items) => (items || []).map((a) => `"${a.title}" (${a.stops.length} ${a.stops.length === 1 ? 'tappa' : 'tappe'})`).join('; ');
