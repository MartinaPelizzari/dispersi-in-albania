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

// ---------- Sblocco dei turni a voto ----------
// Nel documento del viaggio `unlock` (facoltativo, i documenti vecchi non lo hanno) = { satA: [posti], satB, sunA, sunB }.
// Un turno è sbloccato quando almeno UNLOCK_NEEDED persone diverse hanno dato il via; raggiunti i 2 voti non si ritirano più.
export const UNLOCK_NEEDED = 2;
export const unlockList = (unlock, shift) => { const l = unlock?.[shift]; return Array.isArray(l) ? [...new Set(l.filter((x) => SEATS.includes(x)))] : []; };
export const shiftUnlocked = (unlock, shift) => unlockList(unlock, shift).length >= UNLOCK_NEEDED;
export const allRevealed = (votes) => Object.keys(votes || {}).length === 4; // "rivela tutto"
export const isRevealed = ({ unlock, votes, shift }) => allRevealed(votes) || shiftUnlocked(unlock, shift);
// Il primo turno non ancora sbloccato in ordine di tempo (il "passo successivo" suggerito), oppure null
export const nextUnlockStep = (unlock) => SHIFT_KEYS.find((k) => !shiftUnlocked(unlock, k)) || null;
// Specchio delle regole su trips/{t} (campo unlock): ognuno aggiunge o toglie solo il proprio posto, dopo l'assegnazione dei turni;
// il voto non si ritira quando il turno ha già 2 voti.
export function canVoteUnlock({ viewer, shift, unlock, on, scheduled = true }) {
  if (!viewer || !scheduled || !SHIFT_KEYS.includes(shift)) return false;
  if (on) return true;
  return unlockList(unlock, shift).includes(viewer) && unlockList(unlock, shift).length < UNLOCK_NEEDED;
}
export const withUnlock = (unlock, shift, seat, on) => ({ ...(unlock || {}), [shift]: withVote(unlockList(unlock, shift), seat, on) });

// Turno "adesso" per la schermata Missione: tra i turni sbloccati (2 voti o "rivela tutto") quello in corso, altrimenti il prossimo.
// shifts = { satA: { start, end }, ... } (stringhe ISO); -> { key, live } oppure null se non c'è nessun turno sbloccato futuro o in corso
export function nowShift({ unlock, votes, shifts, at }) {
  const open = SHIFT_KEYS.filter((k) => isRevealed({ unlock, votes, shift: k }) && shifts?.[k]);
  const t = new Date(at).getTime();
  const live = open.find((k) => new Date(shifts[k].start).getTime() <= t && t < new Date(shifts[k].end).getTime());
  if (live) return { key: live, live: true };
  const next = open.find((k) => t < new Date(shifts[k].start).getTime());
  return next ? { key: next, live: false } : null;
}
// Giorno del viaggio da mostrare: il giorno corrente, o il primo successivo ('sat' | 'sun' | 'mon'); 'mon' solo se c'è la giornata a Tirana.
export function tripDayAt(at, cfg = CONFIG) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
  const days = [['sat', cfg.tripDates.sat], ['sun', cfg.tripDates.sun], ...(cfg.tiranaDay ? [['mon', cfg.tiranaDay]] : [])];
  return (days.find(([, d]) => d >= today) || days.at(-1))[0];
}
// Costo della giornata: somma del costo delle tappe dei turni dati (liste di tappe)
export const dayCost = (lists) => (lists || []).reduce((a, l) => a + planCost(l), 0);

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
// Il titolare legge sempre; gli altri membri solo quando il turno assegnato al posto è sbloccato (almeno 2 persone diverse
// in unlock[turno]) o i 4 voti "rivela tutto" sono arrivati. Nessuno sblocco a orario: `now` e `shifts` non contano più.
export function canReadSlot({ viewer, owner, slots, votes, unlock }) {
  if (!viewer) return false;
  if (viewer === owner) return true;
  if (!slots || !slots[owner]) return false;
  return isRevealed({ unlock, votes, shift: slots[owner].shift });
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
    if (driveMin > cfg.handoffMaxMin) warnings.push(`Da lì a casa servono ${Math.round(driveMin)} minuti di guida: alle ${fmtHM(A_END)} l'auto deve essere entro ${cfg.handoffMaxMin} minuti da casa.`);
  } else {
    if (endMin > B_END) warnings.push(`Il turno finisce alle ${fmtHM(endMin)}: deve finire entro le ${fmtHM(B_END)}.`);
    info.push(`Rientro a casa: circa ${Math.round(driveMin)} minuti di guida, arrivo verso le ${fmtHM(Math.round(endMin + driveMin))}.`);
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

// Costo facoltativo di una tappa: intero in euro a persona, 0-500 (assente = 0). I pasti non contano.
export const STOP_COST_MAX = 500;
export const validCost = (c) => c === undefined || (Number.isInteger(c) && c >= 0 && c <= STOP_COST_MAX);
export const stopCost = (s) => (Number.isInteger(s?.cost) && s.cost > 0 ? Math.min(s.cost, STOP_COST_MAX) : 0);
export const planCost = (stops) => (stops || []).reduce((a, s) => a + stopCost(s), 0);
// Valore grezzo (campo di testo, risposta dell'AI) -> intero 0-500, oppure 0
export const toCost = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(STOP_COST_MAX, Math.max(0, n)) : 0; };
// Spesa delle tappe di tutto il gruppo dai riassunti (costEur mancante = 0). -> { total, plans } con plans = riassunti presenti
export function tripCost(summaries) {
  const list = SEATS.map((s) => summaries?.[s]).filter(Boolean);
  return { total: list.reduce((a, x) => a + (Number.isInteger(x.costEur) ? x.costEur : 0), 0), plans: list.length };
}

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

// Penalità di una tappa con le stesse regole di planPenalty, per minuto: luce dopo il tramonto pesa 3, sera prima di EVENING_FROM pesa 2
function stopPenalty(s, arrive, depart) {
  if (s.tag === 'luce') return 3 * Math.max(0, depart - Math.max(arrive, SUNSET));
  if (s.tag === 'sera') return 2 * Math.max(0, Math.min(depart, EVENING_FROM) - arrive);
  return 0;
}

// Ordine migliore delle tappe: minimizza guida + penalità partendo da `start` ({lat, lng}) a `startMin` (minuti dall'inizio del giorno).
// Fino a 8 tappe prova tutti gli ordini (a parità resta l'ordine di partenza); oltre usa il vicino più vicino e poi 2-opt.
// Conta anche il ritorno al punto `end` (casa per i piani, anche per la giornata a Tirana) e, per il turno A (part 'A'), una penalità forte
// oltre handoffMaxMin da casa. `est` è la stima in minuti tra due punti (guida o a piedi).
// -> { order: [indici], driveMin (ritorno compreso), gainMin } con gainMin = costo dell'ordine attuale meno costo del migliore (minuti equivalenti)
export function bestOrder(stops, start, startMin, est = estDrive, { part = null, end = CONFIG.home } = {}) {
  const n = stops.length;
  const d0 = stops.map((s) => est(start, s));
  const dBack = stops.map((s) => est(s, end)); // ritorno dall'ultima tappa
  const d = stops.map((a) => stops.map((b) => est(a, b)));
  const run = (ord) => {
    let t = startMin;
    let prev = -1;
    let drive = 0;
    let cost = 0;
    for (const i of ord) {
      const leg = prev < 0 ? d0[i] : d[prev][i];
      const arrive = t + leg;
      const depart = arrive + (stops[i].dur || 0);
      drive += leg;
      cost += leg + stopPenalty(stops[i], arrive, depart);
      t = depart;
      prev = i;
    }
    if (prev >= 0) {
      drive += dBack[prev];
      cost += dBack[prev];
      if (part === 'A') cost += OVER * Math.max(0, dBack[prev] - CONFIG.handoffMaxMin); // il turno A deve finire entro handoffMaxMin da casa
    }
    return { drive, cost };
  };
  const base = Array.from({ length: n }, (_, i) => i);
  const cur = run(base);
  let best = { order: base, ...cur };
  if (n >= 2 && n <= 8) {
    const rec = (ord, rest, t, prev, cost) => {
      if (cost >= best.cost - 1e-9) return; // il costo parziale non scende mai: si taglia
      if (!rest.length) { const r = run(ord); if (r.cost < best.cost - 1e-9) best = { order: ord, ...r }; return; }
      for (const i of rest) {
        const leg = prev < 0 ? d0[i] : d[prev][i];
        const arrive = t + leg;
        const depart = arrive + (stops[i].dur || 0);
        rec([...ord, i], rest.filter((x) => x !== i), depart, i, cost + leg + stopPenalty(stops[i], arrive, depart));
      }
    };
    rec([], base, startMin, -1, 0);
  } else if (n > 8) {
    const left = new Set(base);
    let ord = [];
    let at = -1;
    while (left.size) {
      let pick = -1;
      for (const i of left) if (pick < 0 || (at < 0 ? d0[i] : d[at][i]) < (at < 0 ? d0[pick] : d[at][pick])) pick = i;
      ord.push(pick); left.delete(pick); at = pick;
    }
    let c = run(ord).cost;
    for (let improved = true, guard = 0; improved && guard < 50; guard++) {
      improved = false;
      for (let i = 0; i < n - 1; i++) {
        for (let j = i + 1; j < n; j++) {
          const cand = [...ord.slice(0, i), ...ord.slice(i, j + 1).reverse(), ...ord.slice(j + 1)];
          const cc = run(cand).cost;
          if (cc < c - 1e-9) { ord = cand; c = cc; improved = true; }
        }
      }
    }
    if (c < best.cost - 1e-9) best = { order: ord, ...run(ord) };
  }
  return { order: best.order, driveMin: Math.round(best.drive), gainMin: Math.round(cur.cost - best.cost), baseDriveMin: Math.round(cur.drive) };
}

// Giudizio di un piano rispetto al proprio turno: "rosso" se non entra, "giallo" se ci sono avvisi di luce, sera o durata, "verde" altrimenti.
// part 'A' | 'B', timeline = planTimeline(...) dalla partenza del turno, backMin = guida dall'ultima tappa a Tirana.
// -> { level: 'rosso' | 'giallo' | 'verde', reasons: [testi], reason: il primo motivo }
export function judgePlan({ part, stops, timeline, backMin }) {
  const startMin = part === 'A' ? A_START : B_START;
  const limit = part === 'A' ? A_END : B_END;
  const red = [];
  const yellow = [];
  const over = Math.round(timeline.end - limit);
  if (over > 0) red.push(`Sfori le ${fmtHM(limit)} di ${over} minuti`);
  if (part === 'A' && backMin > CONFIG.handoffMaxMin) red.push(`Finisci a ${Math.round(backMin)} minuti di guida da casa: alle ${fmtHM(A_END)} l'auto deve essere entro ${CONFIG.handoffMaxMin}`);
  if (!checkConstraints({ kind: part, endMin: timeline.end, driveMin: backMin }).ok && !red.length) red.push('Il piano non rispetta i vincoli del turno');
  stops.forEach((s, i) => {
    const t = timeline.items[i];
    if (!t) return;
    if (s.tag === 'luce' && t.depart > SUNSET) yellow.push(`La tappa ${s.name} ha bisogno di luce ma ne riparti alle ${fmtHM(Math.round(t.depart))}`);
    if (s.tag === 'sera' && t.arrive < EVENING_FROM) yellow.push(`La tappa ${s.name} è meglio di sera ma arrivi alle ${fmtHM(Math.round(t.arrive))}`);
  });
  const dur = timeline.end - startMin;
  if (dur > IDEAL_MAX) yellow.push(`Il piano dura ${fmtDur(dur)}: oltre le ${fmtDur(IDEAL_MAX)} ideali`);
  const reasons = [...red, ...yellow];
  return { level: red.length ? 'rosso' : yellow.length ? 'giallo' : 'verde', reasons, reason: reasons[0] || 'Entra nel turno senza avvisi' };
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
    costEur: planCost(stops),
  };
}

// Avvisi sulla durata (prima di sapere il turno), viaggi compresi. driveMin = guida dalla partenza (casa) alla prima tappa.
export function durationWarnings(durMin, driveMin = 0) {
  const tot = durMin + driveMin;
  const det = `${fmtDur(durMin)}${driveMin ? `, più ${Math.round(driveMin)} minuti di guida da casa` : ''}`;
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

// Scomposizione del costo di un'assegnazione: map = { satA: riassunto, satB, sunA, sunB }
// A parte alle 09:00 da casa, B alle 15:00 dal posto del pranzo (area dove finisce A): la guida fino alla prima tappa conta nel turno.
// `home` (default CONFIG.home) è la partenza di A e il punto di rientro dopo B.
// -> { driveMin (guida di avvicinamento e rientro), overMin (minuti oltre il turno), penalty (luce/sera fuori orario), cost }
export function scheduleBreakdown(map, home = CONFIG.home, est = estDrive) {
  let total = 0;
  let driveMin = 0;
  let overMin = 0;
  let penalty = 0;
  for (const day of ['sat', 'sun']) {
    const A = map[day + 'A'];
    const B = map[day + 'B'];
    const appA = est(home, cellPoint(A.startCell));
    const startA = A_START + appA;
    const endA = startA + A.durMin;
    const ab = est(cellPoint(A.endCell), cellPoint(B.startCell));
    const startB = B_START + ab;
    const endB = startB + B.durMin;
    const back = est(cellPoint(B.endCell), home); // rientro a casa: conta nel costo, senza limite
    total += appA + ab + back;
    driveMin += appA + ab + back;
    const over = Math.max(0, endA - A_END) + Math.max(0, endB - B_END);
    total += OVER * over;
    overMin += over;
    const pen = planPenalty(A, startA) + planPenalty(B, startB);
    total += pen;
    penalty += pen;
  }
  return { driveMin, overMin, penalty, cost: total };
}

// Costo di un'assegnazione (vedi scheduleBreakdown)
export const scheduleCost = (map, home = CONFIG.home, est = estDrive) => scheduleBreakdown(map, home, est).cost;

// Prova le 24 permutazioni dei turni usando solo i riassunti; a parità vince la prima in ordine lessicografico.
// -> { slots: { s1: {shift}, ... }, cost }
export function scheduleShifts(summaries, home = CONFIG.home, est = estDrive) {
  let best = null;
  for (const perm of PERMS) {
    const map = {};
    SHIFT_KEYS.forEach((k, i) => { map[k] = summaries[perm[i]]; });
    const cost = scheduleCost(map, home, est);
    if (!best || cost < best.cost - 1e-9) best = { cost, perm };
  }
  const slots = {};
  SHIFT_KEYS.forEach((k, i) => { slots[best.perm[i]] = { shift: k }; });
  return { slots, cost: best.cost };
}

// ---------- Proposta di scambio dei turni ----------
export const SWAP_GAIN_MIN = 30; // miglioramento minimo (minuti equivalenti di costo) perché valga la pena proporre uno scambio
// Fotografia dei riassunti usata per decidere i turni: solo i campi che contano per scheduleShifts
export const basisOf = (summaries) => Object.fromEntries(SEATS.map((s) => {
  const x = summaries[s];
  return [s, { startCell: { lat: x.startCell.lat, lng: x.startCell.lng }, endCell: { lat: x.endCell.lat, lng: x.endCell.lng }, durMin: x.durMin, lightMin: x.lightMin, eveningMin: x.eveningMin }];
}));
export const sameBasis = (a, b) => !!a && !!b && JSON.stringify(basisOf(a)) === JSON.stringify(basisOf(b));
export const hasAllSummaries = (m) => !!m && SEATS.every((s) => m[s]?.startCell && m[s]?.endCell);
// slots { s1: {shift}, ... } + riassunti -> { satA: riassunto, ... }
export const mapOfSlots = (slots, summaries) => Object.fromEntries(SEATS.map((s) => [slots[s].shift, summaries[s]]));

// basis = fotografia usata per i turni attuali (schedule/result.basis), summaries = riassunti di adesso.
// -> null, oppure { basis: nuova fotografia, gain, driveSaved, overSaved } se un'altra assegnazione costa almeno SWAP_GAIN_MIN in meno
// (la assegnazione attuale è valutata sui riassunti di adesso) e now < deadline (inizio del turno sab A).
export function swapProposal({ basis, summaries, now, deadline, unlock, home = CONFIG.home, est = estDrive }) {
  if (!hasAllSummaries(basis) || !hasAllSummaries(summaries)) return null;
  if (!beforeDeadline({ now, deadline, unlock })) return null;
  const cur = scheduleShifts(basis, home, est).slots;
  const next = scheduleShifts(summaries, home, est);
  if (SEATS.every((s) => cur[s].shift === next.slots[s].shift)) return null;
  const before = scheduleBreakdown(mapOfSlots(cur, summaries), home, est);
  const after = scheduleBreakdown(mapOfSlots(next.slots, summaries), home, est);
  const gain = before.cost - after.cost;
  if (gain < SWAP_GAIN_MIN) return null;
  return { basis: basisOf(summaries), gain: Math.round(gain), driveSaved: Math.round(before.driveMin - after.driveMin), overSaved: Math.round(before.overMin - after.overMin) };
}

// Specchio delle regole su reschedule/proposal. proposal = { basis, votes: [posti], applied? }
// Lo scambio dei turni è consentito solo prima di sabato alle 09:00 e finché nessun turno è sbloccato (nessun turno con 2 voti).
// "Davvero sbloccato" = almeno un turno con 2 voti; un solo voto (ritirabile) non blocca lo scambio
export const anyUnlocked = (unlock) => SHIFT_KEYS.some((k) => shiftUnlocked(unlock, k));
const beforeDeadline = ({ now, deadline, unlock }) => new Date(now) < new Date(deadline) && !anyUnlocked(unlock);
export const canVoteSwap = ({ viewer, proposal, now, deadline, unlock }) => !!viewer && !!proposal && !proposal.applied && beforeDeadline({ now, deadline, unlock });
export const canApplySwap = ({ viewer, proposal, now, deadline, unlock }) => !!viewer && !!proposal && !proposal.applied
  && (proposal.votes || []).length === 4 && SEATS.every((s) => proposal.votes.includes(s)) && beforeDeadline({ now, deadline, unlock });
// Aggiunge o toglie solo il proprio posto
export const withVote = (votes, seat, on) => (on ? [...new Set([...(votes || []), seat])] : (votes || []).filter((x) => x !== seat));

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
// Le proposte si leggono quando il turno A del giorno è sbloccato (o con i 4 voti "rivela tutto").
export const MEAL_IDS = ['sat-pranzo', 'sat-cena', 'sun-pranzo', 'sun-cena'];
const MEAL_AUTHOR = { 'sat-pranzo': 'satA', 'sat-cena': 'satB', 'sun-pranzo': 'sunA', 'sun-cena': 'sunB' };
export const mealAuthorShift = (id) => MEAL_AUTHOR[id];
export const mealOpenShift = (id) => (id.startsWith('sat') ? 'satA' : 'sunA');

const mealVisible = ({ id, votes, unlock }) => isRevealed({ unlock, votes, shift: mealOpenShift(id) });

// slots = { s1: {shift}, ... } come per canReadSlot
export function canReadMeal({ viewer, id, slots, votes, unlock, now, shifts }) {
  if (!viewer || !MEAL_AUTHOR[id] || !slots?.[viewer]) return false;
  return slots[viewer].shift === MEAL_AUTHOR[id] || mealVisible({ id, votes, unlock });
}
export function canWriteMeal({ viewer, id, slots, now, shifts }) {
  if (!viewer || !MEAL_AUTHOR[id] || !slots?.[viewer]) return false;
  return slots[viewer].shift === MEAL_AUTHOR[id] && now < new Date(shifts[MEAL_AUTHOR[id]].end);
}
// seat = la chiave del voto che si scrive (deve essere la propria), idx = indice della proposta, n = quante sono
export function canVoteMeal({ viewer, seat, id, idx, n, slots, votes, unlock }) {
  if (!viewer || seat !== viewer || !MEAL_AUTHOR[id] || !slots?.[viewer]) return false;
  return Number.isInteger(idx) && idx >= 0 && idx < n && mealVisible({ id, votes, unlock });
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

// ---------- Pasti "sulla strada" ----------
// Dove riparte il gruppo dopo il pasto, approssimato: per il pranzo l'inizio del pomeriggio dello stesso giorno (riassunto
// di chi ha il turno B, ricavato dalla basis dei turni); per la cena la casa. Non si mostra mai: serve solo a calcolare
// quanto un posto allunga il viaggio, senza rivelare la direzione.
export function mealNextPoint(id, { basis, summaries, home = CONFIG.home } = {}) {
  const [day, kind] = String(id).split('-');
  if (kind === 'cena') return home;
  if (!basis) return null;
  const seat = SEATS.find((s) => scheduleShifts(basis).slots[s]?.shift === `${day}B`);
  const sm = seat ? (summaries?.[seat] || basis[seat]) : null;
  return sm?.startCell ? cellPoint(sm.startCell) : null;
}
// Da dove arriva il gruppo al pasto, approssimato (fine del turno di chi propone), per chi non conosce il suo piano.
export function mealFromPoint(id, { basis, summaries } = {}) {
  if (!basis) return null;
  const [day, kind] = String(id).split('-');
  const seat = SEATS.find((s) => scheduleShifts(basis).slots[s]?.shift === `${day}${kind === 'cena' ? 'B' : 'A'}`);
  const sm = seat ? (summaries?.[seat] || basis[seat]) : null;
  return sm?.endCell ? cellPoint(sm.endCell) : null;
}
// Minuti in più rispetto ad andare dritti dalla fine del turno al punto successivo
export const mealDetour = (from, option, next, est = estDrive) => (from && option && next
  ? Math.max(0, est(from, option) + est(option, next) - est(from, next)) : null);
export const MEAL_ON_WAY_MIN = 15; // le aree dei riassunti sono approssimate (circa 5 km): sotto questa soglia è "sulla strada"
export function mealDetourLabel(min, kind) {
  if (min == null) return null;
  if (min <= MEAL_ON_WAY_MIN) return kind === 'cena' ? 'Sulla strada di casa' : 'Sulla strada del pomeriggio';
  return `Allunga il viaggio ${kind === 'cena' ? 'verso casa' : 'del pomeriggio'} di circa ${Math.round(min / 5) * 5} minuti`;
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

export const validStop = (x) => !!x && typeof x === 'object' && typeof x.name === 'string' && x.name.length >= 1 && validCost(x.cost);
// Controllo del client sulle voci (le regole verificano solo che sia una lista di al massimo 3)
export function validAlts(items) {
  return Array.isArray(items) && items.length <= ALTS_MAX && items.every((a) => a && typeof a === 'object'
    && typeof a.title === 'string' && a.title.trim().length >= 1 && a.title.length <= ALT_TITLE_MAX
    && Array.isArray(a.stops) && a.stops.length <= ALT_STOPS_MAX
    && a.stops.every(validStop)
    && (a.manualOrder === undefined || a.manualOrder === true));
}

// Rende principale l'alternativa `idx`: il vecchio principale prende il suo posto (o sparisce se era vuoto).
// -> { main: stops, items } oppure null se l'alternativa non esiste o è vuota.
// L'ordine manuale (manualOrder) segue le tappe: va al nuovo principale e al vecchio principale che diventa alternativa.
export function swapWithMain(mainStops, items, idx, mainManual = false) {
  const alt = items?.[idx];
  if (!alt || !alt.stops.length) return null;
  const old = mainStops.length ? { title: OLD_MAIN_TITLE, stops: mainStops, ...(mainManual ? { manualOrder: true } : {}) } : null;
  const rest = items.map((a, i) => (i === idx ? old : a)).filter(Boolean);
  return { main: alt.stops, mainManual: alt.manualOrder === true, items: rest };
}

// Una riga per il contesto AI: titoli e numero di tappe, niente di più
export const describeAlts = (items) => (items || []).map((a) => `"${a.title}" (${a.stops.length} ${a.stops.length === 1 ? 'tappa' : 'tappe'})`).join('; ');

// ---------- Punto di partenza e ordine automatico ----------
// Partenza del piano: A da casa; B dal posto del pranzo, altrimenti dall'area del passaggio di consegne, altrimenti da casa
// (anche quando il turno non è ancora noto). lunch e handoffPoint sono { lat, lng } o null.
export const startPoint = ({ part, lunch = null, handoffPoint = null, home = CONFIG.home }) => (part === 'B' ? (lunch || handoffPoint || home) : home);

// ---------- Link a Google Maps ----------
const MAPS_URL = 'https://www.google.com/maps/dir/?api=1';
export const MAPS_MAX_WAYPOINTS = 9;
export const MAPS_NOTE = 'Si apre con tutte le tappe nell\'app Google Maps';
export const mapsNoteNeeded = (l) => l.to - l.from > 3; // più di 3 tappe intermedie
const coord = (p) => `${Number(p.lat).toFixed(6)},${Number(p.lng).toFixed(6)}`;
// origin (facoltativa: senza, Google usa la posizione attuale), stops = tappe intermedie, destination, mode 'driving' | 'walking'.
// Oltre 9 tappe intermedie divide in più link: la parte dopo parte dall'ultima tappa della precedente.
// -> [{ part, parts, url, from, to }] con from/to = numero di tappe (intermedie e destinazione) coperte, da 1
// Divide il percorso in parti con al massimo max tappe intermedie: ogni parte riparte dall'ultima tappa della precedente.
function routeChunks({ origin, stops, destination, max }) {
  const rest = [...stops, destination];
  const chunks = [];
  let from = origin;
  let n = 0;
  while (rest.length) {
    const take = rest.length > max + 1 ? max + 1 : rest.length;
    const group = rest.splice(0, take);
    const dest = group.pop();
    chunks.push({ origin: from, way: group, dest, from: n + 1, to: n + group.length + 1 });
    n += group.length + 1;
    from = dest;
  }
  return chunks;
}
export function mapsLink({ origin = null, stops = [], destination, mode = 'driving' }) {
  if (!destination) return [];
  const travelmode = mode === 'walking' ? 'walking' : 'driving';
  const chunks = routeChunks({ origin, stops, destination, max: MAPS_MAX_WAYPOINTS });
  return chunks.map((c, i) => ({
    part: i + 1, parts: chunks.length, from: c.from, to: c.to,
    url: `${MAPS_URL}${c.origin ? `&origin=${coord(c.origin)}` : ''}&destination=${coord(c.dest)}${c.way.length ? `&waypoints=${c.way.map(coord).join('%7C')}` : ''}&travelmode=${travelmode}`,
  }));
}

// ---------- Link a Mapy.com (navigazione principale: in Albania funziona meglio di Google Maps) ----------
// L'app sul telefono non legge il link documentato /fnc/v1/route (si apre senza tappe): usiamo il formato completo
// in cui il sito lo trasforma, lo stesso dei percorsi condivisi, che l'app riconosce:
// https://mapy.com/zakladni?planovani-trasy&rs=coor&ri=&...&rc=<coordinate codificate>&mrp={"c":111}&navigate=1
// Una coppia rs/ri per punto ("rs=" vuoto = partenza dalla posizione attuale), mrp c 111 = auto veloce, 131 = a piedi.
// La codifica di rc è quella di Mapy.com (SMap.Coords.coordsToString), verificata sui reindirizzamenti del sito.
export const MAPY_MAX_WAYPOINTS = 15;
const RC_ALPHABET = '0ABCD2EFGH4IJKLMN6OPQRST8UVWXYZ-1abcd3efgh5ijklmn7opqrst9uvwxyz.';
function rcNumber(delta, orig) {
  const a = RC_ALPHABET;
  if (delta >= -1024 && delta < 1024) return a[(delta + 1024) >> 6] + a[(delta + 1024) & 63];
  if (delta >= -32768 && delta < 32768) { const v = 0x20000 | (delta + 32768); return a[(v >> 12) & 63] + a[(v >> 6) & 63] + a[v & 63]; }
  const v = 0x30000000 | (orig & 0xFFFFFFF);
  return a[(v >> 24) & 63] + a[(v >> 18) & 63] + a[(v >> 12) & 63] + a[(v >> 6) & 63] + a[v & 63];
}
export function mapyCoords(points) {
  let ox = 0; let oy = 0; let s = '';
  for (const p of points) {
    const x = Math.round((Number(p.lng) + 180) * (1 << 28) / 360);
    const y = Math.round((Number(p.lat) + 90) * (1 << 28) / 180);
    s += rcNumber(x - ox, x) + rcNumber(y - oy, y);
    ox = x; oy = y;
  }
  return s;
}
export function mapyLink({ origin = null, stops = [], destination, mode = 'driving' }) {
  if (!destination) return [];
  const c = mode === 'walking' ? 131 : 111;
  const chunks = routeChunks({ origin, stops, destination, max: MAPY_MAX_WAYPOINTS });
  return chunks.map((k, i) => {
    const pts = [...(k.origin ? [k.origin] : []), ...k.way, k.dest];
    const rs = `${k.origin ? '' : '&rs=&ri='}${'&rs=coor&ri='.repeat(pts.length)}`;
    return {
      part: i + 1, parts: chunks.length, from: k.from, to: k.to,
      url: `https://mapy.com/zakladni?planovani-trasy${rs}&rc=${mapyCoords(pts)}&mrp=%7B%22c%22%3A${c}%7D&navigate=1`,
    };
  });
}
// Link di un piano a tappe in ordine: turno A origine casa, altrimenti origine omessa; destinazione l'ultima tappa.
// Ogni parte ha url (Mapy.com) e google (Google Maps, link secondario, stessa parte se le divisioni coincidono).
const planArgs = (stops, part, home, mode) => ({ origin: part === 'A' ? home : null, stops: stops.slice(0, -1), destination: stops.at(-1), mode });
export const planLinks = (stops, { part = null, home = CONFIG.home, mode = 'driving' } = {}) => (stops?.length
  ? mapyLink(planArgs(stops, part, home, mode))
  : []);
export const planGoogleLinks = (stops, { part = null, home = CONFIG.home, mode = 'driving' } = {}) => (stops?.length
  ? mapsLink(planArgs(stops, part, home, mode))
  : []);

// ---------- Giornata a Tirana insieme ----------
export const TIRANA_MAX = 40;
export const WALK_KMH = 4.5;
export const WALK_FACTOR = 1.3;
export const TIRANA_START_MIN = 10 * 60; // partenza predefinita
// A piedi: linea d'aria x 1,3 a 4,5 km/h, in minuti
export const estWalk = (a, b) => Math.round((haversine(a, b) * WALK_FACTOR / WALK_KMH) * 60);
export const inTirana = (p, cfg = CONFIG) => haversine(p, cfg.center) <= cfg.tiranaRadiusKm;
// Riquadro di Tirana per le regole Firestore (che non calcolano distanze): contiene il cerchio di 8 km
export const TIRANA_BOX = { lat: [41.255, 41.4], lng: [19.72, 19.915] };
const inBox = (x) => typeof x.lat === 'number' && typeof x.lng === 'number'
  && x.lat >= TIRANA_BOX.lat[0] && x.lat <= TIRANA_BOX.lat[1] && x.lng >= TIRANA_BOX.lng[0] && x.lng <= TIRANA_BOX.lng[1];
// Dove mangiare e uscire: `kind` facoltativo sui documenti tirana/{id} (assente = posto da vedere)
export const EAT_KINDS = ['pranzo', 'cena', 'pranzo-cena', 'notte'];
export const EAT_LABELS = { pranzo: 'Pranzo', cena: 'Cena', 'pranzo-cena': 'Pranzo e cena', notte: 'Locale notturno' };
export const isEatPlace = (p) => EAT_KINDS.includes(p?.kind);
// Specchio di validPlace nelle regole (tirana/{id})
export function validPlace(x) {
  if (!x || typeof x !== 'object') return false;
  const keys = Object.keys(x);
  const all = ['name', 'lat', 'lng', 'dur', 'cost', 'note', 'by', 'picked', 'at', 'created', 'kind'];
  if (!keys.every((k) => all.includes(k)) || !['name', 'lat', 'lng', 'dur', 'by', 'picked', 'at'].every((k) => keys.includes(k))) return false;
  return typeof x.name === 'string' && x.name.length >= 1 && x.name.length <= 80 && inBox(x)
    && Number.isInteger(x.dur) && x.dur >= 5 && x.dur <= 480
    && (x.cost === undefined || (Number.isInteger(x.cost) && x.cost >= 0 && x.cost <= STOP_COST_MAX))
    && (x.note === undefined || (typeof x.note === 'string' && x.note.length <= 160))
    && (x.kind === undefined || EAT_KINDS.includes(x.kind))
    && SEATS.includes(x.by) && typeof x.picked === 'boolean';
}
// Chi può scrivere: crea solo con il proprio posto come autore; modifica e toglie solo l'autore; chiunque cambia solo "picked"
export const canCreatePlace = ({ viewer, place }) => !!viewer && place?.by === viewer && validPlace(place);
export const canEditPlace = ({ viewer, old, place }) => !!viewer && old?.by === viewer && place?.by === viewer && validPlace(place);
export const canPickPlace = ({ viewer, old, place }) => !!viewer && !!old && typeof place?.picked === 'boolean'
  && JSON.stringify({ ...old, picked: 0 }) === JSON.stringify({ ...place, picked: 0 });
export const canDeletePlace = ({ viewer, old }) => !!viewer && old?.by === viewer;
export const tiranaLabel = (day = CONFIG.tiranaDay) => {
  if (!day) return 'Giornata a Tirana';
  const t = new Date(`${day}T12:00:00+01:00`);
  if (Number.isNaN(t.getTime())) return 'Giornata a Tirana';
  const d = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long' }).format(t);
  return `${d.charAt(0).toUpperCase()}${d.slice(1)} a Tirana`; // "Lunedì 7 dicembre a Tirana"
};

// Percorso ottimale tra i posti scelti: parte e torna a casa. mode 'walk' (a piedi) | 'drive' (in macchina); startMin = minuti dall'inizio del giorno.
// -> { order: [indici], items: [{ place, arrive, depart }], moveMin (spostamenti, ritorno compreso), backAt (arrivo a casa), totalMin, costTotal, mode }
export function tiranaRoute({ places, mode = 'walk', startMin = TIRANA_START_MIN, home = CONFIG.home }) {
  const est = mode === 'drive' ? estDrive : estWalk;
  const r = bestOrder(places, home, startMin, est, { end: home });
  let t = startMin;
  let prev = home;
  const items = r.order.map((i) => {
    const place = places[i];
    const arrive = t + est(prev, place);
    t = arrive + (place.dur || 0);
    prev = place;
    return { place, arrive, depart: t };
  });
  const backAt = places.length ? t + est(prev, home) : startMin;
  const costTotal = places.reduce((a, p) => a + (Number.isInteger(p.cost) && p.cost > 0 ? p.cost : 0), 0);
  return { order: r.order, items, moveMin: r.driveMin, backAt, totalMin: backAt - startMin, costTotal, mode };
}
// Link del percorso: parte e arriva a casa, le tappe in mezzo (a piedi o in macchina)
const tiranaArgs = (route, home) => ({ origin: home, stops: route.items.map((x) => x.place), destination: home, mode: route.mode === 'drive' ? 'driving' : 'walking' });
export const tiranaLinks = (route, { home = CONFIG.home } = {}) => (route.items.length ? mapyLink(tiranaArgs(route, home)) : []);
export const tiranaGoogleLinks = (route, { home = CONFIG.home } = {}) => (route.items.length ? mapsLink(tiranaArgs(route, home)) : []);
