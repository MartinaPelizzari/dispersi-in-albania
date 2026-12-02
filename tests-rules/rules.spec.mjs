// Prova delle regole Firestore con l'emulatore. Le scritture ripetono quelle di js/store-firebase.js (stessi batch,
// stesse transazioni, stessi campi e tipi). Avvio: vedi README ("Test delle regole Firestore").
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, serverTimestamp, Timestamp,
  collection, getDocs, setLogLevel, arrayUnion, arrayRemove, deleteField,
} from 'firebase/firestore';
import { CONFIG } from '../js/config.js';
import { SEATS, pinHash, drawAssignments, roundHandoff, MEAL_IDS } from '../js/logic.js';

const code = CONFIG.tripId;
const PROJECT = 'demo-dispersi';
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8089').split(':');
const U = { s1: 'uid-eli', s2: 'uid-marti', s3: 'uid-cami', s4: 'uid-nic' }; // un dispositivo per posto
const PIN = { s1: '1111', s2: '2222', s3: '3333', s4: '4444' };
const SLOT = { s1: 'satA', s2: 'satB', s3: 'sunA', s4: 'sunB' }; // turni usati nelle prove
const ZONE = { s1: 'N', s2: 'E', s3: 'S', s4: 'O' };

setLogLevel('silent');
let env;
const dbOf = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const T = (db, ...p) => doc(db, 'trips', code, ...p);
const seatNum = (s) => Number(s.slice(1));

// ---------- le scritture del client, riportate da store-firebase.js ----------
const shiftsAt = (cfg = CONFIG.shifts) => {
  const o = {};
  for (const [k, v] of Object.entries(cfg)) o[k] = { start: Timestamp.fromDate(new Date(v.start)), end: Timestamp.fromDate(new Date(v.end)) };
  return o;
};
const tripData = () => ({ names: CONFIG.people, shifts: shiftsAt(), votes: {}, createdAt: serverTimestamp() });
const ensureTrip = (db) => setDoc(T(db), tripData());

// Nuovo posto libero: members + secrets + seats in un batch
async function joinFree(db, me, seat, pin = PIN[seat]) {
  const hash = await pinHash(code, seat, pin);
  const b = writeBatch(db);
  b.set(T(db, 'members', me), { seat, pinHash: hash });
  b.set(T(db, 'secrets', seat), { pinHash: hash });
  b.set(T(db, 'seats', seat), { uid: me, name: CONFIG.people[seatNum(seat) - 1] });
  return b.commit();
}
// Posto già occupato da un altro dispositivo: members + update seats.uid
async function joinTaken(db, me, seat, pin) {
  const hash = await pinHash(code, seat, pin);
  const b = writeBatch(db);
  b.set(T(db, 'members', me), { seat, pinHash: hash });
  b.update(T(db, 'seats', seat), { uid: me });
  return b.commit();
}
// "Non sono io"
function release(db, me, seat) {
  const b = writeBatch(db);
  b.delete(T(db, 'members', me));
  b.delete(T(db, 'seats', seat));
  b.delete(T(db, 'secrets', seat));
  return b.commit();
}
// runDraw: marcatore + 4 assegnazioni nella stessa transazione
function runDraw(db, a = Object.fromEntries(SEATS.map((s) => [s, { zone: ZONE[s] }]))) {
  return runTransaction(db, async (tx) => {
    const m = T(db, 'draw', 'result');
    if ((await tx.get(m)).exists()) return;
    tx.set(m, { at: serverTimestamp(), done: true });
    for (const s of SEATS) tx.set(T(db, 'assign', s), a[s]);
  });
}
const summaryOf = (s) => ({
  startCell: { lat: 820 + seatNum(s), lng: 396 }, endCell: { lat: 826, lng: 396 + seatNum(s) },
  durMin: 240, lightMin: 120, eveningMin: 0,
});
const saveSummary = (db, seat, summary = summaryOf(seat)) => setDoc(T(db, 'summary', seat), { ...summary, at: serverTimestamp() });
const handoffsData = () => ({
  sat: roundHandoff({ lat: 41.4, lng: 19.9, km: 22, min: 30, endMin: 12 * 60 + 40 }),
  sun: roundHandoff({ lat: 41.2, lng: 19.7, km: 18, min: 25, endMin: 12 * 60 + 30 }),
});
// Fotografia dei 4 riassunti (solo i campi che contano per i turni), come basisOf in logic.js
const coreOf = (s, o = {}) => { const { startCell, endCell, durMin, lightMin, eveningMin } = summaryOf(s); return { startCell, endCell, durMin, lightMin, eveningMin, ...o }; };
const basisData = (o = {}) => Object.fromEntries(SEATS.map((s) => [s, coreOf(s, o[s])]));
function writeSchedule(db, slots = Object.fromEntries(SEATS.map((s) => [s, { shift: SLOT[s] }])), handoffs = handoffsData(), basis = basisData()) {
  return runTransaction(db, async (tx) => {
    const m = T(db, 'schedule', 'result');
    if ((await tx.get(m)).exists()) return;
    tx.set(m, { at: serverTimestamp(), done: true, ...(basis ? { basis } : {}) });
    for (const s of SEATS) tx.set(T(db, 'slot', s), slots[s]);
    for (const day of ['sat', 'sun']) tx.set(T(db, 'handoffs', day), { ...handoffs[day], label: 'Prova', at: serverTimestamp() });
  });
}
const altsOf = (n = 2) => Array.from({ length: n }, (_, i) => ({ title: `Alt ${i + 1}`, stops: [{ name: 'Museo', lat: 41.3, lng: 19.8, dur: 60, tag: '', note: '' }] }));
const saveAlts = (db, seat, items = altsOf()) => setDoc(T(db, 'alts', seat), { items, updatedAt: serverTimestamp() });
const savePlan = (db, seat, stops = [{ name: 'Kruja', time: '10:00' }]) => setDoc(T(db, 'plans', seat), { stops, updatedAt: serverTimestamp() });
const vote = (db, seat) => updateDoc(T(db), { [`votes.${seat}`]: true });
const OPT = (name, lat = 41.3, lng = 19.8) => ({ name, lat, lng });
const OPTS = () => [OPT('Taverna'), OPT('Bar')];
const saveMeal = (db, id, options = OPTS()) => setDoc(T(db, 'meals', id), { options, votes: {}, at: serverTimestamp() });
const voteMeal = (db, id, seat, idx) => updateDoc(T(db, 'meals', id), { [`votes.${seat}`]: idx });
const bump = (db, seat, limit = 80) => runTransaction(db, async (tx) => {
  const ref = T(db, 'usage', seat);
  const s = await tx.get(ref);
  const n = (s.exists() ? s.data().n : 0) + 1;
  if (n > limit) throw new Error('limit');
  if (s.exists()) tx.update(ref, { n }); else tx.set(ref, { n });
  return n;
});

// ---------- stadi del viaggio ----------
const ok = assertSucceeds;
const ko = assertFails;
async function stJoin() { await ok(ensureTrip(dbOf('uid-eli'))); for (const s of SEATS) await ok(joinFree(dbOf(U[s]), U[s], s)); }
async function stDraw() { await stJoin(); await ok(runDraw(dbOf(U.s1))); }
async function stSummaries() { await stDraw(); for (const s of SEATS) await ok(saveSummary(dbOf(U[s]), s)); }
async function stSchedule() { await stSummaries(); await ok(writeSchedule(dbOf(U.s2))); }

// Viaggio con orari fissati a mano (regole disattivate): state dopo la pianificazione.
// satA: iniziato e non finito, e sbloccato (unlock); satB, sunA, sunB: nel futuro e bloccati. `shifts` permette di cambiare gli orari.
async function seedFull({ shifts, votes = {}, noSlots = false, basis, proposal, unlock } = {}) {
  // Sblocco a voto (nessuno sblocco a orario): senza `shifts` il turno satA è sbloccato da s3 e s4, come prima "era iniziato"
  const un = unlock || (shifts ? undefined : { satA: ['s3', 's4'] });
  const now = Date.now();
  const h = 3600 * 1000;
  const mk = (a, b) => ({ start: Timestamp.fromMillis(now + a * h), end: Timestamp.fromMillis(now + b * h) });
  const sh = shifts || { satA: mk(-1, 1), satB: mk(1, 5), sunA: mk(24, 30), sunB: mk(30, 36) };
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(T(db), { names: CONFIG.people, shifts: sh, votes, ...(un ? { unlock: un } : {}), createdAt: Timestamp.now() });
    for (const s of SEATS) {
      const hash = await pinHash(code, s, PIN[s]);
      await setDoc(T(db, 'members', U[s]), { seat: s, pinHash: hash });
      await setDoc(T(db, 'secrets', s), { pinHash: hash });
      await setDoc(T(db, 'seats', s), { uid: U[s], name: CONFIG.people[seatNum(s) - 1] });
      await setDoc(T(db, 'assign', s), { zone: ZONE[s] });
      await setDoc(T(db, 'summary', s), { ...summaryOf(s), at: Timestamp.now() });
      if (!noSlots) await setDoc(T(db, 'slot', s), { shift: SLOT[s] });
      await setDoc(T(db, 'plans', s), { stops: [{ name: 'X' }], updatedAt: Timestamp.now() });
    }
    await setDoc(T(db, 'draw', 'result'), { at: Timestamp.now(), done: true });
    if (!noSlots) {
      await setDoc(T(db, 'schedule', 'result'), { at: Timestamp.now(), done: true, ...(basis ? { basis } : {}) });
      if (proposal) await setDoc(T(db, 'reschedule', 'proposal'), { gain: 45, driveSaved: 10, overSaved: 0, at: Timestamp.now(), ...proposal });
      const hd = handoffsData();
      for (const d of ['sat', 'sun']) await setDoc(T(db, 'handoffs', d), { ...hd[d], label: 'Prova', at: Timestamp.now() });
    }
  });
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host, port: Number(port), rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

describe('creazione del viaggio', () => {
  test('nomi e orari giusti: consentita', async () => { await ok(ensureTrip(dbOf('uid-eli'))); });
  test('senza accesso: negata', async () => { await ko(ensureTrip(anon())); });
  test('nomi sbagliati: negata', async () => {
    await ko(setDoc(T(dbOf('x')), { ...tripData(), names: ['Eli', 'Marti', 'Cami', 'Zoe'] }));
  });
  test('orario anticipato: negata', async () => {
    const s = shiftsAt(); s.satA.start = Timestamp.fromMillis(Date.now() - 3600e3);
    await ko(setDoc(T(dbOf('x')), { ...tripData(), shifts: s }));
  });
  test('voti già presenti: negata', async () => { await ko(setDoc(T(dbOf('x')), { ...tripData(), votes: { s1: true } })); });
  test('campo extra: negata', async () => { await ko(setDoc(T(dbOf('x')), { ...tripData(), extra: 1 })); });
  test('id diverso da dispersi-2026: negata', async () => { await ko(setDoc(doc(dbOf('x'), 'trips', 'altro'), tripData())); });
  test('seconda creazione (sovrascrittura): negata', async () => {
    await ok(ensureTrip(dbOf('uid-eli')));
    await ko(ensureTrip(dbOf('uid-marti')));
  });
});

describe('ingresso e rientro', () => {
  test('posto libero: batch members+secrets+seats', async () => {
    await ok(ensureTrip(dbOf('uid-eli')));
    await ok(joinFree(dbOf(U.s1), U.s1, 's1'));
    await ok(joinFree(dbOf(U.s2), U.s2, 's2'));
  });
  test('posto libero: titolare del posto ok, secrets non leggibile', async () => {
    await stJoin();
    await ko(getDoc(T(dbOf(U.s1), 'secrets', 's1')));
    await ok(getDoc(T(dbOf(U.s1), 'members', U.s1)));
    await ko(getDoc(T(dbOf(U.s1), 'members', U.s2)));
  });
  test('posto libero: hash incoerente tra members e secrets: negato', async () => {
    await ok(ensureTrip(dbOf('uid-eli')));
    const db = dbOf('uid-eli');
    const b = writeBatch(db);
    b.set(T(db, 'members', 'uid-eli'), { seat: 's1', pinHash: 'aaa' });
    b.set(T(db, 'secrets', 's1'), { pinHash: 'bbb' });
    b.set(T(db, 'seats', 's1'), { uid: 'uid-eli', name: 'Eli' });
    await ko(b.commit());
  });
  test('posto libero: nome o posto fuori elenco: negato', async () => {
    await ok(ensureTrip(dbOf('uid-eli')));
    const db = dbOf('uid-eli');
    const hash = await pinHash(code, 's9', '1');
    const b = writeBatch(db);
    b.set(T(db, 'members', 'uid-eli'), { seat: 's9', pinHash: hash });
    b.set(T(db, 'secrets', 's9'), { pinHash: hash });
    b.set(T(db, 'seats', 's9'), { uid: 'uid-eli', name: 'X' });
    await ko(b.commit());
  });
  test('rientro da nuovo dispositivo col PIN giusto', async () => {
    await stJoin();
    await ok(joinTaken(dbOf('uid-nuovo'), 'uid-nuovo', 's1', PIN.s1));
    assert.equal((await getDoc(T(dbOf('uid-nuovo'), 'seats', 's1'))).data().uid, 'uid-nuovo');
    // il vecchio dispositivo non è più membro: non legge più il riassunto
    await ko(getDocs(collection(dbOf(U.s1), 'trips', code, 'summary')));
  });
  test('rientro da nuovo dispositivo col PIN sbagliato: negato', async () => {
    await stJoin();
    await ko(joinTaken(dbOf('uid-nuovo'), 'uid-nuovo', 's1', '9999'));
    assert.equal((await getDoc(T(dbOf('uid-nuovo'), 'seats', 's1'))).data().uid, U.s1);
  });
  test('rientro sul dispositivo che aveva perso il posto (membro esistente): update uid', async () => {
    await stJoin();
    await ok(joinTaken(dbOf('uid-nuovo'), 'uid-nuovo', 's1', PIN.s1));
    // il vecchio dispositivo riprende il posto: ha ancora il suo members col PIN giusto
    await ok(updateDoc(T(dbOf(U.s1), 'seats', 's1'), { uid: U.s1 }));
  });
  test('rubare il posto di un altro senza PIN (update diretto): negato', async () => {
    await stJoin();
    await ko(updateDoc(T(dbOf(U.s2), 'seats', 's1'), { uid: U.s2 }));
  });
  test('non sono io: libera il posto prima dell\'estrazione', async () => {
    await stJoin();
    await ok(release(dbOf(U.s1), U.s1, 's1'));
    assert.equal((await getDoc(T(dbOf(U.s2), 'seats', 's1'))).exists(), false);
  });
  test('cambio posto prima dell\'estrazione: rilascio e nuovo posto', async () => {
    await ok(ensureTrip(dbOf('uid-eli')));
    await ok(joinFree(dbOf(U.s1), U.s1, 's1'));
    await ok(release(dbOf(U.s1), U.s1, 's1'));
    await ok(joinFree(dbOf(U.s1), U.s1, 's3', '5555'));
    assert.equal((await getDoc(T(dbOf(U.s2), 'seats', 's3'))).data().uid, U.s1);
  });
  test('liberare il posto di un altro: negato', async () => {
    await stJoin();
    await ko(release(dbOf(U.s2), U.s2, 's1'));
  });
  test('liberare il posto dopo l\'estrazione: negato', async () => {
    await stDraw();
    await ko(release(dbOf(U.s1), U.s1, 's1'));
  });
});

describe('estrazione delle zone', () => {
  test('con 4 posti: transazione ok (marcatore + 4 assign)', async () => {
    await stJoin();
    await ok(runDraw(dbOf(U.s1)));
    for (const s of SEATS) assert.equal((await getDoc(T(dbOf(U[s]), 'assign', s))).data().zone, ZONE[s]);
  });
  test('estrazione casuale vera (drawAssignments): ok', async () => {
    await stJoin();
    await ok(runDraw(dbOf(U.s3), drawAssignments()));
  });
  test('con 3 posti: negata', async () => {
    await ok(ensureTrip(dbOf('uid-eli')));
    for (const s of ['s1', 's2', 's3']) await ok(joinFree(dbOf(U[s]), U[s], s));
    await ko(runDraw(dbOf(U.s1)));
  });
  test('non membro: negata', async () => {
    await stJoin();
    await ko(runDraw(dbOf('uid-estraneo')));
  });
  test('una sola volta: la seconda scrittura del marcatore è negata', async () => {
    await stDraw();
    const db = dbOf(U.s2);
    await ko(runTransaction(db, async (tx) => {
      tx.set(T(db, 'draw', 'result'), { at: serverTimestamp(), done: true });
      for (const s of SEATS) tx.set(T(db, 'assign', s), { zone: 'S' });
    }));
    await ok(runDraw(dbOf(U.s2))); // il client vede il marcatore e non fa nulla
    assert.equal((await getDoc(T(dbOf(U.s1), 'assign', 's1'))).data().zone, 'N');
  });
  test('zone duplicate (non permutazione): negata', async () => {
    await stJoin();
    await ko(runDraw(dbOf(U.s1), Object.fromEntries(SEATS.map((s) => [s, { zone: 'N' }]))));
  });
  test('zona sconosciuta: negata', async () => {
    await stJoin();
    await ko(runDraw(dbOf(U.s1), { s1: { zone: 'X' }, s2: { zone: 'E' }, s3: { zone: 'S' }, s4: { zone: 'O' } }));
  });
  test('assegnazione con campi extra: negata', async () => {
    await stJoin();
    await ko(runDraw(dbOf(U.s1), { s1: { zone: 'N', shift: 'satA' }, s2: { zone: 'E' }, s3: { zone: 'S' }, s4: { zone: 'O' } }));
  });
  test('assign scritto senza marcatore: negato', async () => {
    await stJoin();
    await ko(setDoc(T(dbOf(U.s1), 'assign', 's1'), { zone: 'N' }));
  });
});

describe('lettura di assign prima della rivelazione', () => {
  test('la propria fetta sì, quella altrui no', async () => {
    await stDraw();
    await ok(getDoc(T(dbOf(U.s1), 'assign', 's1')));
    await ko(getDoc(T(dbOf(U.s1), 'assign', 's2')));
  });
  test('un estraneo non legge nulla; list negata', async () => {
    await stDraw();
    await ko(getDoc(T(dbOf('uid-estraneo'), 'assign', 's1')));
    await ko(getDocs(collection(dbOf(U.s1), 'trips', code, 'assign')));
  });
  test('modifica e cancellazione della propria fetta: negate', async () => {
    await stDraw();
    await ko(updateDoc(T(dbOf(U.s1), 'assign', 's1'), { zone: 'E' }));
    await ko(deleteDoc(T(dbOf(U.s1), 'assign', 's1')));
  });
});

describe('summary', () => {
  test('scrittura dal titolare dopo l\'estrazione', async () => {
    await stDraw();
    await ok(saveSummary(dbOf(U.s1), 's1'));
    await ok(saveSummary(dbOf(U.s1), 's1', { ...summaryOf('s1'), durMin: 300 })); // aggiornamento
  });
  test('prima dell\'estrazione: negata', async () => {
    await stJoin();
    await ko(saveSummary(dbOf(U.s1), 's1'));
  });
  test('summary di un altro posto: negata', async () => {
    await stDraw();
    await ko(saveSummary(dbOf(U.s1), 's2'));
  });
  test('formati errati: negati', async () => {
    await stDraw();
    const db = dbOf(U.s1);
    const base = summaryOf('s1');
    for (const bad of [
      { ...base, durMin: 245 }, { ...base, durMin: 0 }, { ...base, durMin: 1000 }, { ...base, durMin: 240.5 },
      { ...base, startCell: { lat: 826.5, lng: 396 } }, { ...base, startCell: { lat: 100, lng: 396 } },
      { ...base, startCell: { lat: 826, lng: 396, x: 1 } }, { ...base, hasMeal: true }, { ...base, lightMin: -1 },
      { ...base, tappe: ['Kruja'] }, { ...base, eveningMin: 901 },
    ]) await ko(saveSummary(db, 's1', bad));
    await ko(setDoc(T(db, 'summary', 's1'), { ...base, at: Timestamp.fromMillis(1) })); // at diverso da request.time
  });
  test('lettura: ogni membro sì, estraneo no', async () => {
    await stSummaries();
    const qs = await ok(getDocs(collection(dbOf(U.s2), 'trips', code, 'summary')));
    assert.equal(qs.size, 4);
    await ko(getDocs(collection(dbOf('uid-estraneo'), 'trips', code, 'summary')));
  });
  test('riapertura del piano (delete) prima della pianificazione ok, dopo negata', async () => {
    await stSummaries();
    await ok(deleteDoc(T(dbOf(U.s1), 'summary', 's1')));
    await ok(saveSummary(dbOf(U.s1), 's1'));
    await ok(writeSchedule(dbOf(U.s1)));
    await ko(deleteDoc(T(dbOf(U.s1), 'summary', 's1')));
  });
});

describe('pianificazione', () => {
  test('con 4 summary: schedule/result + 4 slot + 2 handoffs', async () => {
    await stSummaries();
    await ok(writeSchedule(dbOf(U.s3)));
  });
  test('con 3 summary: negata', async () => {
    await stDraw();
    for (const s of ['s1', 's2', 's3']) await ok(saveSummary(dbOf(U[s]), s));
    await ko(writeSchedule(dbOf(U.s1)));
  });
  test('non membro: negata', async () => {
    await stSummaries();
    await ko(writeSchedule(dbOf('uid-estraneo')));
  });
  test('seconda pianificazione: negata', async () => {
    await stSchedule();
    const db = dbOf(U.s1);
    await ko(runTransaction(db, async (tx) => {
      tx.set(T(db, 'schedule', 'result'), { at: serverTimestamp(), done: true });
      for (const s of SEATS) tx.set(T(db, 'slot', s), { shift: 'satA' });
    }));
    await ok(writeSchedule(dbOf(U.s1))); // il client esce subito
  });
  test('turni non permutazione: negata', async () => {
    await stSummaries();
    await ko(writeSchedule(dbOf(U.s1), Object.fromEntries(SEATS.map((s) => [s, { shift: 'satA' }]))));
  });
  test('turno sconosciuto o campo extra: negata', async () => {
    await stSummaries();
    await ko(writeSchedule(dbOf(U.s1), { s1: { shift: 'satX' }, s2: { shift: 'satB' }, s3: { shift: 'sunA' }, s4: { shift: 'sunB' } }));
    await ko(writeSchedule(dbOf(U.s1), { s1: { shift: 'satA', x: 1 }, s2: { shift: 'satB' }, s3: { shift: 'sunA' }, s4: { shift: 'sunB' } }));
  });
  test('handoff malformato: negata', async () => {
    await stSummaries();
    const h = handoffsData();
    await ko(writeSchedule(dbOf(U.s1), undefined, { ...h, sat: { ...h.sat, km: 23 } }));
    await ko(writeSchedule(dbOf(U.s1), undefined, { ...h, sat: { ...h.sat, end: '16:00' } }));
    await ko(writeSchedule(dbOf(U.s1), undefined, { ...h, sat: { ...h.sat, end: '13:30' } })); // oltre fine A + 20 minuti
  });
  test('handoff alle 13:20 (fine A + 20 minuti): accettato', async () => {
    await stSummaries();
    const h = handoffsData();
    await ok(writeSchedule(dbOf(U.s1), undefined, { ...h, sat: { ...h.sat, end: '13:20' } }));
  });
  test('slot scritti senza marcatore: negato', async () => {
    await stSummaries();
    await ko(setDoc(T(dbOf(U.s1), 'slot', 's1'), { shift: 'satA' }));
  });
  test('slot modificato dopo: negato', async () => {
    await stSchedule();
    await ko(updateDoc(T(dbOf(U.s1), 'slot', 's1'), { shift: 'sunB' }));
  });
});

describe('slot e plans: prima e dopo l\'inizio del turno', () => {
  test('prima dell\'inizio (orari fissi nel futuro): gli altri non leggono slot e plan', async () => {
    await stSchedule();
    await ok(getDoc(T(dbOf(U.s1), 'slot', 's1')));
    await ko(getDoc(T(dbOf(U.s1), 'slot', 's2')));
    await ko(getDoc(T(dbOf(U.s1), 'plans', 's2')));
    await ko(getDoc(T(dbOf(U.s1), 'assign', 's2')));
  });
  test('dopo l\'inizio (satA iniziato): gli altri leggono slot, plan e assign di s1, non degli altri', async () => {
    await seedFull();
    for (const s of ['s2', 's3', 's4']) {
      await ok(getDoc(T(dbOf(U[s]), 'slot', 's1')));
      await ok(getDoc(T(dbOf(U[s]), 'plans', 's1')));
      await ok(getDoc(T(dbOf(U[s]), 'assign', 's1')));
    }
    await ko(getDoc(T(dbOf(U.s1), 'slot', 's2')));
    await ko(getDoc(T(dbOf(U.s1), 'plans', 's3')));
    await ko(getDoc(T(dbOf(U.s1), 'assign', 's4')));
  });
  test('dopo l\'inizio: un estraneo (non membro) non legge', async () => {
    await seedFull();
    await ko(getDoc(T(dbOf('uid-estraneo'), 'slot', 's1')));
    await ko(getDoc(T(dbOf('uid-estraneo'), 'plans', 's1')));
  });
  test('voto unanime: rivela tutto', async () => {
    await seedFull({ votes: { s1: true, s2: true, s3: true, s4: true } });
    await ok(getDoc(T(dbOf(U.s1), 'slot', 's4')));
    await ok(getDoc(T(dbOf(U.s1), 'plans', 's4')));
    await ok(getDoc(T(dbOf(U.s1), 'assign', 's4')));
  });
  test('3 voti su 4: non rivela', async () => {
    await seedFull({ votes: { s1: true, s2: true, s3: true } });
    await ko(getDoc(T(dbOf(U.s1), 'plans', 's4')));
  });
  test('voto unanime prima della pianificazione (slot assenti): rivela assign e plans', async () => {
    await seedFull({ votes: { s1: true, s2: true, s3: true, s4: true }, noSlots: true });
    await ok(getDoc(T(dbOf(U.s1), 'assign', 's4')));
    await ok(getDoc(T(dbOf(U.s1), 'plans', 's4')));
  });
  test('prima della pianificazione senza voti: gli altri non leggono', async () => {
    await seedFull({ noSlots: true });
    await ko(getDoc(T(dbOf(U.s1), 'assign', 's4')));
    await ko(getDoc(T(dbOf(U.s1), 'plans', 's4')));
  });
  test('list su slot e plans: negata', async () => {
    await seedFull();
    await ko(getDocs(collection(dbOf(U.s1), 'trips', code, 'slot')));
    await ko(getDocs(collection(dbOf(U.s1), 'trips', code, 'plans')));
  });
});

describe('salvataggio del piano', () => {
  test('prima dell\'estrazione: negato', async () => {
    await stJoin();
    await ko(savePlan(dbOf(U.s1), 's1'));
  });
  test('dopo l\'estrazione, prima della pianificazione: ok e aggiornabile', async () => {
    await stDraw();
    await ok(savePlan(dbOf(U.s1), 's1'));
    await ok(savePlan(dbOf(U.s1), 's1', [{ name: 'A' }, { name: 'B' }]));
  });
  test('dopo la pianificazione, turno non finito: ok', async () => {
    await stSchedule();
    await ok(savePlan(dbOf(U.s1), 's1'));
  });
  test('turno finito: negato', async () => {
    const now = Date.now();
    const mk = (a, b) => ({ start: Timestamp.fromMillis(now + a * 3600e3), end: Timestamp.fromMillis(now + b * 3600e3) });
    await seedFull({ shifts: { satA: mk(-6, -1), satB: mk(-1, 5), sunA: mk(24, 30), sunB: mk(30, 36) } });
    await ko(savePlan(dbOf(U.s1), 's1'));
    await ok(savePlan(dbOf(U.s2), 's2')); // satB è in corso
  });
  test('piano di un altro, più di 12 tappe, campi extra: negati', async () => {
    await stDraw();
    await ko(savePlan(dbOf(U.s1), 's2'));
    await ko(savePlan(dbOf(U.s1), 's1', Array.from({ length: 13 }, (_, i) => ({ name: 'T' + i }))));
    await ok(savePlan(dbOf(U.s1), 's1', Array.from({ length: 12 }, (_, i) => ({ name: 'T' + i }))));
    await ko(setDoc(T(dbOf(U.s1), 'plans', 's1'), { stops: [], updatedAt: serverTimestamp(), extra: 1 }));
  });
  test('cancellazione del piano: negata', async () => {
    await stDraw();
    await ok(savePlan(dbOf(U.s1), 's1'));
    await ko(deleteDoc(T(dbOf(U.s1), 'plans', 's1')));
  });
});

describe('alternative (alts/{s})', () => {
  test('prima dell\'estrazione: negato', async () => {
    await stJoin();
    await ko(saveAlts(dbOf(U.s1), 's1'));
  });
  test('il titolare scrive, aggiorna e legge (anche prima della pianificazione)', async () => {
    await stDraw();
    await ok(saveAlts(dbOf(U.s1), 's1'));
    await ok(saveAlts(dbOf(U.s1), 's1', altsOf(3)));
    await ok(saveAlts(dbOf(U.s1), 's1', []));
    const s = await ok(getDoc(T(dbOf(U.s1), 'alts', 's1')));
    assert.deepEqual(s.data().items, []);
  });
  test('il titolare scrive e legge dopo la pianificazione', async () => {
    await stSchedule();
    await ok(saveAlts(dbOf(U.s2), 's2'));
    const s = await ok(getDoc(T(dbOf(U.s2), 'alts', 's2')));
    assert.equal(s.data().items.length, 2);
  });
  test('gli altri membri non leggono prima della rivelazione e leggono dopo', async () => {
    await seedFull(); // satA (s1) iniziato; gli altri turni nel futuro
    await env.withSecurityRulesDisabled(async (c) => { for (const s of SEATS) await setDoc(T(c.firestore(), 'alts', s), { items: altsOf(1), updatedAt: Timestamp.now() }); });
    for (const s of ['s2', 's3', 's4']) await ok(getDoc(T(dbOf(U[s]), 'alts', 's1')));
    await ko(getDoc(T(dbOf(U.s1), 'alts', 's2')));
    await ko(getDoc(T(dbOf(U.s1), 'alts', 's4')));
    await ok(getDoc(T(dbOf(U.s4), 'alts', 's4')));
    await ko(getDoc(T(dbOf('uid-estraneo'), 'alts', 's1')));
  });
  test('voto unanime: rivela le alternative di tutti; 3 voti su 4 no', async () => {
    await seedFull({ votes: { s1: true, s2: true, s3: true, s4: true } });
    await ok(getDoc(T(dbOf(U.s1), 'alts', 's4')));
    await env.clearFirestore();
    await seedFull({ votes: { s1: true, s2: true, s3: true } });
    await ko(getDoc(T(dbOf(U.s1), 'alts', 's4')));
  });
  test('alternative di un altro posto: scrittura negata', async () => {
    await stDraw();
    await ko(saveAlts(dbOf(U.s1), 's2'));
  });
  test('più di 3 alternative: rifiutate; items non lista: rifiutato', async () => {
    await stDraw();
    await ko(saveAlts(dbOf(U.s1), 's1', altsOf(4)));
    await ko(setDoc(T(dbOf(U.s1), 'alts', 's1'), { items: 'x', updatedAt: serverTimestamp() }));
    await ko(setDoc(T(dbOf(U.s1), 'alts', 's1'), { items: { a: 1 }, updatedAt: serverTimestamp() }));
  });
  test('chiavi in più o mancanti, updatedAt non del server: rifiutati', async () => {
    await stDraw();
    await ko(setDoc(T(dbOf(U.s1), 'alts', 's1'), { items: [], updatedAt: serverTimestamp(), extra: 1 }));
    await ko(setDoc(T(dbOf(U.s1), 'alts', 's1'), { items: [] }));
    await ko(setDoc(T(dbOf(U.s1), 'alts', 's1'), { updatedAt: serverTimestamp() }));
    await ko(setDoc(T(dbOf(U.s1), 'alts', 's1'), { items: [], updatedAt: Timestamp.now() }));
  });
  test('list e delete negati', async () => {
    await stDraw();
    await ok(saveAlts(dbOf(U.s1), 's1'));
    await ko(getDocs(collection(dbOf(U.s1), 'trips', code, 'alts')));
    await ko(deleteDoc(T(dbOf(U.s1), 'alts', 's1')));
  });
  test('scrittura dopo la fine del proprio turno: negata (turno in corso: ok)', async () => {
    const now = Date.now();
    const mk = (a, b) => ({ start: Timestamp.fromMillis(now + a * 3600e3), end: Timestamp.fromMillis(now + b * 3600e3) });
    await seedFull({ shifts: { satA: mk(-6, -1), satB: mk(-1, 5), sunA: mk(24, 30), sunB: mk(30, 36) } });
    await ko(saveAlts(dbOf(U.s1), 's1'));
    await ok(saveAlts(dbOf(U.s2), 's2'));
    await ok(saveAlts(dbOf(U.s3), 's3'));
  });
  test('scrivere le alternative non tocca plans né summary', async () => {
    await stDraw();
    await ok(saveAlts(dbOf(U.s1), 's1'));
    let p;
    await env.withSecurityRulesDisabled(async (c) => { p = [(await getDoc(T(c.firestore(), 'plans', 's1'))).exists(), (await getDoc(T(c.firestore(), 'summary', 's1'))).exists()]; });
    assert.deepEqual(p, [false, false]);
  });
});

describe('handoffs', () => {
  test('lo legge solo chi ha il turno B di quel giorno', async () => {
    await stSchedule();
    // s2 = satB, s4 = sunB; s1 = satA, s3 = sunA
    await ok(getDoc(T(dbOf(U.s2), 'handoffs', 'sat')));
    await ko(getDoc(T(dbOf(U.s2), 'handoffs', 'sun')));
    await ok(getDoc(T(dbOf(U.s4), 'handoffs', 'sun')));
    await ko(getDoc(T(dbOf(U.s4), 'handoffs', 'sat')));
    await ko(getDoc(T(dbOf(U.s1), 'handoffs', 'sat')));
    await ko(getDoc(T(dbOf(U.s3), 'handoffs', 'sun')));
    await ko(getDoc(T(dbOf('uid-estraneo'), 'handoffs', 'sat')));
  });
  test('lo aggiorna chi ha il turno A del giorno, non gli altri', async () => {
    await stSchedule();
    const h = { ...handoffsData().sat, label: 'Nuovo', at: serverTimestamp() };
    await ok(setDoc(T(dbOf(U.s1), 'handoffs', 'sat'), h));
    await ko(setDoc(T(dbOf(U.s2), 'handoffs', 'sat'), h));
    await ko(setDoc(T(dbOf(U.s3), 'handoffs', 'sat'), h));
    await ok(setDoc(T(dbOf(U.s3), 'handoffs', 'sun'), h));
  });
  test('aggiornamento malformato: negato', async () => {
    await stSchedule();
    await ko(setDoc(T(dbOf(U.s1), 'handoffs', 'sat'), { ...handoffsData().sat, label: 'x'.repeat(41), at: serverTimestamp() }));
  });
  test('creazione fuori dal batch di pianificazione: negata', async () => {
    await stSummaries();
    await ko(setDoc(T(dbOf(U.s1), 'handoffs', 'sat'), { ...handoffsData().sat, label: 'P', at: serverTimestamp() }));
  });
});

describe('voto', () => {
  test('ognuno vota per sé', async () => {
    await stSchedule();
    for (const s of SEATS) await ok(vote(dbOf(U[s]), s));
    assert.equal(Object.keys((await getDoc(T(dbOf(U.s1)))).data().votes).length, 4);
  });
  test('votare per un altro, o false, o modificare altri campi: negato', async () => {
    await stSchedule();
    await ko(vote(dbOf(U.s1), 's2'));
    await ko(updateDoc(T(dbOf(U.s1)), { 'votes.s1': false }));
    await ko(updateDoc(T(dbOf(U.s1)), { names: ['a', 'b', 'c', 'd'] }));
    await ko(vote(dbOf('uid-estraneo'), 's1'));
  });
  test('il voto unanime rivela i piani (flusso reale)', async () => {
    await stSchedule();
    await savePlanOk();
    await ko(getDoc(T(dbOf(U.s1), 'plans', 's4')));
    for (const s of SEATS) await ok(vote(dbOf(U[s]), s));
    await ok(getDoc(T(dbOf(U.s1), 'plans', 's4')));
    await ok(getDoc(T(dbOf(U.s1), 'slot', 's4')));
    await ok(getDoc(T(dbOf(U.s1), 'assign', 's4')));
  });
});
async function savePlanOk() { await ok(savePlan(dbOf(U.s4), 's4')); }

describe('usage', () => {
  test('contatore fino al limite (80), l\'81 negato', async () => {
    await stJoin();
    const db = dbOf(U.s1);
    for (let i = 1; i <= 80; i++) assert.equal(await ok(bump(db, 's1')), i);
    await ko(setDoc(T(db, 'usage', 's1'), { n: 81 }));
    await ko(updateDoc(T(db, 'usage', 's1'), { n: 81 }));
  });
  test('saltare di più di uno, partire da n diverso da 1, usage altrui: negato', async () => {
    await stJoin();
    await ko(setDoc(T(dbOf(U.s1), 'usage', 's1'), { n: 5 }));
    await ok(setDoc(T(dbOf(U.s1), 'usage', 's1'), { n: 1 }));
    await ko(updateDoc(T(dbOf(U.s1), 'usage', 's1'), { n: 5 }));
    await ko(setDoc(T(dbOf(U.s2), 'usage', 's1'), { n: 1 }));
    await ko(getDoc(T(dbOf(U.s2), 'usage', 's1')));
    await ok(getDoc(T(dbOf(U.s1), 'usage', 's1')));
  });
});

describe('pasti', () => {
  // seedFull: satA in corso (aperto), satB 1-5 ore nel futuro, sunA e sunB più avanti
  const AUTH = { 'sat-pranzo': 's1', 'sat-cena': 's2', 'sun-pranzo': 's3', 'sun-cena': 's4' };
  const seedMeal = (id, votes = {}) => env.withSecurityRulesDisabled((ctx) =>
    setDoc(T(ctx.firestore(), 'meals', id), { options: OPTS(), votes, at: Timestamp.now() }));
  test('l\'autore crea e riscrive prima della fine del suo turno', async () => {
    await seedFull();
    for (const id of MEAL_IDS) await ok(saveMeal(dbOf(U[AUTH[id]]), id));
    await ok(saveMeal(dbOf(U.s1), 'sat-pranzo', [OPT('A'), OPT('B'), { ...OPT('C'), note: 'buono' }]));
  });
  test('prima dell\'apertura (stadio con orari reali futuri): autore ok, non autore no', async () => {
    await stSchedule();
    await ok(saveMeal(dbOf(U.s1), 'sat-pranzo'));
    await ko(saveMeal(dbOf(U.s2), 'sat-pranzo'));
  });
  test('non autore non crea; estraneo non crea', async () => {
    await seedFull();
    await ko(saveMeal(dbOf(U.s2), 'sat-pranzo'));
    await ko(saveMeal(dbOf(U.s1), 'sat-cena'));
    await ko(saveMeal(dbOf('uid-estraneo'), 'sat-pranzo'));
  });
  test('gli altri non leggono prima delle 09:00 del giorno, l\'autore sì', async () => {
    const now = Date.now();
    const mk = (a, b) => ({ start: Timestamp.fromMillis(now + a * 3600e3), end: Timestamp.fromMillis(now + b * 3600e3) });
    await seedFull({ shifts: { satA: mk(1, 5), satB: mk(6, 10), sunA: mk(24, 30), sunB: mk(30, 36) } });
    await seedMeal('sat-pranzo'); await seedMeal('sat-cena');
    await ok(getDoc(T(dbOf(U.s1), 'meals', 'sat-pranzo')));
    await ko(getDoc(T(dbOf(U.s2), 'meals', 'sat-pranzo')));
    await ko(getDoc(T(dbOf(U.s1), 'meals', 'sat-cena')));
    await ok(getDoc(T(dbOf(U.s2), 'meals', 'sat-cena')));
  });
  test('gli altri leggono dopo l\'inizio del turno A del giorno (sabato: anche la cena); domenica ancora no', async () => {
    await seedFull();
    await seedMeal('sat-pranzo'); await seedMeal('sat-cena'); await seedMeal('sun-pranzo');
    for (const s of ['s2', 's3', 's4']) await ok(getDoc(T(dbOf(U[s]), 'meals', 'sat-pranzo')));
    await ok(getDoc(T(dbOf(U.s1), 'meals', 'sat-cena')));
    await ko(getDoc(T(dbOf(U.s1), 'meals', 'sun-pranzo')));
    await ko(getDoc(T(dbOf('uid-estraneo'), 'meals', 'sat-pranzo')));
  });
  test('con i 4 voti "rivela tutto" si leggono anche prima', async () => {
    await seedFull({ votes: { s1: true, s2: true, s3: true, s4: true } });
    await seedMeal('sun-pranzo');
    await ok(getDoc(T(dbOf(U.s1), 'meals', 'sun-pranzo')));
  });
  test('voto: solo sulla propria chiave, con indice valido, a pasto visibile', async () => {
    await seedFull();
    await seedMeal('sat-pranzo');
    await ok(voteMeal(dbOf(U.s2), 'sat-pranzo', 's2', 1));
    await ok(voteMeal(dbOf(U.s2), 'sat-pranzo', 's2', 0)); // si può cambiare
    await ok(voteMeal(dbOf(U.s1), 'sat-pranzo', 's1', 0));
    await ko(voteMeal(dbOf(U.s2), 'sat-pranzo', 's3', 0)); // chiave altrui
    await ko(voteMeal(dbOf(U.s2), 'sat-pranzo', 's2', 2)); // oltre le opzioni (sono 2)
    await ko(voteMeal(dbOf(U.s2), 'sat-pranzo', 's2', -1));
    await ko(voteMeal(dbOf(U.s2), 'sat-pranzo', 's2', true));
    await ko(voteMeal(dbOf(U.s2), 'sat-pranzo', 's2', 0.5));
    await ko(voteMeal(dbOf('uid-estraneo'), 'sat-pranzo', 's2', 0));
    await ko(updateDoc(T(dbOf(U.s2), 'meals', 'sat-pranzo'), { options: [OPT('x'), OPT('y')] }));
  });
  test('niente voto prima dell\'apertura', async () => {
    await seedFull();
    await seedMeal('sun-pranzo');
    await ko(voteMeal(dbOf(U.s2), 'sun-pranzo', 's2', 0));
    await seedFull({ votes: { s1: true, s2: true, s3: true, s4: true } });
    await seedMeal('sun-pranzo');
    await ok(voteMeal(dbOf(U.s2), 'sun-pranzo', 's2', 0));
  });
  test('modifica dell\'autore senza azzerare i voti: negata; azzerandoli: ok', async () => {
    await seedFull();
    await seedMeal('sat-pranzo', { s2: 0 });
    await ko(setDoc(T(dbOf(U.s1), 'meals', 'sat-pranzo'), { options: [OPT('Nuova'), OPT('Bar')], votes: { s2: 0 }, at: serverTimestamp() }));
    await ko(updateDoc(T(dbOf(U.s1), 'meals', 'sat-pranzo'), { options: [OPT('Nuova'), OPT('Bar')] }));
    await ok(saveMeal(dbOf(U.s1), 'sat-pranzo', [OPT('Nuova'), OPT('Bar')]));
    assert.deepEqual((await getDoc(T(dbOf(U.s1), 'meals', 'sat-pranzo'))).data().votes, {});
  });
  test('l\'autore non scrive dopo la fine del suo turno', async () => {
    const now = Date.now();
    const mk = (a, b) => ({ start: Timestamp.fromMillis(now + a * 3600e3), end: Timestamp.fromMillis(now + b * 3600e3) });
    await seedFull({ shifts: { satA: mk(-6, -1), satB: mk(-1, 5), sunA: mk(24, 30), sunB: mk(30, 36) } });
    await ko(saveMeal(dbOf(U.s1), 'sat-pranzo'));
    await ok(saveMeal(dbOf(U.s2), 'sat-cena')); // satB è in corso
  });
  test('list e delete negati', async () => {
    await seedFull();
    await seedMeal('sat-pranzo');
    await ko(getDocs(collection(dbOf(U.s1), 'trips', code, 'meals')));
    await ko(deleteDoc(T(dbOf(U.s1), 'meals', 'sat-pranzo')));
  });
  test('opzioni non valide rifiutate', async () => {
    await seedFull();
    const db = dbOf(U.s1);
    await ko(saveMeal(db, 'sat-pranzo', [OPT('Solo uno')]));
    await ko(saveMeal(db, 'sat-pranzo', [OPT('1'), OPT('2'), OPT('3'), OPT('4')]));
    await ko(saveMeal(db, 'sat-pranzo', [OPT('1'), OPT('')]));
    await ko(saveMeal(db, 'sat-pranzo', [OPT('1'), OPT('x'.repeat(61))]));
    await ko(saveMeal(db, 'sat-pranzo', [OPT('1'), OPT('2', 45, 19.8)]));
    await ko(saveMeal(db, 'sat-pranzo', [OPT('1'), { ...OPT('2'), extra: 1 }]));
    await ko(saveMeal(db, 'sat-pranzo', [OPT('1'), { ...OPT('2'), note: 'x'.repeat(161) }]));
    await ko(saveMeal(db, 'sat-pranzo', [OPT('1'), { name: '2', lat: 41.3 }]));
    await ko(setDoc(T(db, 'meals', 'sat-pranzo'), { options: OPTS(), votes: {}, at: serverTimestamp(), extra: 1 }));
    await ko(setDoc(T(db, 'meals', 'sat-pranzo'), { options: OPTS(), votes: {} }));
  });
  test('id sconosciuto negato', async () => {
    await seedFull();
    await ko(saveMeal(dbOf(U.s1), 'sat-colazione'));
    await ko(getDoc(T(dbOf(U.s1), 'meals', 'sat-colazione')));
  });
});

describe('chats con l\'AI: private', () => {
  const MSGS = (n = 2) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'model' : 'user', text: 'ciao ' + i }));
  const saveChat = (db, seat, messages = MSGS()) => setDoc(T(db, 'chats', seat), { messages, at: serverTimestamp() });
  test('il titolare scrive, aggiorna e rilegge la propria chat', async () => {
    await stDraw();
    await ok(saveChat(dbOf(U.s1), 's1'));
    await ok(saveChat(dbOf(U.s1), 's1', MSGS(6)));
    const d = await ok(getDoc(T(dbOf(U.s1), 'chats', 's1')));
    assert.equal(d.data().messages.length, 6);
  });
  test('gli altri membri non leggono né scrivono la chat altrui', async () => {
    await stDraw();
    await ok(saveChat(dbOf(U.s1), 's1'));
    for (const s of ['s2', 's3', 's4']) {
      await ko(getDoc(T(dbOf(U[s]), 'chats', 's1')));
      await ko(saveChat(dbOf(U[s]), 's1'));
    }
  });
  test('chi non è membro, o non è autenticato, non accede', async () => {
    await stDraw();
    await ok(saveChat(dbOf(U.s1), 's1'));
    await ko(getDoc(T(dbOf('uid-estraneo'), 'chats', 's1')));
    await ko(saveChat(dbOf('uid-estraneo'), 's1'));
    await ko(getDoc(T(anon(), 'chats', 's1')));
    await ko(saveChat(anon(), 's1'));
  });
  test('list e delete negati', async () => {
    await stDraw();
    await ok(saveChat(dbOf(U.s1), 's1'));
    await ko(getDocs(collection(dbOf(U.s1), 'trips', code, 'chats')));
    await ko(deleteDoc(T(dbOf(U.s1), 'chats', 's1')));
  });
  test('più di 60 messaggi, chiavi in più, at falso o messaggi non lista: rifiutati', async () => {
    await stDraw();
    const db = dbOf(U.s1);
    await ok(saveChat(db, 's1', MSGS(60)));
    await ko(saveChat(db, 's1', MSGS(61)));
    await ko(setDoc(T(db, 'chats', 's1'), { messages: MSGS(), at: serverTimestamp(), extra: 1 }));
    await ko(setDoc(T(db, 'chats', 's1'), { messages: MSGS() }));
    await ko(setDoc(T(db, 'chats', 's1'), { messages: MSGS(), at: Timestamp.fromMillis(1000) }));
    await ko(setDoc(T(db, 'chats', 's1'), { messages: 'testo', at: serverTimestamp() }));
  });
});


// ---------- costo delle tappe e scambio dei turni ----------
// Orari fissati a mano con satA nel futuro (le regole controllano request.time contro l'inizio del sabato A)
function futureShifts() {
  const now = Date.now();
  const hr = 3600 * 1000;
  const mk = (a, b) => ({ start: Timestamp.fromMillis(now + a * hr), end: Timestamp.fromMillis(now + b * hr) });
  return { satA: mk(2, 6), satB: mk(7, 11), sunA: mk(26, 30), sunB: mk(31, 35) };
}
const newBasis = () => basisData({ s1: { durMin: 230 } }); // una fotografia diversa da quella dei turni attuali
const PROP = '4';
const proposalData = (basis = newBasis(), extra = {}) => ({ basis, gain: 45, driveSaved: 10, overSaved: -5, votes: [], at: serverTimestamp(), ...extra });
const propose = (db, p = proposalData()) => setDoc(T(db, 'reschedule', 'proposal'), p);
const swapVote = (db, seat, on = true) => updateDoc(T(db, 'reschedule', 'proposal'), { votes: on ? arrayUnion(seat) : arrayRemove(seat) });
const NEW_SLOT = { s1: 'satB', s2: 'satA', s3: 'sunA', s4: 'sunB' };
// applySwap: nuovi turni, nuova fotografia e proposta applicata in un batch (come store-firebase.js)
function applySwap(db, { slots = NEW_SLOT, basis = newBasis(), applied = true, handoffs = null } = {}) {
  const b = writeBatch(db);
  if (handoffs) for (const day of ['sat', 'sun']) b.set(T(db, 'handoffs', day), { ...handoffs[day], label: 'Nuovo', at: serverTimestamp() });
  for (const s of SEATS) b.update(T(db, 'slot', s), { shift: slots[s] });
  b.update(T(db, 'schedule', 'result'), { basis });
  b.update(T(db, 'reschedule', 'proposal'), { applied });
  return b.commit();
}
const ALL = ['s1', 's2', 's3', 's4'];

describe('costo delle tappe', () => {
  test('summary con costEur intero 0-6000: accettato; senza costEur (vecchi riassunti): accettato', async () => {
    await stDraw();
    await ok(saveSummary(dbOf(U.s1), 's1', { ...summaryOf('s1'), costEur: 35 }));
    await ok(saveSummary(dbOf(U.s2), 's2', { ...summaryOf('s2'), costEur: 0 }));
    await ok(saveSummary(dbOf(U.s3), 's3', { ...summaryOf('s3'), costEur: 6000 }));
    await ok(saveSummary(dbOf(U.s4), 's4'));
  });
  test('summary con costEur negativo, decimale, testo o oltre 6000: negato', async () => {
    await stDraw();
    for (const bad of [-1, 12.5, '10', 6001, null]) await ko(saveSummary(dbOf(U.s1), 's1', { ...summaryOf('s1'), costEur: bad }));
  });
  test('tappe con cost in plans e alts: salvate (la validazione fine è del client)', async () => {
    await stDraw();
    await ok(savePlan(dbOf(U.s1), 's1', [{ name: 'Kruja', lat: 41.5, lng: 19.8, dur: 60, cost: 8 }]));
    await ok(saveAlts(dbOf(U.s1), 's1', [{ title: 'Se piove', stops: [{ name: 'Museo', dur: 60, cost: 12 }] }]));
  });
});

describe('schedule/result con la fotografia (basis)', () => {
  test('creazione con basis valida: accettata; senza basis (vecchio client): accettata', async () => {
    await stSummaries();
    await ok(writeSchedule(dbOf(U.s1)));
    await env.clearFirestore();
    await stSummaries();
    await ok(writeSchedule(dbOf(U.s1), undefined, undefined, null));
  });
  test('basis malformata: negata', async () => {
    await stSummaries();
    const b = basisData();
    await ko(writeSchedule(dbOf(U.s1), undefined, undefined, { s1: b.s1, s2: b.s2, s3: b.s3 })); // manca un posto
    await ko(writeSchedule(dbOf(U.s1), undefined, undefined, { ...b, s4: { ...b.s4, durMin: 235 } })); // durata non a 10
    await ko(writeSchedule(dbOf(U.s1), undefined, undefined, { ...b, s4: { ...b.s4, costEur: 5 } })); // campo extra
    await ko(writeSchedule(dbOf(U.s1), undefined, undefined, { ...b, s4: { ...b.s4, startCell: { lat: 1, lng: 1 } } }));
    await ko(writeSchedule(dbOf(U.s1), undefined, undefined, { ...b, s5: b.s1 }));
  });
  test('basis modificata fuori da uno scambio approvato: negata', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData() });
    await ko(updateDoc(T(dbOf(U.s1), 'schedule', 'result'), { basis: newBasis() }));
  });
});

describe('proposta di scambio dei turni (reschedule/proposal)', () => {
  test('crea la proposta un membro dopo la pianificazione e prima del sabato A; la leggono i membri, non gli estranei', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData() });
    await ok(propose(dbOf(U.s3)));
    await ok(getDoc(T(dbOf(U.s1), 'reschedule', 'proposal')));
    await ko(getDoc(T(dbOf('uid-estraneo'), 'reschedule', 'proposal')));
    await ko(propose(dbOf('uid-estraneo'), proposalData(basisData({ s2: { durMin: 220 } }))));
  });
  test('proposta con voti già dentro, campi extra, basis malformata o senza at: negata', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData() });
    await ko(propose(dbOf(U.s1), proposalData(undefined, { votes: ['s1'] })));
    await ko(propose(dbOf(U.s1), proposalData(undefined, { applied: true })));
    await ko(propose(dbOf(U.s1), proposalData({ s1: coreOf('s1') })));
    await ko(propose(dbOf(U.s1), proposalData(undefined, { gain: 'tanto' })));
    await ko(propose(dbOf(U.s1), { ...proposalData(), at: Timestamp.now() }));
  });
  test('prima della pianificazione o dopo l\'inizio del sabato A: negata', async () => {
    await seedFull({ shifts: futureShifts(), noSlots: true });
    await ko(propose(dbOf(U.s1)));
    await env.clearFirestore();
    await seedFull({ basis: basisData() }); // satA è già iniziato
    await ko(propose(dbOf(U.s1)));
  });
  test('ognuno aggiunge e toglie solo il proprio posto', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData(), proposal: { basis: newBasis(), votes: ['s2'] } });
    await ok(swapVote(dbOf(U.s1), 's1'));
    await ko(swapVote(dbOf(U.s1), 's3')); // il voto di un altro posto
    await ko(updateDoc(T(dbOf(U.s1), 'reschedule', 'proposal'), { votes: ['s1', 's2', 's3'] })); // due posti alla volta
    await ko(updateDoc(T(dbOf(U.s1), 'reschedule', 'proposal'), { votes: ['s1', 's1', 's2'] })); // doppione
    await ko(swapVote(dbOf(U.s1), 's2', false)); // togliere il voto di un altro
    await ok(swapVote(dbOf(U.s1), 's1', false));
    await ko(swapVote(dbOf('uid-estraneo'), 's1'));
    await ko(updateDoc(T(dbOf(U.s1), 'reschedule', 'proposal'), { votes: ['s1', 's2'], gain: 999 })); // altri campi con il voto
  });
  test('dopo la scadenza o a proposta applicata il voto è negato', async () => {
    await seedFull({ basis: basisData(), proposal: { basis: newBasis(), votes: [] } }); // satA già iniziato
    await ko(swapVote(dbOf(U.s1), 's1'));
    await env.clearFirestore();
    await seedFull({ shifts: futureShifts(), basis: basisData(), proposal: { basis: newBasis(), votes: ['s2'], applied: true } });
    await ko(swapVote(dbOf(U.s1), 's1'));
  });
  test('sostituzione di una proposta superata: nuova basis e voti azzerati; con la stessa basis negata', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData(), proposal: { basis: newBasis(), votes: ['s1', 's2'] } });
    await ko(propose(dbOf(U.s3), proposalData(newBasis()))); // stessa fotografia: non si azzerano i voti
    await ko(propose(dbOf(U.s3), proposalData(basisData({ s3: { durMin: 210 } }), { votes: ['s1'] }))); // voti non azzerati
    await ok(propose(dbOf(U.s3), proposalData(basisData({ s3: { durMin: 210 } }))));
    await ok(swapVote(dbOf(U.s4), 's4'));
  });
  test('una proposta già applicata si sostituisce con una nuova basis', async () => {
    await seedFull({ shifts: futureShifts(), basis: newBasis(), proposal: { basis: newBasis(), votes: ALL, applied: true } });
    await ok(propose(dbOf(U.s2), proposalData(basisData({ s4: { durMin: 220 } }))));
  });
  test('proposta: delete negata', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData(), proposal: { basis: newBasis(), votes: [] } });
    await ko(deleteDoc(T(dbOf(U.s1), 'reschedule', 'proposal')));
  });
});

describe('scambio dei turni: slot e schedule/result', () => {
  const seedVoted = (votes = ALL, extra = {}) => seedFull({ shifts: futureShifts(), basis: basisData(), proposal: { basis: newBasis(), votes, ...extra } });
  test('con 4 voti e prima del sabato A: il batch aggiorna 4 slot, basis e applied', async () => {
    await seedVoted();
    await ok(applySwap(dbOf(U.s4)));
    const d = dbOf(U.s2);
    assert.equal((await getDoc(T(d, 'slot', 's2'))).data().shift, 'satA');
    assert.equal((await getDoc(T(dbOf(U.s1), 'reschedule', 'proposal'))).data().applied, true);
  });
  test('con 3 voti: negato', async () => {
    await seedVoted(['s1', 's2', 's3']);
    await ko(applySwap(dbOf(U.s1)));
  });
  test('dopo l\'inizio del sabato A: negato anche con 4 voti', async () => {
    await seedFull({ basis: basisData(), proposal: { basis: newBasis(), votes: ALL } });
    await ko(applySwap(dbOf(U.s1)));
  });
  test('slot cambiati senza il batch completo (senza proposta applicata, o solo uno slot): negato', async () => {
    await seedVoted();
    const db = dbOf(U.s1);
    await ko(updateDoc(T(db, 'slot', 's1'), { shift: 'sunB' }));
    const b = writeBatch(db);
    for (const s of SEATS) b.update(T(db, 'slot', s), { shift: NEW_SLOT[s] });
    await ko(b.commit()); // manca applied sulla proposta
    await ko(applySwap(db, { applied: false }));
  });
  test('turni che non sono una permutazione, o basis diversa dalla proposta: negato', async () => {
    await seedVoted();
    await ko(applySwap(dbOf(U.s1), { slots: { s1: 'satA', s2: 'satA', s3: 'sunA', s4: 'sunB' } }));
    await ko(applySwap(dbOf(U.s1), { basis: basisData({ s2: { durMin: 220 } }) }));
    await ko(applySwap(dbOf('uid-estraneo')));
  });
  test('proposta già applicata: un secondo batch è negato', async () => {
    await seedVoted();
    await ok(applySwap(dbOf(U.s1)));
    await ko(applySwap(dbOf(U.s2)));
  });
  test('dopo lo scambio il turno nuovo resta privato finché il turno non è sbloccato a voto', async () => {
    await seedVoted();
    await ok(applySwap(dbOf(U.s1)));
    await ko(getDoc(T(dbOf(U.s1), 'slot', 's2'))); // il turno non è sbloccato: nessuno legge il turno altrui
    await ok(getDoc(T(dbOf(U.s2), 'slot', 's2')));
  });
  test('il nuovo A del sabato aggiorna il passaggio di consegne, il nuovo B non può', async () => {
    await seedVoted();
    await ok(applySwap(dbOf(U.s1))); // s2 ora ha satA, s1 satB
    const h = { ...handoffsData().sat, label: 'Prova 2', at: serverTimestamp() };
    await ok(setDoc(T(dbOf(U.s2), 'handoffs', 'sat'), h));
    await ko(setDoc(T(dbOf(U.s1), 'handoffs', 'sat'), h));
    await ok(getDoc(T(dbOf(U.s1), 'handoffs', 'sat')));
    await ko(getDoc(T(dbOf(U.s2), 'handoffs', 'sat')));
  });
  test('il batch che applica lo scambio riscrive anche i due passaggi di consegne', async () => {
    await seedVoted();
    await ok(applySwap(dbOf(U.s4), { handoffs: handoffsData() }));
    assert.equal((await getDoc(T(dbOf(U.s1), 'handoffs', 'sat'))).data().label, 'Nuovo'); // s1 ha ora il turno B del sabato
  });
  test('passaggi di consegne scritti nel batch ma non validi, o senza scambio applicato: negato', async () => {
    await seedVoted();
    const h = handoffsData();
    await ko(applySwap(dbOf(U.s4), { handoffs: { ...h, sat: { ...h.sat, km: 23 } } }));
    const db = dbOf(U.s4); // da solo (nessuno scambio nello stesso batch)
    await ko(setDoc(T(db, 'handoffs', 'sat'), { ...h.sat, label: 'x', at: serverTimestamp() }));
  });
  test('passaggi di consegne con 3 voti: negato', async () => {
    await seedVoted(['s1', 's2', 's3']);
    await ko(applySwap(dbOf(U.s4), { handoffs: handoffsData() }));
  });
});

// ---------- sblocco a voto (trips/{t}.unlock) ----------
const voteUnlock = (db, seat, shift, on = true) => updateDoc(T(db), { [`unlock.${shift}`]: on ? arrayUnion(seat) : arrayRemove(seat) });
const readPlanOf = (uid, owner) => getDoc(T(dbOf(uid), 'plans', owner));

describe('sblocco dei turni a voto', () => {
  test('nessuno sblocco a orario: con satA già iniziato e unlock vuoto gli altri non leggono', async () => {
    await seedFull({ unlock: {} }); // satA iniziato, nessun voto di sblocco
    await ok(readPlanOf(U.s1, 's1'));
    for (const u of [U.s2, U.s3, U.s4]) { await ko(readPlanOf(u, 's1')); await ko(getDoc(T(dbOf(u), 'slot', 's1'))); await ko(getDoc(T(dbOf(u), 'assign', 's1'))); await ko(getDoc(T(dbOf(u), 'alts', 's1'))); }
  });
  test('con 2 persone diverse il turno si apre (piano, slot, fetta, alternative), gli altri turni restano chiusi', async () => {
    await seedFull({ unlock: {} });
    await env.withSecurityRulesDisabled(async (c) => { await setDoc(T(c.firestore(), 'alts', 's1'), { items: altsOf(1), updatedAt: Timestamp.now() }); });
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await ko(readPlanOf(U.s3, 's1')); // 1 voto non basta
    await ok(voteUnlock(dbOf(U.s1), 's1', 'satA')); // anche il titolare può votare
    for (const u of [U.s2, U.s3, U.s4]) { await ok(readPlanOf(u, 's1')); await ok(getDoc(T(dbOf(u), 'slot', 's1'))); await ok(getDoc(T(dbOf(u), 'assign', 's1'))); await ok(getDoc(T(dbOf(u), 'alts', 's1'))); }
    await ko(readPlanOf(U.s1, 's2')); // satB ancora chiuso
  });
  test('il voto vale una volta: la stessa persona due volte non apre il turno', async () => {
    await seedFull({ unlock: {} });
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await ko(readPlanOf(U.s3, 's1'));
    await ko(updateDoc(T(dbOf(U.s2)), { 'unlock.satA': ['s2', 's2'] }));
  });
  test('ognuno tocca solo il proprio posto; chiavi sconosciute, campi extra e altri campi del viaggio: negati', async () => {
    await seedFull({ unlock: {} });
    await ko(voteUnlock(dbOf(U.s2), 's3', 'satA')); // il posto di un altro
    await ko(updateDoc(T(dbOf(U.s2)), { 'unlock.satA': ['s2', 's3'] }));
    await ko(updateDoc(T(dbOf(U.s2)), { 'unlock.altro': arrayUnion('s2') }));
    await ko(updateDoc(T(dbOf(U.s2)), { 'unlock.satA': arrayUnion('s2'), names: ['a', 'b', 'c', 'd'] }));
    await ko(updateDoc(T(dbOf(U.s2)), { unlock: 'si' }));
    await ko(voteUnlock(dbOf('uid-estraneo'), 's2', 'satA'));
    await ok(voteUnlock(dbOf(U.s2), 's2', 'sunB'));
  });
  test('sotto i 2 voti il proprio voto si ritira; da 2 in poi no, e non si toglie il voto altrui', async () => {
    await seedFull({ unlock: {} });
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA', false)); // ritirato
    await ok(voteUnlock(dbOf(U.s3), 's3', 'satB'));
    await ko(voteUnlock(dbOf(U.s2), 's3', 'satB', false)); // ma non quello di un altro
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await ok(voteUnlock(dbOf(U.s3), 's3', 'satA'));
    await ko(voteUnlock(dbOf(U.s2), 's2', 'satA', false)); // 2 voti: definitivo
    await ko(voteUnlock(dbOf(U.s3), 's3', 'satA', false));
    await ko(updateDoc(T(dbOf(U.s2)), { 'unlock.satA': [] }));
    await ok(voteUnlock(dbOf(U.s4), 's4', 'satA')); // un terzo voto si può dare
  });
  test('documento del viaggio vecchio (senza unlock): si legge come vuoto e il primo voto lo crea', async () => {
    await seedFull({ shifts: futureShifts() }); // nessun campo unlock
    const t = await ok(getDoc(T(dbOf(U.s1))));
    assert.equal(t.data().unlock, undefined);
    await ko(readPlanOf(U.s2, 's1'));
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await ok(voteUnlock(dbOf(U.s3), 's3', 'satA'));
    await ok(readPlanOf(U.s4, 's1'));
  });
  test('prima dell\'assegnazione dei turni il voto di sblocco è negato', async () => {
    await stDraw();
    await ko(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await env.clearFirestore();
    await stSchedule();
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
  });
  test('rivela tutto: 4 voti aprono tutto anche senza unlock; con 3 no; il voto "rivela tutto" resta valido', async () => {
    await seedFull({ shifts: futureShifts(), votes: { s1: true, s2: true, s3: true } });
    await ko(readPlanOf(U.s1, 's4'));
    await ok(vote(dbOf(U.s4), 's4'));
    await ok(readPlanOf(U.s1, 's4'));
  });
  test('pasti: si leggono con la mattina del giorno sbloccata, non a orario, e il voto segue lo sblocco', async () => {
    await seedFull({ unlock: {} }); // satA iniziato ma non sbloccato
    await env.withSecurityRulesDisabled(async (c) => { await setDoc(T(c.firestore(), 'meals', 'sat-pranzo'), { options: OPTS(), votes: {}, at: Timestamp.now() }); });
    await ok(getDoc(T(dbOf(U.s1), 'meals', 'sat-pranzo'))); // l'autore (satA)
    await ko(getDoc(T(dbOf(U.s3), 'meals', 'sat-pranzo')));
    await ko(voteMeal(dbOf(U.s3), 'sat-pranzo', 's3', 0));
    await ok(voteUnlock(dbOf(U.s3), 's3', 'satB')); await ok(voteUnlock(dbOf(U.s4), 's4', 'satB')); // il pomeriggio non apre i pasti
    await ko(getDoc(T(dbOf(U.s3), 'meals', 'sat-pranzo')));
    await ok(voteUnlock(dbOf(U.s3), 's3', 'satA')); await ok(voteUnlock(dbOf(U.s4), 's4', 'satA'));
    await ok(getDoc(T(dbOf(U.s3), 'meals', 'sat-pranzo')));
    await ok(getDoc(T(dbOf(U.s3), 'meals', 'sat-cena'))); // la cena segue la mattina
    await ok(voteMeal(dbOf(U.s3), 'sat-pranzo', 's3', 0));
    await ko(getDoc(T(dbOf(U.s4), 'meals', 'sun-pranzo'))); // domenica apre con la mattina di domenica
  });
  test('scambio dei turni: con un turno davvero sbloccato (2 voti) il batch che lo applica è negato; senza sblocco passa', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData(), unlock: { satB: ['s3', 's4'] }, proposal: { basis: newBasis(), votes: ALL } });
    await ko(applySwap(dbOf(U.s1)));
    await env.clearFirestore();
    await seedFull({ shifts: futureShifts(), basis: basisData(), unlock: { satB: ['s3'] }, proposal: { basis: newBasis(), votes: ALL } }); // un solo voto non blocca
    await ok(applySwap(dbOf(U.s1)));
    await env.clearFirestore();
    await seedFull({ shifts: futureShifts(), basis: basisData(), unlock: { satB: [] }, proposal: { basis: newBasis(), votes: ALL } }); // voto ritirato: lista vuota
    await ok(applySwap(dbOf(U.s1)));
  });
});

// ---------- manualOrder e dati nel formato attuale ----------
describe('piani, riassunti e alternative nel formato attuale restano salvabili', () => {
  test('piano senza manualOrder (formato di prima) e con manualOrder: true; false o altri valori negati', async () => {
    await stDraw();
    await ok(savePlan(dbOf(U.s1), 's1'));
    await ok(setDoc(T(dbOf(U.s1), 'plans', 's1'), { stops: [{ name: 'A', lat: 41.3, lng: 19.8, dur: 60, tag: '', note: '', check: 'dentro' }], manualOrder: true, updatedAt: serverTimestamp() }));
    const s = await ok(getDoc(T(dbOf(U.s1), 'plans', 's1')));
    assert.equal(s.data().manualOrder, true);
    await ko(setDoc(T(dbOf(U.s1), 'plans', 's1'), { stops: [], manualOrder: false, updatedAt: serverTimestamp() }));
    await ko(setDoc(T(dbOf(U.s1), 'plans', 's1'), { stops: [], manualOrder: 'x', updatedAt: serverTimestamp() }));
    await ko(setDoc(T(dbOf(U.s1), 'plans', 's1'), { stops: [], manual: true, updatedAt: serverTimestamp() }));
    await ok(savePlan(dbOf(U.s1), 's1')); // di nuovo senza il campo: torna automatico
    const s2 = await ok(getDoc(T(dbOf(U.s1), 'plans', 's1')));
    assert.equal(s2.data().manualOrder, undefined);
  });
  test('piano esistente (scritto prima, senza il campo) si riscrive e si rilegge; riassunto e alternativa come prima', async () => {
    await seedFull({ shifts: futureShifts(), basis: basisData() });
    const s = await ok(getDoc(T(dbOf(U.s1), 'plans', 's1')));
    assert.equal(s.data().manualOrder, undefined);
    await ok(savePlan(dbOf(U.s1), 's1', [{ name: 'X' }, { name: 'Y' }]));
    await ok(saveSummary(dbOf(U.s1), 's1'));
    await ok(saveAlts(dbOf(U.s1), 's1', altsOf(1)));
    await ok(setDoc(T(dbOf(U.s1), 'alts', 's1'), { items: [{ ...altsOf(1)[0], manualOrder: true }], updatedAt: serverTimestamp() }));
  });
  test('chat di prima: si salva ancora', async () => {
    await stDraw();
    await ok(setDoc(T(dbOf(U.s1), 'chats', 's1'), { messages: [{ role: 'user', text: 'ciao' }], at: serverTimestamp() }));
  });
});

// ---------- giornata a Tirana (tirana/{id}) ----------
const placeData = (seat, extra = {}) => ({ name: 'Bunk\'Art', lat: 41.33, lng: 19.83, dur: 60, by: seat, picked: false, at: serverTimestamp(), ...extra });
const savePlace = (db, seat, id = 'p1', extra = {}) => setDoc(T(db, 'tirana', id), placeData(seat, extra));
const pick = (db, id, on = true) => updateDoc(T(db, 'tirana', id), { picked: on });

describe('giornata a Tirana (tirana/{id})', () => {
  test('crea un membro a proprio nome; costo e nota facoltativi; lo leggono tutti i membri, non gli estranei', async () => {
    await stJoin();
    await ok(savePlace(dbOf(U.s1), 's1', 'p1'));
    await ok(savePlace(dbOf(U.s2), 's2', 'p2', { cost: 10, note: 'Da vedere' }));
    for (const u of [U.s1, U.s3, U.s4]) { await ok(getDoc(T(dbOf(u), 'tirana', 'p1'))); await ok(getDoc(T(dbOf(u), 'tirana', 'p2'))); }
    await ok(getDocs(collection(dbOf(U.s3), 'trips', code, 'tirana')));
    await ko(getDoc(T(dbOf('uid-estraneo'), 'tirana', 'p1')));
    await ko(savePlace(dbOf('uid-estraneo'), 's1', 'p9'));
  });
  test('dati non validi o a nome di un altro: negati', async () => {
    await stJoin();
    await ko(savePlace(dbOf(U.s1), 's2', 'a')); // by di un altro
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { cost: 501 }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { cost: 2.5 }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { dur: 4 }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { dur: 481 }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { name: '' }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { name: 'x'.repeat(81) }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { note: 'x'.repeat(161) }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { lat: 42.5 })); // fuori Tirana
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { lng: 18 }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { picked: 'si' }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { extra: 1 }));
    await ko(savePlace(dbOf(U.s1), 's1', 'a', { at: Timestamp.now() })); // at non del server
    await ko(savePlace(dbOf(U.s1), 's1', 'id non valido!'));
    const noBy = placeData('s1'); delete noBy.by;
    await ko(setDoc(T(dbOf(U.s1), 'tirana', 'a'), noBy));
    await ok(savePlace(dbOf(U.s1), 's1', 'a')); // il caso valido passa
  });
  test('modifica completa solo dall\'autore (non può cambiare l\'autore); "Da vedere" da qualunque membro, ma solo quel campo', async () => {
    await stJoin();
    await ok(savePlace(dbOf(U.s1), 's1', 'p1'));
    await ok(savePlace(dbOf(U.s1), 's1', 'p1', { dur: 90, cost: 5, picked: true })); // l'autore riscrive
    await ko(savePlace(dbOf(U.s2), 's2', 'p1')); // un altro non riscrive il posto altrui, nemmeno a proprio nome
    await ko(savePlace(dbOf(U.s2), 's1', 'p1', { dur: 15 })); // né fingendosi l'autore
    await ko(savePlace(dbOf(U.s1), 's2', 'p1')); // l'autore non lo passa a un altro
    await ok(pick(dbOf(U.s3), 'p1', false)); // qualunque membro spunta
    await ok(pick(dbOf(U.s4), 'p1', true));
    await ko(updateDoc(T(dbOf(U.s3), 'tirana', 'p1'), { picked: false, dur: 15 })); // picked insieme ad altro: negato
    await ko(updateDoc(T(dbOf(U.s3), 'tirana', 'p1'), { name: 'Altro' }));
    await ko(updateDoc(T(dbOf(U.s3), 'tirana', 'p1'), { picked: 'si' }));
    await ko(pick(dbOf('uid-estraneo'), 'p1'));
    const s = await ok(getDoc(T(dbOf(U.s1), 'tirana', 'p1')));
    assert.equal(s.data().dur, 90); assert.equal(s.data().picked, true); assert.equal(s.data().by, 's1');
  });
  test('modifica parziale dell\'autore (campi cambiati più at): picked e created restano; created non si cambia', async () => {
    await stJoin();
    await ok(setDoc(T(dbOf(U.s1), 'tirana', 'p1'), placeData('s1', { created: serverTimestamp() })));
    await ok(pick(dbOf(U.s3), 'p1', true));
    const before = (await ok(getDoc(T(dbOf(U.s1), 'tirana', 'p1')))).data();
    await ok(updateDoc(T(dbOf(U.s1), 'tirana', 'p1'), { dur: 90, at: serverTimestamp() }));
    await ok(updateDoc(T(dbOf(U.s1), 'tirana', 'p1'), { cost: deleteField(), note: 'x', at: serverTimestamp() }));
    const after = (await ok(getDoc(T(dbOf(U.s1), 'tirana', 'p1')))).data();
    assert.equal(after.picked, true); assert.equal(after.dur, 90);
    assert.deepEqual(after.created, before.created);
    await ko(updateDoc(T(dbOf(U.s1), 'tirana', 'p1'), { created: Timestamp.now(), at: serverTimestamp() }));
    await ko(updateDoc(T(dbOf(U.s2), 'tirana', 'p1'), { dur: 15, at: serverTimestamp() })); // non l'autore
    await ko(setDoc(T(dbOf(U.s2), 'tirana', 'p9'), placeData('s2', { created: Timestamp.now() }))); // created non del server
  });
  test('toglie solo l\'autore', async () => {
    await stJoin();
    await ok(savePlace(dbOf(U.s1), 's1', 'p1'));
    await ko(deleteDoc(T(dbOf(U.s2), 'tirana', 'p1')));
    await ko(deleteDoc(T(dbOf('uid-estraneo'), 'tirana', 'p1')));
    await ok(deleteDoc(T(dbOf(U.s1), 'tirana', 'p1')));
    assert.equal((await ok(getDoc(T(dbOf(U.s1), 'tirana', 'p1')))).exists(), false);
  });
  test('locali (kind): valore valido accettato, non valido negato, senza kind resta un posto da vedere; l\'autore cambia kind, gli altri solo picked', async () => {
    await stJoin();
    for (const [i, k] of ['pranzo', 'cena', 'pranzo-cena', 'notte'].entries()) await ok(savePlace(dbOf(U.s1), 's1', `k${i}`, { kind: k, created: serverTimestamp() }));
    await ko(savePlace(dbOf(U.s1), 's1', 'kx', { kind: 'colazione' }));
    await ko(savePlace(dbOf(U.s1), 's1', 'ky', { kind: 5 }));
    await ok(savePlace(dbOf(U.s1), 's1', 'k9')); // senza kind: posto da vedere
    await ok(updateDoc(T(dbOf(U.s1), 'tirana', 'k9'), { kind: 'cena', at: serverTimestamp() }));
    await ko(updateDoc(T(dbOf(U.s1), 'tirana', 'k9'), { kind: 'brunch', at: serverTimestamp() }));
    await ko(updateDoc(T(dbOf(U.s2), 'tirana', 'k9'), { kind: 'notte', at: serverTimestamp() }));
    await ok(pick(dbOf(U.s3), 'k0'));
    await ko(updateDoc(T(dbOf(U.s3), 'tirana', 'k0'), { picked: true, kind: 'notte' }));
  });
});

describe('casa precisa (private/home)', () => {
  const HOME = { lat: 41.3, lng: 19.8 };
  const seedHome = () => env.withSecurityRulesDisabled((c) => setDoc(T(c.firestore(), 'private', 'home'), HOME));
  test('la legge un membro, non un estraneo né un non autenticato; nessuno la scrive, la cambia o la toglie', async () => {
    await seedFull({ unlock: {} });
    await seedHome();
    for (const u of [U.s1, U.s2, U.s3, U.s4]) assert.deepEqual((await ok(getDoc(T(dbOf(u), 'private', 'home')))).data(), HOME);
    await ko(getDoc(T(dbOf('uid-estraneo'), 'private', 'home')));
    await ko(getDoc(T(anon(), 'private', 'home')));
    await ko(setDoc(T(dbOf(U.s1), 'private', 'home'), { lat: 0, lng: 0 }));
    await ko(updateDoc(T(dbOf(U.s1), 'private', 'home'), { lat: 1 }));
    await ko(deleteDoc(T(dbOf(U.s1), 'private', 'home')));
    await ko(setDoc(T(dbOf('uid-estraneo'), 'private', 'home'), HOME));
    await ko(setDoc(T(dbOf(U.s1), 'private', 'altro'), HOME));
    await ko(getDoc(T(dbOf(U.s1), 'private', 'altro')));
    assert.deepEqual((await ok(getDoc(T(dbOf(U.s2), 'private', 'home')))).data(), HOME);
  });
  test('documento mancante: la lettura di un membro riesce e dà un documento vuoto; voti e sblocco funzionano come prima', async () => {
    await seedFull({ unlock: {} });
    assert.equal((await ok(getDoc(T(dbOf(U.s1), 'private', 'home')))).exists(), false);
    await ok(voteUnlock(dbOf(U.s2), 's2', 'satA'));
    await ok(vote(dbOf(U.s3), 's3'));
  });
  test('il documento del viaggio non accetta un campo home (né alla creazione né dopo)', async () => {
    await ko(setDoc(T(dbOf('uid-eli')), { ...tripData(), home: HOME }));
    await ok(ensureTrip(dbOf('uid-eli')));
    await ko(updateDoc(T(dbOf('uid-eli')), { home: HOME }));
  });
});
