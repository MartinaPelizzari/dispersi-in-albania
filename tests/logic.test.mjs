import test from 'node:test';
import assert from 'node:assert/strict';
import { drawAssignments, canReadAssign, canReadPlan, canReadSlot, canReadSummary, canReadHandoff, validAssignments, validSlots, scheduleShifts, scheduleCost, planTimeline, planSummary, durationWarnings, cellOf, cellPoint, roundHandoff, checkConstraints, windowWarnings, pinHash, SEATS, shiftDay } from '../js/logic.js';
import { CONFIG } from '../js/config.js';

test('estrazione: solo le fette, una permutazione di 4 fette sui 4 posti', () => {
  for (let i = 0; i < 200; i++) {
    const a = drawAssignments();
    assert.deepEqual(Object.keys(a).sort(), SEATS);
    assert.deepEqual(SEATS.map((s) => a[s].zone).sort(), ['E', 'N', 'O', 'S']);
    assert.ok(SEATS.every((s) => Object.keys(a[s]).join() === 'zone')); // nessun turno nell'estrazione
  }
});

test('estrazione: con rng fisso è deterministica, con rng diversi varia', () => {
  const seq = (seed) => { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
  assert.deepEqual(drawAssignments(seq(7)), drawAssignments(seq(7)));
  const set = new Set(Array.from({ length: 50 }, (_, i) => JSON.stringify(drawAssignments(seq(i + 1)))));
  assert.ok(set.size > 5);
});

test('roundHandoff: cella 0,05 come interi, km a 5, minuti a 10, ora a 10 minuti', () => {
  const h = roundHandoff({ lat: 40.7058, lng: 19.9522, km: 69.2, min: 87, endMin: 14 * 60 + 33 });
  assert.deepEqual(h, { end: '14:30', cellLat: 814, cellLng: 399, km: 70, min: 90, late: false });
  assert.ok(Number.isInteger(h.cellLat) && Number.isInteger(h.cellLng));
  assert.match(h.end, /^1[0-5]:[0-5]0$/);
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 0, min: 4, endMin: 8 * 60 }).end, '10:00');
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 17 * 60 }).end, '15:50');
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 17 * 60 }).late, true);
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 14 * 60 + 56 }).end, '15:00');
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2.4, min: 4, endMin: 12 * 60 }).km, 0);
});

const SLOTS = { s1: { shift: 'satA' }, s2: { shift: 'satB' }, s3: { shift: 'sunA' }, s4: { shift: 'sunB' } };
const ZONES4 = { s1: { zone: 'N' }, s2: { zone: 'E' }, s3: { zone: 'S' }, s4: { zone: 'O' } };
const T = (iso) => new Date(iso);

// canReadPlan e canReadAssign condividono la stessa regola: si provano entrambe con gli stessi casi
for (const [nome, can] of [['canReadSlot', canReadSlot], ['canReadAssign', canReadAssign], ['canReadPlan', canReadPlan]]) {
  test(`${nome}: titolare sempre, altri solo a turno iniziato o con 4 voti`, () => {
    const base = { slots: SLOTS, votes: {}, shifts: CONFIG.shifts };
    assert.equal(can({ ...base, viewer: 's1', owner: 's1', now: T('2026-11-01T00:00:00Z') }), true);
    assert.equal(can({ ...base, viewer: 's2', owner: 's1', now: T('2026-12-05T07:59:00Z') }), false);
    assert.equal(can({ ...base, viewer: 's2', owner: 's1', now: T('2026-12-05T08:00:00Z') }), true);
    assert.equal(can({ ...base, viewer: 's1', owner: 's2', now: T('2026-12-05T08:00:00Z') }), false);
    assert.equal(can({ ...base, viewer: 's1', owner: 's4', now: T('2026-12-05T20:00:00Z') }), false);
    assert.equal(can({ ...base, viewer: 's1', owner: 's4', now: T('2026-12-06T14:00:00Z') }), true);
    const v3 = { s1: true, s2: true, s3: true };
    assert.equal(can({ ...base, votes: v3, viewer: 's1', owner: 's4', now: T('2026-11-01T00:00:00Z') }), false);
    assert.equal(can({ ...base, votes: { ...v3, s4: true }, viewer: 's1', owner: 's4', now: T('2026-11-01T00:00:00Z') }), true);
    assert.equal(can({ ...base, viewer: null, owner: 's1', now: T('2027-01-01T00:00:00Z') }), false);
    assert.equal(can({ ...base, slots: null, viewer: 's2', owner: 's1', now: T('2027-01-01T00:00:00Z') }), false);
  });
}

test('canReadAssign: prima dell\'assegnazione dei turni nessuno legge le carte altrui, nemmeno con tempo e voti', () => {
  const base = { slots: null, votes: { s1: true, s2: true, s3: true, s4: true }, shifts: CONFIG.shifts, now: T('2027-01-01T00:00:00Z') };
  assert.equal(canReadAssign({ ...base, viewer: 's1', owner: 's2' }), false);
});

test('canReadHandoff: lo legge solo chi ha il turno B di quel giorno', () => {
  assert.equal(canReadHandoff({ viewer: 's2', day: 'sat', slots: SLOTS }), true); // s2 = satB
  assert.equal(canReadHandoff({ viewer: 's4', day: 'sun', slots: SLOTS }), true); // s4 = sunB
  assert.equal(canReadHandoff({ viewer: 's1', day: 'sat', slots: SLOTS }), false); // satA
  assert.equal(canReadHandoff({ viewer: 's2', day: 'sun', slots: SLOTS }), false);
  assert.equal(canReadHandoff({ viewer: 's2', day: 'sat', slots: null }), false);
  assert.equal(canReadHandoff({ viewer: null, day: 'sat', slots: SLOTS }), false);
});

test('validAssignments: accetta solo permutazioni di 4 fette sui 4 posti', () => {
  assert.equal(validAssignments(ZONES4), true);
  for (let i = 0; i < 100; i++) assert.equal(validAssignments(drawAssignments()), true);
  assert.equal(validAssignments({ ...ZONES4, s2: { zone: 'N' } }), false); // fetta doppia
  assert.equal(validAssignments({ ...ZONES4, s2: { zone: 'X' } }), false); // fetta sconosciuta
  assert.equal(validAssignments({ ...ZONES4, s5: ZONES4.s1 }), false); // posto in più
  const { s4, ...tre } = ZONES4;
  assert.equal(validAssignments(tre), false); // posto mancante
  assert.equal(validAssignments(null), false);
});

test('validSlots: accetta solo permutazioni dei 4 turni sui 4 posti', () => {
  assert.equal(validSlots(SLOTS), true);
  assert.equal(validSlots({ ...SLOTS, s2: { shift: 'satA' } }), false); // turno doppio
  assert.equal(validSlots({ ...SLOTS, s2: { shift: 'monA' } }), false);
  const { s4, ...tre } = SLOTS;
  assert.equal(validSlots(tre), false);
  assert.equal(validSlots(null), false);
});

test('canReadSummary: ogni membro, nessuno senza posto', () => {
  assert.equal(canReadSummary({ viewer: 's3' }), true);
  assert.equal(canReadSummary({ viewer: null }), false);
});

// ---------- Piani e pianificazione dei turni ----------
const cell = (lat, lng) => cellOf({ lat, lng });
const summ = (o = {}) => ({ startCell: cell(41.33, 19.82), endCell: cell(41.33, 19.82), durMin: 300, lightMin: 0, eveningMin: 0, hasMeal: true, ...o });
const neutral = () => ({ s1: summ(), s2: summ(), s3: summ(), s4: summ() });

test('planTimeline: orari di arrivo e partenza da guida e soste', () => {
  const t = planTimeline([{ dur: 60 }, { dur: 30 }], 9 * 60, [20, 15]);
  assert.deepEqual(t.items, [{ arrive: 560, depart: 620 }, { arrive: 635, depart: 665 }]);
  assert.equal(t.end, 665);
  assert.deepEqual(planTimeline([], 540, []), { items: [], end: 540 });
});

test('planSummary: celle intere, durata a 10, minuti per etichetta, pasto', () => {
  const stops = [
    { lat: 41.51, lng: 19.79, dur: 60, tag: 'luce' },
    { lat: 41.38, lng: 19.75, dur: 45, tag: 'pasto' },
    { lat: 41.3, lng: 19.9, dur: 30, tag: 'sera' },
  ];
  const r = planSummary(stops, [17, 22]);
  assert.deepEqual(r.startCell, { lat: 830, lng: 396 });
  assert.deepEqual(r.endCell, cell(41.3, 19.9));
  assert.equal(r.durMin, 170); // 60+45+30 di soste + 17+22 di guida = 174, arrotondato a 10
  assert.equal(r.lightMin, 60);
  assert.equal(r.eveningMin, 30);
  assert.equal(r.hasMeal, true);
});

test('durationWarnings: oltre 6 ore solo pomeriggio, oltre 8,5 ore nessun turno', () => {
  assert.deepEqual(durationWarnings(300), []);
  assert.match(durationWarnings(400)[0], /pomeridiano/);
  assert.match(durationWarnings(520)[0], /nessun turno/);
});

test('scheduleShifts: risultato valido, deterministico e a parità la prima permutazione', () => {
  const r = scheduleShifts(neutral());
  assert.equal(validSlots(r.slots), true);
  assert.deepEqual(r.slots, scheduleShifts(neutral()).slots);
  assert.deepEqual(SEATS.map((s) => r.slots[s].shift), ['satA', 'satB', 'sunA', 'sunB']); // tutti uguali: ordine lessicografico
});

test('scheduleShifts: un piano con molte soste "serve luce" va al mattino', () => {
  const sm = neutral();
  sm.s4 = summ({ durMin: 330, lightMin: 300 });
  const r = scheduleShifts(sm);
  assert.ok(r.slots.s4.shift.endsWith('A'), `s4 è finito in ${r.slots.s4.shift}`);
});

test('scheduleShifts: un piano di 8 ore va al pomeriggio (non entra in 6 ore)', () => {
  const sm = neutral();
  sm.s1 = summ({ durMin: 480 });
  const r = scheduleShifts(sm);
  assert.ok(r.slots.s1.shift.endsWith('B'), `s1 è finito in ${r.slots.s1.shift}`);
});

test('scheduleShifts: un piano "meglio di sera" va al pomeriggio', () => {
  const sm = neutral();
  sm.s2 = summ({ durMin: 300, eveningMin: 240 });
  const r = scheduleShifts(sm);
  assert.ok(r.slots.s2.shift.endsWith('B'));
});

test('scheduleShifts: la guida tra fine A e inizio B conta (stesso giorno vicini)', () => {
  const far = summ({ startCell: cell(40.7, 19.95), endCell: cell(40.7, 19.95) });
  const north = summ({ startCell: cell(41.8, 19.7), endCell: cell(41.8, 19.7) });
  const sm = { s1: far, s2: far, s3: north, s4: north };
  const r = scheduleShifts(sm);
  const day = (s) => r.slots[s].shift.slice(0, 3);
  assert.equal(day('s1'), day('s2')); // i due piani a sud nello stesso giorno
  assert.equal(day('s3'), day('s4'));
  const best = scheduleCost(Object.fromEntries(SEATS.map((s) => [r.slots[s].shift, sm[s]])));
  assert.ok(Math.abs(best - r.cost) < 1e-6);
});

test('checkConstraints turno A: entro le 15:00 e a non più di handoffMaxMin minuti da Tirana', () => {
  assert.equal(CONFIG.handoffMaxMin, 60);
  assert.equal(checkConstraints({ kind: 'A', endMin: 14 * 60 + 30, driveMin: 60 }).ok, true);
  assert.equal(checkConstraints({ kind: 'A', endMin: 14 * 60 + 30, driveMin: 61 }).ok, false);
  assert.equal(checkConstraints({ kind: 'A', endMin: 15 * 60 + 10, driveMin: 30 }).ok, false);
  assert.equal(checkConstraints({ kind: 'A', endMin: 15 * 60 + 10, driveMin: 90 }).warnings.length, 2);
  // il limite è parametrico e il messaggio non cita fette né turno B
  const r = checkConstraints({ kind: 'A', endMin: 14 * 60, driveMin: 45, cfg: { handoffMaxMin: 30 } });
  assert.equal(r.ok, false);
  assert.match(r.warnings[0], /Tirana/);
  assert.doesNotMatch(r.warnings.join(' '), /fetta|turno B|porta/i);
});

test('checkConstraints turno B: rientro a Tirana entro le 23:30', () => {
  assert.equal(checkConstraints({ kind: 'B', endMin: 22 * 60, driveMin: 60 }).ok, true);
  assert.equal(checkConstraints({ kind: 'B', endMin: 22 * 60 + 40, driveMin: 60 }).ok, false);
});

test('windowWarnings usa l\'ora di Tirana', () => {
  const sh = CONFIG.shifts.satA;
  assert.deepEqual(windowWarnings([{ name: 'x', time: '10:00' }], sh), []);
  assert.equal(windowWarnings([{ name: 'x', time: '16:00' }], sh).length, 1);
  assert.equal(windowWarnings([{ name: 'x', time: '08:00' }], sh).length, 1);
});

test('pinHash è deterministico e dipende da codice, posto e PIN', async () => {
  const a = await pinHash('abc123', 's1', '123456');
  assert.equal(a, await pinHash('abc123', 's1', '123456'));
  assert.notEqual(a, await pinHash('abc123', 's2', '123456'));
  assert.notEqual(a, await pinHash('abc123', 's1', '123457'));
  assert.match(a, /^[0-9a-f]{64}$/);
});

test('cellPoint è l\'inverso di cellOf', () => { const c = cellOf({ lat: 41.3275, lng: 19.8187 }); assert.deepEqual(c, { lat: 827, lng: 396 }); assert.ok(Math.abs(cellPoint(c).lat - 41.35) < 1e-9); });

test('shiftDay', () => { assert.equal(shiftDay('satA'), 'sat'); assert.equal(shiftDay('sunB'), 'sun'); });
