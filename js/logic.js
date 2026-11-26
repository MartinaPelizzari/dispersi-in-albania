// Logica pura: estrazione, regole di lettura dei piani, passaggio di consegne, vincoli.
import { CONFIG } from './config.js';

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

// Permutazione casuale di fette e turni sui 4 posti: { s1: {zone, shift}, ... }
export function drawAssignments(rng = Math.random) {
  const zones = shuffle(ZONE_KEYS, rng);
  const shifts = shuffle(SHIFT_KEYS, rng);
  const a = {};
  SEATS.forEach((s, i) => { a[s] = { zone: zones[i], shift: shifts[i] }; });
  return a;
}

export const shiftDay = (shift) => (shift.startsWith('sat') ? 'sat' : 'sun');
export const shiftPart = (shift) => shift.slice(-1); // 'A' | 'B'

// Specchio delle regole Firestore su assign/{s}: lettura consentita?
// assign = { s1: {zone, shift}, ... } (nel backend vero ogni documento è letto a parte, qui basta la mappa).
// Il titolare legge sempre; gli altri membri solo quando il turno del posto è iniziato o i 4 voti sono arrivati.
export function canReadAssign({ viewer, owner, assign, votes, now, shifts }) {
  if (!viewer) return false;
  if (viewer === owner) return true;
  if (!assign || !assign[owner]) return false;
  if (Object.keys(votes || {}).length === 4) return true;
  return now >= new Date(shifts[assign[owner].shift].start);
}

// Specchio delle regole su plans/{s}: stessa condizione di assign/{s}
export const canReadPlan = canReadAssign;

// Specchio delle regole su handoffs/{day}: lo legge solo chi ha il turno B di quel giorno
export function canReadHandoff({ viewer, day, assign }) {
  return !!viewer && assign?.[viewer]?.shift === day + 'B';
}

// Le 4 assegnazioni formano una permutazione valida di fette e turni sui 4 posti? (specchio di validPerm nelle regole)
export function validAssignments(a) {
  if (!a || Object.keys(a).sort().join() !== SEATS.join()) return false;
  const zones = SEATS.map((s) => a[s]?.zone).sort().join();
  const shifts = SEATS.map((s) => a[s]?.shift).sort().join();
  return zones === [...ZONE_KEYS].sort().join() && shifts === [...SHIFT_KEYS].sort().join();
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
