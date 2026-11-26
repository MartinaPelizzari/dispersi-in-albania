import test from 'node:test';
import assert from 'node:assert/strict';
import { drawAssignments, canReadPlan, roundHandoff, checkConstraints, windowWarnings, pinHash, SEATS, shiftDay } from '../js/logic.js';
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

test('canReadPlan: proprietario sempre, altri solo a turno iniziato o con 4 voti', () => {
  const draw = { s1: { zone: 'N', shift: 'satA' }, s2: { zone: 'E', shift: 'satB' }, s3: { zone: 'S', shift: 'sunA' }, s4: { zone: 'O', shift: 'sunB' } };
  const base = { draw, votes: {}, shifts: CONFIG.shifts };
  const t = (iso) => new Date(iso);
  assert.equal(canReadPlan({ ...base, viewer: 's1', owner: 's1', now: t('2026-11-01T00:00:00Z') }), true);
  assert.equal(canReadPlan({ ...base, viewer: 's2', owner: 's1', now: t('2026-12-05T07:59:00Z') }), false);
  assert.equal(canReadPlan({ ...base, viewer: 's2', owner: 's1', now: t('2026-12-05T08:00:00Z') }), true);
  assert.equal(canReadPlan({ ...base, viewer: 's1', owner: 's2', now: t('2026-12-05T08:00:00Z') }), false);
  assert.equal(canReadPlan({ ...base, viewer: 's1', owner: 's4', now: t('2026-12-05T20:00:00Z') }), false);
  assert.equal(canReadPlan({ ...base, viewer: 's1', owner: 's4', now: t('2026-12-06T14:00:00Z') }), true);
  const v3 = { s1: true, s2: true, s3: true };
  assert.equal(canReadPlan({ ...base, votes: v3, viewer: 's1', owner: 's4', now: t('2026-11-01T00:00:00Z') }), false);
  assert.equal(canReadPlan({ ...base, votes: { ...v3, s4: true }, viewer: 's1', owner: 's4', now: t('2026-11-01T00:00:00Z') }), true);
  assert.equal(canReadPlan({ ...base, viewer: null, owner: 's1', now: t('2027-01-01T00:00:00Z') }), false);
  assert.equal(canReadPlan({ ...base, draw: null, viewer: 's2', owner: 's1', now: t('2027-01-01T00:00:00Z') }), false);
});

test('checkConstraints: turno A e turno B', () => {
  assert.equal(checkConstraints({ kind: 'A', endMin: 14 * 60 + 30, driveMin: 60 }).ok, true);
  assert.equal(checkConstraints({ kind: 'A', endMin: 15 * 60 + 10, driveMin: 60 }).ok, false);
  assert.equal(checkConstraints({ kind: 'A', endMin: 14 * 60, driveMin: 80 }).ok, false);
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
