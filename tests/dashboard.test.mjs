import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { nowShift, tripDayAt, dayCost, validPlace, EAT_KINDS, isEatPlace } from '../js/logic.js';

const open = (...ks) => Object.fromEntries(ks.map((k) => [k, ['s1', 's2']]));

test('nowShift: in corso, poi il prossimo sbloccato, mai uno bloccato', () => {
  const base = { shifts: CONFIG.shifts, votes: {} };
  assert.equal(nowShift({ ...base, unlock: {}, at: '2026-12-05T10:30:00+01:00' }), null);
  assert.deepEqual(nowShift({ ...base, unlock: open('satA', 'satB'), at: '2026-12-05T10:30:00+01:00' }), { key: 'satA', live: true });
  assert.deepEqual(nowShift({ ...base, unlock: open('satA', 'satB'), at: '2026-12-05T13:30:00+01:00' }), { key: 'satB', live: false });
  assert.deepEqual(nowShift({ ...base, unlock: open('sunA'), at: '2026-12-01T10:00:00+01:00' }), { key: 'sunA', live: false });
  assert.equal(nowShift({ ...base, unlock: open('satA'), at: '2026-12-05T14:00:00+01:00' }), null); // finito e nessun altro sbloccato
  assert.deepEqual(nowShift({ ...base, unlock: {}, votes: { s1: 1, s2: 1, s3: 1, s4: 1 }, at: '2026-12-05T20:00:00+01:00' }), { key: 'sunA', live: false }); // rivela tutto
});

test('tripDayAt: giorno corrente o primo successivo, lunedì a Tirana', () => {
  assert.equal(tripDayAt('2026-12-01T10:00:00+01:00'), 'sat');
  assert.equal(tripDayAt('2026-12-05T10:30:00+01:00'), 'sat');
  assert.equal(tripDayAt('2026-12-06T23:30:00+01:00'), 'sun');
  assert.equal(tripDayAt('2026-12-07T09:00:00+01:00'), 'mon');
  assert.equal(tripDayAt('2026-12-20T09:00:00+01:00'), 'mon');
  assert.equal(tripDayAt('2026-12-07T09:00:00+01:00', { ...CONFIG, tiranaDay: null }), 'sun');
});

test('dayCost: somma dei costi delle tappe dei turni', () => {
  assert.equal(dayCost([[{ cost: 10 }, { name: 'x' }], [{ cost: 5 }], null]), 15);
  assert.equal(dayCost([]), 0);
});

test('locali: kind facoltativo e validato', () => {
  const p = { name: 'Trattoria', lat: 41.33, lng: 19.83, dur: 60, by: 's1', picked: false, at: 'x' };
  assert.equal(validPlace(p), true);
  for (const k of EAT_KINDS) assert.equal(validPlace({ ...p, kind: k }), true);
  assert.equal(validPlace({ ...p, kind: 'colazione' }), false);
  assert.equal(isEatPlace(p), false);
  assert.equal(isEatPlace({ ...p, kind: 'notte' }), true);
});
