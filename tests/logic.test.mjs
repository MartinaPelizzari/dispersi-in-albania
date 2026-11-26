import test from 'node:test';
import assert from 'node:assert/strict';
import { drawAssignments, canReadAssign, canReadPlan, canReadHandoff, validAssignments, roundHandoff, checkConstraints, windowWarnings, pinHash, SEATS, shiftDay } from '../js/logic.js';
import { CONFIG } from '../js/config.js';

test('estrazione: permutazione di 4 fette e 4 turni sui 4 posti', () => {
  for (let i = 0; i < 200; i++) {
    const a = drawAssignments();
    assert.deepEqual(Object.keys(a).sort(), SEATS);
    assert.deepEqual(SEATS.map((s) => a[s].zone).sort(), ['E', 'N', 'O', 'S']);
    assert.deepEqual(SEATS.map((s) => a[s].shift).sort(), ['satA', 'satB', 'sunA', 'sunB']);
  }
});

test('estrazione: con rng fisso è deterministica, con rng diversi varia', () => {
  const seq = (seed) => { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
  assert.deepEqual(drawAssignments(seq(7)), drawAssignments(seq(7)));
  const set = new Set(Array.from({ length: 50 }, (_, i) => JSON.stringify(drawAssignments(seq(i + 1)))));
  assert.ok(set.size > 10);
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

const DRAW = { s1: { zone: 'N', shift: 'satA' }, s2: { zone: 'E', shift: 'satB' }, s3: { zone: 'S', shift: 'sunA' }, s4: { zone: 'O', shift: 'sunB' } };
const T = (iso) => new Date(iso);

// canReadPlan e canReadAssign condividono la stessa regola: si provano entrambe con gli stessi casi
for (const [nome, can] of [['canReadAssign', canReadAssign], ['canReadPlan', canReadPlan]]) {
  test(`${nome}: titolare sempre, altri solo a turno iniziato o con 4 voti`, () => {
    const base = { assign: DRAW, votes: {}, shifts: CONFIG.shifts };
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
    assert.equal(can({ ...base, assign: null, viewer: 's2', owner: 's1', now: T('2027-01-01T00:00:00Z') }), false);
  });
}

test('canReadAssign: prima dell\'estrazione nessuno legge le carte altrui, nemmeno a turno iniziato', () => {
  const base = { assign: null, votes: { s1: true, s2: true, s3: true, s4: true }, shifts: CONFIG.shifts, now: T('2027-01-01T00:00:00Z') };
  assert.equal(canReadAssign({ ...base, viewer: 's1', owner: 's2' }), false);
});

test('canReadHandoff: lo legge solo chi ha il turno B di quel giorno', () => {
  assert.equal(canReadHandoff({ viewer: 's2', day: 'sat', assign: DRAW }), true); // s2 = satB
  assert.equal(canReadHandoff({ viewer: 's4', day: 'sun', assign: DRAW }), true); // s4 = sunB
  assert.equal(canReadHandoff({ viewer: 's1', day: 'sat', assign: DRAW }), false); // satA
  assert.equal(canReadHandoff({ viewer: 's2', day: 'sun', assign: DRAW }), false);
  assert.equal(canReadHandoff({ viewer: 's2', day: 'sat', assign: null }), false);
  assert.equal(canReadHandoff({ viewer: null, day: 'sat', assign: DRAW }), false);
});

test('validAssignments: accetta solo permutazioni di 4 fette e 4 turni sui 4 posti', () => {
  assert.equal(validAssignments(DRAW), true);
  for (let i = 0; i < 100; i++) assert.equal(validAssignments(drawAssignments()), true);
  assert.equal(validAssignments({ ...DRAW, s2: { zone: 'N', shift: 'satB' } }), false); // fetta doppia
  assert.equal(validAssignments({ ...DRAW, s2: { zone: 'E', shift: 'satA' } }), false); // turno doppio
  assert.equal(validAssignments({ ...DRAW, s2: { zone: 'X', shift: 'satB' } }), false); // fetta sconosciuta
  assert.equal(validAssignments({ ...DRAW, s5: DRAW.s1 }), false); // posto in più
  const { s4, ...tre } = DRAW;
  assert.equal(validAssignments(tre), false); // posto mancante
  assert.equal(validAssignments(null), false);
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

test('shiftDay', () => { assert.equal(shiftDay('satA'), 'sat'); assert.equal(shiftDay('sunB'), 'sun'); });
