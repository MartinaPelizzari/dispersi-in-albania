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
// input: { lat, lng, km, min, endMin }. Cella 0,05 gradi come interi, km a 5, minuti a 10, fine a 10 minuti tra 10:00 e 15:50.
export function roundHandoff({ lat, lng, km, min, endMin }) {
  const end = Math.min(15 * 60 + 50, Math.max(10 * 60, Math.round(endMin / 10) * 10));
  return {
    end: fmtHM(end),
    cellLat: Math.round(lat * 20),
    cellLng: Math.round(lng * 20),
    km: Math.round(km / 5) * 5,
    min: Math.round(min / 10) * 10,
    late: endMin > 15 * 60, // la fine reale sfora le 15:00 (il valore "end" resta limitato per le regole)
  };
}

export const cellCenter = (h) => ({ lat: h.cellLat / 20, lng: h.cellLng / 20 });

// Vincoli di consegna. kind 'A': endMin = fine del turno, driveMin = guida dall'ultima tappa a Tirana
// (entro handoffMaxMin minuti da Tirana il turno B può partire in qualunque direzione, senza sapere la sua fetta).
// kind 'B': endMin = fine ultima tappa, driveMin = rientro a Tirana.
export function checkConstraints({ kind, endMin, driveMin, cfg = CONFIG }) {
  const warnings = [];
  if (kind === 'A') {
    if (endMin > 15 * 60) warnings.push(`Il turno finisce alle ${fmtHM(endMin)}: l'auto deve essere consegnata entro le 15:00.`);
    if (driveMin > cfg.handoffMaxMin) warnings.push(`Da lì a Tirana servono ${Math.round(driveMin)} minuti di guida: alle 15:00 l'auto deve essere entro ${cfg.handoffMaxMin} minuti da Tirana.`);
  } else {
    const back = endMin + driveMin;
    if (back > 23 * 60 + 30) warnings.push(`Con il rientro a Tirana (${Math.round(driveMin)} min) arrivate alle ${fmtHM(Math.round(back))}: oltre le 23:30.`);
  }
  return { ok: warnings.length === 0, warnings };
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
export const EVENING_FROM = 17 * 60;      // "meglio di sera"
export const LIMIT_A = 6 * 60;            // turno A: 09:00-15:00
export const LIMIT_B = 8 * 60 + 30;       // turno B: 15:00-23:30
export const TAGS = ['luce', 'sera', 'pasto'];
export const TAG_LABELS = { luce: 'Serve luce', sera: 'Meglio di sera', pasto: 'Pasto' };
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
    hasMeal: stops.some((s) => s.tag === 'pasto'),
  };
}

// Avvisi sulla durata (prima di sapere il turno)
export function durationWarnings(durMin) {
  if (durMin > LIMIT_B) return [`Durata stimata ${fmtDur(durMin)}: oltre 8 ore e mezza non entra in nessun turno.`];
  if (durMin > LIMIT_A) return [`Durata stimata ${fmtDur(durMin)}: oltre 6 ore entra solo in un turno pomeridiano.`];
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
export function scheduleCost(map, center = CONFIG.center, est = estDrive) {
  let total = 0;
  for (const day of ['sat', 'sun']) {
    const A = map[day + 'A'];
    const B = map[day + 'B'];
    const appA = est(center, cellPoint(A.startCell));
    const startA = 9 * 60 + appA;
    const endA = startA + A.durMin;
    const ab = est(cellPoint(A.endCell), cellPoint(B.startCell));
    const startB = Math.max(15 * 60, endA + ab);
    const back = est(cellPoint(B.endCell), center);
    total += appA + ab + back;
    total += OVER * (Math.max(0, A.durMin - LIMIT_A) + Math.max(0, B.durMin - LIMIT_B) + Math.max(0, startB + B.durMin + back - (23 * 60 + 30)));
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
