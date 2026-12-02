import test from 'node:test';
import assert from 'node:assert/strict';
import { A_START, A_END, B_START, B_END, drawAssignments, canReadAssign, canReadPlan, canReadSlot, canReadSummary, canReadHandoff, validAssignments, validSlots, scheduleShifts, scheduleCost, planTimeline, planSummary, durationWarnings, cellOf, cellPoint, roundHandoff, checkConstraints, windowWarnings, pinHash, SEATS, shiftDay, LIMIT_A, LIMIT_B, EVENING_FROM, TAGS, MEAL_IDS, mealAuthorShift, mealOpenShift, canReadMeal, canWriteMeal, canVoteMeal, validMealOptions, tallyMeal, mealDistanceWarning, estDrive, canAccessChat, validChat, bestOrder, judgePlan, scheduleBreakdown, swapProposal, basisOf, sameBasis, SWAP_GAIN_MIN, validCost, stopCost, planCost, toCost, tripCost, canVoteSwap, canApplySwap, withVote, IDEAL_MAX } from '../js/logic.js';
import { demoKeysToClear, prefixOf } from '../js/keys.js';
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

test('roundHandoff: cella 0,05 come interi, km a 5, minuti a 10, ora a 10 minuti tra 10:00 e 13:20', () => {
  const h = roundHandoff({ lat: 40.7058, lng: 19.9522, km: 69.2, min: 87, endMin: 12 * 60 + 33 });
  assert.deepEqual(h, { end: '12:30', cellLat: 814, cellLng: 399, km: 70, min: 90, late: false });
  assert.ok(Number.isInteger(h.cellLat) && Number.isInteger(h.cellLng));
  assert.match(h.end, /^(1[0-2]:[0-5]0|13:[0-2]0)$/);
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 0, min: 4, endMin: 8 * 60 }).end, '10:00');
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 17 * 60 }).end, '13:20');
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 17 * 60 }).late, true);
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 13 * 60 + 16 }).end, '13:20');
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 13 * 60 }).late, false);
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2, min: 4, endMin: 13 * 60 + 1 }).late, true);
  assert.equal(roundHandoff({ lat: 41, lng: 20, km: 2.4, min: 4, endMin: 12 * 60 }).km, 0);
});

test('orari dei turni ricavati da CONFIG', () => {
  assert.equal(LIMIT_A, 240);
  assert.equal(LIMIT_B, 240);
  assert.equal(A_END - A_START, 240);
  assert.equal(B_END - B_START, 240);
  assert.equal(EVENING_FROM, 16 * 60 + 30);
  assert.deepEqual(TAGS, ['luce', 'sera']);
});

const SLOTS = { s1: { shift: 'satA' }, s2: { shift: 'satB' }, s3: { shift: 'sunA' }, s4: { shift: 'sunB' } };
const ZONES4 = { s1: { zone: 'N' }, s2: { zone: 'E' }, s3: { zone: 'S' }, s4: { zone: 'O' } };
const T = (iso) => new Date(iso);

// canReadPlan e canReadAssign condividono la stessa regola: si provano entrambe con gli stessi casi.
// Nessuno sblocco a orario: servono 2 persone diverse in unlock[turno] oppure i 4 voti "rivela tutto".
for (const [nome, can] of [['canReadSlot', canReadSlot], ['canReadAssign', canReadAssign], ['canReadPlan', canReadPlan]]) {
  test(`${nome}: titolare sempre, altri solo a turno sbloccato (2 persone) o con 4 voti, mai a orario`, () => {
    const base = { slots: SLOTS, votes: {}, unlock: {}, shifts: CONFIG.shifts };
    const late = T('2027-01-01T00:00:00Z');
    assert.equal(can({ ...base, viewer: 's1', owner: 's1', now: T('2026-11-01T00:00:00Z') }), true);
    assert.equal(can({ ...base, viewer: 's2', owner: 's1', now: late }), false); // turno iniziato da un pezzo, ma nessuno sblocco a orario
    assert.equal(can({ ...base, unlock: { satA: ['s3'] }, viewer: 's2', owner: 's1' }), false); // 1 voto non basta
    assert.equal(can({ ...base, unlock: { satA: ['s3', 's3'] }, viewer: 's2', owner: 's1' }), false); // la stessa persona due volte non conta
    assert.equal(can({ ...base, unlock: { satA: ['s3', 's4'] }, viewer: 's2', owner: 's1' }), true);
    assert.equal(can({ ...base, unlock: { satA: ['s1', 's2'] }, viewer: 's3', owner: 's1' }), true); // anche il titolare può votare
    assert.equal(can({ ...base, unlock: { satA: ['s3', 's4'] }, viewer: 's2', owner: 's4' }), false); // sbloccare un turno non apre gli altri
    assert.equal(can({ ...base, unlock: undefined, viewer: 's2', owner: 's1' }), false); // documento vecchio senza unlock
    const v3 = { s1: true, s2: true, s3: true };
    assert.equal(can({ ...base, votes: v3, viewer: 's1', owner: 's4' }), false);
    assert.equal(can({ ...base, votes: { ...v3, s4: true }, viewer: 's1', owner: 's4' }), true);
    assert.equal(can({ ...base, unlock: { satA: ['s3', 's4'] }, viewer: null, owner: 's1' }), false);
    assert.equal(can({ ...base, unlock: { satA: ['s3', 's4'] }, slots: null, viewer: 's2', owner: 's1' }), false);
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
const summ = (o = {}) => ({ startCell: cell(41.33, 19.82), endCell: cell(41.33, 19.82), durMin: 200, lightMin: 0, eveningMin: 0, ...o });
const neutral = () => ({ s1: summ(), s2: summ(), s3: summ(), s4: summ() });

test('planTimeline: orari di arrivo e partenza da guida e soste', () => {
  const t = planTimeline([{ dur: 60 }, { dur: 30 }], 9 * 60, [20, 15]);
  assert.deepEqual(t.items, [{ arrive: 560, depart: 620 }, { arrive: 635, depart: 665 }]);
  assert.equal(t.end, 665);
  assert.deepEqual(planTimeline([], 540, []), { items: [], end: 540 });
});

test('planSummary: celle intere, durata a 10, minuti per etichetta, un vecchio tag pasto vale nessun tag', () => {
  const stops = [
    { lat: 41.51, lng: 19.79, dur: 60, tag: 'luce' },
    { lat: 41.38, lng: 19.75, dur: 45, tag: 'pasto' }, // tag vecchio: non conta
    { lat: 41.3, lng: 19.9, dur: 30, tag: 'sera' },
  ];
  const r = planSummary(stops, [17, 22]);
  assert.deepEqual(r.startCell, { lat: 830, lng: 396 });
  assert.deepEqual(r.endCell, cell(41.3, 19.9));
  assert.equal(r.durMin, 170); // 60+45+30 di soste + 17+22 di guida = 174, arrotondato a 10
  assert.equal(r.lightMin, 60);
  assert.equal(r.eveningMin, 30);
  assert.equal('hasMeal' in r, false);
  assert.deepEqual(Object.keys(r).sort(), ['costEur', 'durMin', 'endCell', 'eveningMin', 'lightMin', 'startCell']);
  assert.equal(r.costEur, 0); // nessuna tappa con costo
});

test('durationWarnings: viaggi compresi, ideale 3-3,5 ore, oltre 4 ore nessun turno', () => {
  assert.deepEqual(durationWarnings(180), []);
  assert.deepEqual(durationWarnings(150, 30), []); // 3 h in tutto
  assert.deepEqual(durationWarnings(180, 30), []); // 3 h 30
  assert.match(durationWarnings(190, 30)[0], /poco margine/); // 3 h 40
  assert.match(durationWarnings(240)[0], /poco margine/); // 4 h: entra, ma stretto
  assert.match(durationWarnings(220, 20)[0], /poco margine/);
  assert.match(durationWarnings(240, 10)[0], /nessun turno/); // 4 h 10
  assert.match(durationWarnings(240, 10)[0], /3-3,5/);
  assert.match(durationWarnings(300)[0], /nessun turno/);
});

test('scheduleShifts: risultato valido, deterministico e a parità la prima permutazione', () => {
  const r = scheduleShifts(neutral());
  assert.equal(validSlots(r.slots), true);
  assert.deepEqual(r.slots, scheduleShifts(neutral()).slots);
  assert.deepEqual(SEATS.map((s) => r.slots[s].shift), ['satA', 'satB', 'sunA', 'sunB']); // tutti uguali: ordine lessicografico
});

test('scheduleShifts: un piano con molte soste "serve luce" va al mattino', () => {
  const sm = neutral();
  sm.s4 = summ({ durMin: 240, lightMin: 240 });
  const r = scheduleShifts(sm);
  assert.ok(r.slots.s4.shift.endsWith('A'), `s4 è finito in ${r.slots.s4.shift}`);
});

test('scheduleCost: la guida alla prima tappa conta nelle 4 ore, sia di A sia di B', () => {
  const near = summ({ durMin: 200 });
  const far = summ({ durMin: 200, startCell: cell(40.7, 19.95), endCell: near.endCell });
  assert.ok(estDrive(CONFIG.center, cellPoint(far.startCell)) > 60);
  const mk = (a, b) => ({ satA: a, satB: b, sunA: near, sunB: near });
  const base = scheduleCost(mk(near, near));
  assert.ok(scheduleCost(mk(far, near)) - base > 100 * 20); // A: 200 minuti più oltre 60 di guida sfora le 13:00
  assert.ok(scheduleCost(mk(near, far)) - base > 100 * 20); // B: parte dal posto del pranzo, la guida conta
});

test('scheduleShifts: un piano "meglio di sera" va al pomeriggio', () => {
  const sm = neutral();
  sm.s2 = summ({ durMin: 200, eveningMin: 200 });
  const r = scheduleShifts(sm);
  assert.ok(r.slots.s2.shift.endsWith('B'));
});

test('scheduleCost: conta la guida da fine A a inizio B e la partenza da Tirana', () => {
  const near = summ();
  const far = summ({ startCell: cell(40.7, 19.95), endCell: cell(40.7, 19.95) });
  const mk = (a, b) => ({ satA: a, satB: b, sunA: near, sunB: near });
  const base = scheduleCost(mk(near, near));
  assert.ok(scheduleCost(mk(near, far)) > base); // B parte lontano dalla fine di A
  assert.ok(scheduleCost(mk(far, near)) > base); // A parte da Tirana verso un posto lontano
  const d = estDrive({ lat: 41.35, lng: 19.8 }, { lat: 40.7, lng: 19.95 });
  assert.ok(d > 60);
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

test('checkConstraints turno A: entro le 13:00 e a non più di handoffMaxMin minuti da casa', () => {
  assert.equal(CONFIG.handoffMaxMin, 60);
  assert.equal(checkConstraints({ kind: 'A', endMin: 13 * 60, driveMin: 60 }).ok, true);
  assert.equal(checkConstraints({ kind: 'A', endMin: 13 * 60, driveMin: 61 }).ok, false);
  assert.equal(checkConstraints({ kind: 'A', endMin: 13 * 60 + 10, driveMin: 30 }).ok, false);
  assert.equal(checkConstraints({ kind: 'A', endMin: 13 * 60 + 10, driveMin: 90 }).warnings.length, 2);
  // il limite è parametrico e il messaggio non cita fette né turno B
  const r = checkConstraints({ kind: 'A', endMin: 13 * 60, driveMin: 45, cfg: { handoffMaxMin: 30 } });
  assert.equal(r.ok, false);
  assert.match(r.warnings[0], /casa/);
  assert.doesNotMatch(r.warnings.join(' '), /fetta|turno B|porta/i);
});

test('checkConstraints turno B: fine entro le 19:00, il rientro a casa è solo informazione', () => {
  assert.equal(checkConstraints({ kind: 'B', endMin: 19 * 60, driveMin: 90 }).ok, true);
  assert.equal(checkConstraints({ kind: 'B', endMin: 19 * 60 + 10, driveMin: 10 }).ok, false);
  const r = checkConstraints({ kind: 'B', endMin: 19 * 60, driveMin: 90 });
  assert.equal(r.warnings.length, 0);
  assert.match(r.info[0], /Rientro a casa.*20:30/);
});

test('windowWarnings usa l\'ora di Tirana', () => {
  const sh = CONFIG.shifts.satA;
  assert.deepEqual(windowWarnings([{ name: 'x', time: '10:00' }], sh), []);
  assert.equal(windowWarnings([{ name: 'x', time: '14:00' }], sh).length, 1);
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

// ---------- Pranzo e cena ----------
const OPT = (name = 'Taverna', lat = 41.3, lng = 19.8) => ({ name, lat, lng });
const SH = CONFIG.shifts;

test('pasti: id, autore e turno di apertura', () => {
  assert.deepEqual(MEAL_IDS, ['sat-pranzo', 'sat-cena', 'sun-pranzo', 'sun-cena']);
  assert.deepEqual(MEAL_IDS.map(mealAuthorShift), ['satA', 'satB', 'sunA', 'sunB']);
  assert.deepEqual(MEAL_IDS.map(mealOpenShift), ['satA', 'satA', 'sunA', 'sunA']);
});

test('canReadMeal: l\'autore sempre, gli altri con la mattina del giorno sbloccata o 4 voti, estranei mai, mai a orario', () => {
  const base = { slots: SLOTS, votes: {}, unlock: {}, shifts: SH, now: T('2027-01-01T00:00:00Z') };
  const sat = { satA: ['s3', 's4'] }; const sun = { sunA: ['s1', 's2'] };
  assert.equal(canReadMeal({ ...base, viewer: 's1', id: 'sat-pranzo' }), true); // autore (satA)
  assert.equal(canReadMeal({ ...base, viewer: 's2', id: 'sat-cena' }), true); // autore (satB)
  assert.equal(canReadMeal({ ...base, viewer: 's2', id: 'sat-pranzo' }), false); // l'orario non apre niente
  assert.equal(canReadMeal({ ...base, unlock: { satA: ['s3'] }, viewer: 's2', id: 'sat-pranzo' }), false);
  assert.equal(canReadMeal({ ...base, unlock: sat, viewer: 's2', id: 'sat-pranzo' }), true);
  assert.equal(canReadMeal({ ...base, unlock: sat, viewer: 's1', id: 'sat-cena' }), true); // la cena segue lo sblocco della mattina
  assert.equal(canReadMeal({ ...base, unlock: { satB: ['s3', 's4'] }, viewer: 's1', id: 'sat-cena' }), false); // il pomeriggio da solo non apre i pasti
  assert.equal(canReadMeal({ ...base, unlock: sat, viewer: 's1', id: 'sun-cena' }), false); // domenica apre con la mattina di domenica
  assert.equal(canReadMeal({ ...base, unlock: sun, viewer: 's1', id: 'sun-cena' }), true);
  assert.equal(canReadMeal({ ...base, unlock: undefined, viewer: 's2', id: 'sat-pranzo' }), false);
  const v4 = { s1: true, s2: true, s3: true, s4: true };
  assert.equal(canReadMeal({ ...base, votes: v4, viewer: 's1', id: 'sun-cena' }), true);
  assert.equal(canReadMeal({ ...base, unlock: sat, viewer: null, id: 'sat-pranzo' }), false);
  assert.equal(canReadMeal({ ...base, unlock: sat, viewer: 's2', id: 'altro' }), false);
  assert.equal(canReadMeal({ ...base, unlock: sat, slots: null, viewer: 's2', id: 'sat-pranzo' }), false);
});

test('canWriteMeal: solo l\'autore e prima della fine del suo turno', () => {
  const base = { slots: SLOTS, shifts: SH };
  assert.equal(canWriteMeal({ ...base, viewer: 's1', id: 'sat-pranzo', now: T('2026-12-05T11:59:00Z') }), true);
  assert.equal(canWriteMeal({ ...base, viewer: 's1', id: 'sat-pranzo', now: T('2026-12-05T12:00:00Z') }), false); // 13:00 a Tirana
  assert.equal(canWriteMeal({ ...base, viewer: 's2', id: 'sat-pranzo', now: T('2026-12-01T00:00:00Z') }), false);
  assert.equal(canWriteMeal({ ...base, viewer: 's2', id: 'sat-cena', now: T('2026-12-05T17:59:00Z') }), true);
  assert.equal(canWriteMeal({ ...base, viewer: 's2', id: 'sat-cena', now: T('2026-12-05T18:00:00Z') }), false);
  assert.equal(canWriteMeal({ ...base, viewer: null, id: 'sat-cena', now: T('2026-12-01T00:00:00Z') }), false);
});

test('canVoteMeal: visibile, solo la propria chiave, indice valido', () => {
  const base = { slots: SLOTS, votes: {}, unlock: { satA: ['s3', 's4'] }, id: 'sat-pranzo', n: 3 };
  assert.equal(canVoteMeal({ ...base, viewer: 's2', seat: 's2', idx: 1 }), true);
  assert.equal(canVoteMeal({ ...base, viewer: 's2', seat: 's3', idx: 1 }), false);
  assert.equal(canVoteMeal({ ...base, viewer: 's2', seat: 's2', idx: 3 }), false);
  assert.equal(canVoteMeal({ ...base, viewer: 's2', seat: 's2', idx: -1 }), false);
  assert.equal(canVoteMeal({ ...base, viewer: 's2', seat: 's2', idx: 0.5 }), false);
  assert.equal(canVoteMeal({ ...base, viewer: 's2', seat: 's2', idx: 1, unlock: {} }), false);
  assert.equal(canVoteMeal({ ...base, viewer: 's2', seat: 's2', idx: 1, unlock: {}, votes: { s1: 0, s2: 0, s3: 0, s4: 0 } }), true);
});

test('validMealOptions: 2-3 voci, nome 1-60, coordinate in Albania, note fino a 160', () => {
  assert.equal(validMealOptions([OPT(), OPT('B')]), true);
  assert.equal(validMealOptions([OPT(), OPT('B'), { ...OPT('C'), note: 'x'.repeat(160) }]), true);
  assert.equal(validMealOptions([OPT()]), false);
  assert.equal(validMealOptions([OPT(), OPT(), OPT(), OPT()]), false);
  assert.equal(validMealOptions([OPT(), OPT('')]), false);
  assert.equal(validMealOptions([OPT(), OPT('x'.repeat(61))]), false);
  assert.equal(validMealOptions([OPT(), OPT('B', 45, 19.8)]), false); // fuori dal riquadro
  assert.equal(validMealOptions([OPT(), OPT('B', '41.3', 19.8)]), false);
  assert.equal(validMealOptions([OPT(), { ...OPT('B'), note: 'x'.repeat(161) }]), false);
  assert.equal(validMealOptions([OPT(), { ...OPT('B'), extra: 1 }]), false);
  assert.equal(validMealOptions(null), false);
});

test('tallyMeal: conteggio, parità alla proposta elencata per prima, nessun voto = nessun vincitore', () => {
  assert.deepEqual(tallyMeal({ s1: 2, s2: 2, s3: 0 }, 3), { counts: [1, 0, 2], total: 3, winner: 2 });
  assert.equal(tallyMeal({ s1: 1, s2: 0 }, 2).winner, 0); // parità: vince la prima
  assert.equal(tallyMeal({ s1: 2, s2: 1, s3: 2, s4: 1 }, 3).winner, 1);
  assert.deepEqual(tallyMeal({}, 3), { counts: [0, 0, 0], total: 0, winner: null });
  assert.equal(tallyMeal({ s1: 7, s2: -1 }, 2).total, 0); // indici non validi ignorati
});

test('mealDistanceWarning: avviso oltre mealMaxMin di guida stimata dall\'ultima tappa', () => {
  assert.equal(CONFIG.mealMaxMin, 30);
  const last = { lat: 41.3, lng: 19.8 };
  assert.equal(mealDistanceWarning(last, OPT('Vicino', 41.32, 19.8)), null);
  const w = mealDistanceWarning(last, OPT('Lontano', 40.7, 19.95));
  assert.match(w, /Lontano.*minuti di guida/);
  assert.equal(mealDistanceWarning(null, OPT()), null);
});

test('mealOfShift: pranzo per la mattina, cena per il pomeriggio, id invariati', async () => {
  const { mealOfShift } = await import('../js/logic.js');
  assert.deepEqual(mealOfShift('satA'), { id: 'sat-pranzo', kind: 'pranzo', day: 'sat', label: 'il pranzo di sabato' });
  assert.equal(mealOfShift('sunB').id, 'sun-cena');
  assert.equal(mealOfShift('sunB').label, 'la cena di domenica');
});

test('azzeramento della demo: tocca solo le chiavi dispersi-demo:, mai quelle della modalità reale', () => {
  const real = ['dispersi:session', 'dispersi:chat:dispersi-2026:s1', 'dispersi:seen-draw:dispersi-2026:s1', 'dispersi:geo:Kruje', 'dispersi:draft:plan:dispersi-2026:s1', 'firebase:authUser:x'];
  const demo = ['dispersi-demo:session', 'dispersi-demo:chat:dispersi-2026:s1', 'dispersi-demo:dispersi-2026', 'dispersi-demo:seen-draw:dispersi-2026:s1'];
  const out = demoKeysToClear([...real, ...demo, 'dispersi-demo:version']);
  assert.deepEqual(out.sort(), demo.sort());
  assert.ok(real.every((k) => !out.includes(k)));
  assert.equal(prefixOf(false), 'dispersi:'); // in modalità reale i nomi restano quelli di prima
  assert.equal(prefixOf(true), 'dispersi-demo:');
});

test('il viaggio resta dispersi-2026 (cambiarlo scollegherebbe tutti i dati)', () => {
  assert.equal(CONFIG.tripId, 'dispersi-2026');
});

test('chat: solo il titolare, al massimo 60 voci valide', () => {
  assert.ok(canAccessChat({ viewer: 's1', owner: 's1' }));
  assert.ok(!canAccessChat({ viewer: 's2', owner: 's1' }));
  assert.ok(!canAccessChat({ viewer: null, owner: 's1' }));
  const m = (n) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'model' : 'user', text: 'x' }));
  assert.ok(validChat(m(60)));
  assert.ok(!validChat(m(61)));
  assert.ok(!validChat([{ role: 'ai', text: 'x' }]));
  assert.ok(!validChat([{ role: 'user', text: 'x'.repeat(4001) }]));
});

// ---------- Alternative al piano principale ----------
import { canReadAlts, canWriteAlts, validAlts, swapWithMain, describeAlts, OLD_MAIN_TITLE } from '../js/logic.js';

const stop = (name) => ({ name, lat: 41.3, lng: 19.8, dur: 60, tag: '', note: '' });
const ALT_SLOTS = { s1: { shift: 'satA' }, s2: { shift: 'satB' }, s3: { shift: 'sunA' }, s4: { shift: 'sunB' } };
const T0 = (k) => new Date(CONFIG.shifts[k].start);
const T1 = (k) => new Date(CONFIG.shifts[k].end);

test('alternative: le legge il titolare sempre, gli altri solo dopo lo sblocco (come il piano)', () => {
  const base = { slots: ALT_SLOTS, votes: {}, unlock: {}, shifts: CONFIG.shifts };
  assert.equal(canReadAlts({ ...base, viewer: 's1', owner: 's1' }), true);
  assert.equal(canReadAlts({ ...base, viewer: 's2', owner: 's1' }), false);
  assert.equal(canReadAlts({ ...base, unlock: { satA: ['s3', 's4'] }, viewer: 's2', owner: 's1' }), true);
  assert.equal(canReadAlts({ ...base, votes: { s1: 1, s2: 1, s3: 1, s4: 1 }, viewer: 's2', owner: 's1' }), true);
  assert.equal(canReadAlts({ ...base, votes: { s1: 1, s2: 1, s3: 1 }, viewer: 's2', owner: 's1' }), false);
  assert.equal(canReadAlts({ ...base, unlock: { satA: ['s3', 's4'] }, viewer: null, owner: 's1' }), false);
  for (const unlock of [{}, { satA: ['s3'] }, { satA: ['s3', 's4'] }]) {
    assert.equal(canReadAlts({ ...base, unlock, viewer: 's2', owner: 's1' }), canReadPlan({ ...base, unlock, viewer: 's2', owner: 's1' }));
  }
});

test('alternative: scrive solo il titolare, dopo l\'estrazione e prima della fine del suo turno', () => {
  const b = { viewer: 's1', owner: 's1', drawn: true, slots: ALT_SLOTS, shifts: CONFIG.shifts };
  assert.equal(canWriteAlts({ ...b, now: new Date(T1('satA') - 1) }), true);
  assert.equal(canWriteAlts({ ...b, now: T1('satA') }), false);
  assert.equal(canWriteAlts({ ...b, now: new Date(0), slots: null }), true);       // turno non ancora deciso
  assert.equal(canWriteAlts({ ...b, now: new Date(0), drawn: false }), false);     // prima dell'estrazione
  assert.equal(canWriteAlts({ ...b, now: new Date(0), viewer: 's2' }), false);     // non è il suo posto
  assert.equal(canWriteAlts({ ...b, now: new Date(0), viewer: null }), false);
});

test('alternative: validAlts accetta fino a 3 voci con titolo 1-40 caratteri e al massimo 12 tappe', () => {
  const alt = (title = 'Se piove', n = 2) => ({ title, stops: Array.from({ length: n }, (_, i) => stop(`T${i}`)) });
  assert.equal(validAlts([]), true);
  assert.equal(validAlts([alt(), alt('B'), alt('C', 0)]), true);
  assert.equal(validAlts([alt(), alt(), alt(), alt()]), false);
  assert.equal(validAlts([alt('')]), false);
  assert.equal(validAlts([alt('   ')]), false);
  assert.equal(validAlts([alt('x'.repeat(40))]), true);
  assert.equal(validAlts([alt('x'.repeat(41))]), false);
  assert.equal(validAlts([alt('ok', 12)]), true);
  assert.equal(validAlts([alt('ok', 13)]), false);
  assert.equal(validAlts([{ title: 'ok', stops: 'no' }]), false);
  assert.equal(validAlts([{ title: 'ok', stops: [{ lat: 1 }] }]), false);
  assert.equal(validAlts(null), false);
  assert.equal(validAlts({}), false);
});

test('alternative: rendere principale scambia, il vecchio principale prende il posto', () => {
  const main = [stop('Krujë')];
  const items = [{ title: 'Se piove', stops: [stop('Museo')] }, { title: 'Corta', stops: [stop('Caffè')] }];
  const r = swapWithMain(main, items, 0);
  assert.deepEqual(r.main.map((s) => s.name), ['Museo']);
  assert.deepEqual(r.items.map((a) => [a.title, a.stops[0].name]), [[OLD_MAIN_TITLE, 'Krujë'], ['Corta', 'Caffè']]);
  assert.equal(validAlts(r.items), true);
  assert.deepEqual(items[0].stops.map((s) => s.name), ['Museo']); // l'originale non cambia
  // principale vuoto: l'alternativa sparisce invece di diventare una voce vuota
  assert.deepEqual(swapWithMain([], items, 1).items.map((a) => a.title), ['Se piove']);
  // alternativa vuota o inesistente: niente scambio
  assert.equal(swapWithMain(main, [{ title: 'Vuota', stops: [] }], 0), null);
  assert.equal(swapWithMain(main, items, 5), null);
});

test('alternative: describeAlts riassume titoli e numero di tappe', () => {
  assert.equal(describeAlts([]), '');
  assert.equal(describeAlts([{ title: 'Se piove', stops: [stop('A'), stop('B')] }, { title: 'Corta', stops: [stop('C')] }]), '"Se piove" (2 tappe); "Corta" (1 tappa)');
});


// ---------- Costo delle tappe ----------
test('costo delle tappe: intero 0-500 facoltativo, somma nel riassunto, validazione nelle alternative', () => {
  assert.equal(validCost(undefined), true);
  assert.equal(validCost(0), true);
  assert.equal(validCost(500), true);
  for (const bad of [-1, 501, 2.5, '5', null, NaN]) assert.equal(validCost(bad), false, String(bad));
  assert.equal(stopCost({ cost: 12 }), 12);
  assert.equal(stopCost({}), 0);
  assert.equal(stopCost({ cost: 'x' }), 0);
  assert.equal(planCost([{ cost: 5 }, {}, { cost: 20 }]), 25);
  assert.equal(toCost('7,4'.replace(',', '.')), 7);
  assert.equal(toCost(9999), 500);
  assert.equal(toCost(-3), 0);
  assert.equal(toCost(''), 0);
  const stop = (o = {}) => ({ name: 'Kruja', lat: 41.5, lng: 19.8, dur: 60, ...o });
  assert.equal(planSummary([stop({ cost: 10 }), stop({ cost: 5 })], [10]).costEur, 15);
  assert.equal(validAlts([{ title: 'A', stops: [stop({ cost: 30 })] }]), true);
  assert.equal(validAlts([{ title: 'A', stops: [stop()] }]), true); // vecchie tappe senza cost
  assert.equal(validAlts([{ title: 'A', stops: [stop({ cost: 501 })] }]), false);
  assert.equal(validAlts([{ title: 'A', stops: [stop({ cost: 1.5 })] }]), false);
});

test('tripCost: somma dei costEur dei riassunti, vecchi riassunti senza costEur contano 0, dice su quanti piani', () => {
  assert.deepEqual(tripCost({ s1: summ({ costEur: 20 }), s2: summ({ costEur: 5 }), s3: summ() }), { total: 25, plans: 3 });
  assert.deepEqual(tripCost({}), { total: 0, plans: 0 });
  assert.deepEqual(tripCost(undefined), { total: 0, plans: 0 });
});

// ---------- Riordina le tappe ----------
const P = (lat, lng, o = {}) => ({ name: `${lat},${lng}`, lat, lng, dur: 30, tag: '', ...o });

test('bestOrder: ordine già migliore, nessun guadagno', () => {
  const stops = [P(41.40, 19.82), P(41.50, 19.82), P(41.60, 19.82)]; // in fila verso nord
  const r = bestOrder(stops, CONFIG.center, A_START);
  assert.deepEqual(r.order, [0, 1, 2]);
  assert.equal(r.gainMin, 0);
  assert.equal(r.driveMin, r.baseDriveMin);
});

test('bestOrder: sistema un ordine a zig-zag e il guadagno è quello della guida risparmiata', () => {
  const a = P(41.40, 19.82); const b = P(41.50, 19.82); const c = P(41.60, 19.82);
  const r = bestOrder([c, a, b], CONFIG.center, A_START);
  const drive = (list) => list.reduce((t, x, i) => t + estDrive(i ? list[i - 1] : CONFIG.center, x), 0) + estDrive(list.at(-1), CONFIG.center);
  assert.equal(r.driveMin, drive([a, b, c])); // andata e ritorno: [a,b,c] e [c,b,a] costano uguale, vale il primo trovato
  assert.equal(r.baseDriveMin, drive([c, a, b]));
  assert.ok(r.gainMin >= 5);
});

test('bestOrder: la luce dopo il tramonto pesa, la sera presto pesa: a parità di guida vince l\'ordine giusto', () => {
  // due tappe alla stessa distanza da Tirana ma in direzioni opposte, partenza alle 15:30
  const luce = P(41.40, 19.60, { tag: 'luce', dur: 60 });
  const sera = P(41.25, 20.03, { tag: 'sera', dur: 60 });
  const neutro = P(41.33, 19.82, { dur: 30 });
  const r1 = bestOrder([sera, luce, neutro], CONFIG.center, 15 * 60 + 30);
  const names = r1.order.map((i) => [sera, luce, neutro][i].tag);
  assert.ok(names.indexOf('luce') < names.indexOf('sera'), names.join()); // la luce prima, la sera dopo
});

test('bestOrder: tappe 0 e 1, e oltre 8 tappe (vicino più vicino + 2-opt) non peggiora e dà una permutazione', () => {
  assert.deepEqual(bestOrder([], CONFIG.center, A_START), { order: [], driveMin: 0, gainMin: 0, baseDriveMin: 0 });
  assert.deepEqual(bestOrder([P(41.4, 19.8)], CONFIG.center, A_START).order, [0]);
  const line = Array.from({ length: 10 }, (_, i) => P(41.35 + i * 0.03, 19.82));
  const shuffled = [5, 0, 9, 3, 7, 1, 8, 2, 6, 4].map((i) => line[i]);
  const r = bestOrder(shuffled, CONFIG.center, A_START);
  assert.deepEqual([...r.order].sort((x, y) => x - y), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(r.driveMin <= r.baseDriveMin && r.gainMin > 0);
  const same = bestOrder(line, CONFIG.center, A_START); // già in fila: al più si guadagna qualche minuto di arrotondamento nel rientro
  assert.ok(same.gainMin < 5, `guadagno ${same.gainMin}`);
});

// ---------- Giudizio rispetto al turno ----------
test('judgePlan: rosso se sfora il turno, giallo con avvisi di luce, sera o durata, verde altrimenti', () => {
  const tl = (arr, end) => ({ items: arr.map(([arrive, depart]) => ({ arrive, depart })), end });
  const a = [{ name: 'Rovine', tag: 'luce' }];
  const rosso = judgePlan({ part: 'A', stops: a, timeline: tl([[600, 700]], A_END + 25), backMin: 30 });
  assert.equal(rosso.level, 'rosso');
  assert.equal(rosso.reason, 'Sfori le 13:00 di 25 minuti');
  const lontano = judgePlan({ part: 'A', stops: [{ name: 'X', tag: '' }], timeline: tl([[600, 700]], 12 * 60), backMin: 90 });
  assert.equal(lontano.level, 'rosso');
  const giallo = judgePlan({ part: 'B', stops: a, timeline: tl([[16 * 60 + 20, 17 * 60]], 17 * 60), backMin: 60 });
  assert.equal(giallo.level, 'giallo');
  assert.equal(giallo.reason, 'La tappa Rovine ha bisogno di luce ma ne riparti alle 17:00');
  const sera = judgePlan({ part: 'B', stops: [{ name: 'Bar', tag: 'sera' }], timeline: tl([[15 * 60 + 30, 16 * 60]], 16 * 60), backMin: 20 });
  assert.equal(sera.level, 'giallo');
  assert.match(sera.reason, /meglio di sera ma arrivi alle 15:30/);
  const lungo = judgePlan({ part: 'A', stops: [{ name: 'X', tag: '' }], timeline: tl([[560, 700]], A_START + IDEAL_MAX + 10), backMin: 20 });
  assert.equal(lungo.level, 'giallo');
  assert.match(lungo.reason, /oltre le 3 h 30 ideali/);
  const verde = judgePlan({ part: 'A', stops: [{ name: 'X', tag: '' }], timeline: tl([[560, 700]], 12 * 60), backMin: 20 });
  assert.equal(verde.level, 'verde');
  assert.deepEqual(verde.reasons, []);
});

// ---------- Scomposizione del costo dei turni e proposta di scambio ----------
test('scheduleBreakdown: scheduleCost resta la somma dei termini, uguale a prima', () => {
  const far = summ({ durMin: 240, lightMin: 120, startCell: cell(40.9, 19.9), endCell: cell(41.5, 19.6) });
  const map = { satA: far, satB: summ({ eveningMin: 100 }), sunA: summ({ durMin: 150 }), sunB: far };
  const b = scheduleBreakdown(map);
  assert.equal(b.cost, scheduleCost(map));
  assert.ok(Math.abs(b.cost - (b.driveMin + 100 * b.overMin + b.penalty)) < 1e-9);
  assert.ok(b.driveMin > 0 && b.overMin > 0 && b.penalty > 0);
  // con tutti uguali e vicini non c'è nessuno sforamento né penalità
  const calm = scheduleBreakdown({ satA: summ({ durMin: 150 }), satB: summ({ durMin: 150 }), sunA: summ({ durMin: 150 }), sunB: summ({ durMin: 150 }) });
  assert.equal(calm.overMin, 0);
  assert.equal(calm.penalty, 0);
});

const DEADLINE = CONFIG.shifts.satA.start;
const BEFORE = '2026-12-01T10:00:00+01:00';
const slotsOf = (sm) => scheduleShifts(sm).slots;
const perm = (slots) => SEATS.map((x) => slots[x].shift).join();

test('swapProposal: miglioramento sopra soglia, con nuova fotografia e numeri positivi', () => {
  const basis = neutral();
  const now = neutral();
  now.s4 = summ({ durMin: 240, lightMin: 240 }); // adesso ha un piano tutto "serve luce": il pomeriggio non va
  assert.equal(perm(slotsOf(basis)), 'satA,satB,sunA,sunB');
  const r = swapProposal({ basis, summaries: now, now: BEFORE, deadline: DEADLINE });
  assert.ok(r, 'proposta attesa');
  assert.ok(r.gain >= SWAP_GAIN_MIN);
  assert.ok(Number.isInteger(r.overSaved) && Number.isInteger(r.driveSaved) && Number.isInteger(r.gain)); // guida e sforamenti possono anche peggiorare di poco: conta il costo totale
  assert.deepEqual(r.basis, basisOf(now));
  assert.notEqual(perm(slotsOf(r.basis)), perm(slotsOf(basis))); // l'assegnazione dalla nuova fotografia è diversa
  assert.equal(r.basis.s4.costEur, undefined); // la fotografia ha solo i campi dei turni
  assert.equal(sameBasis(r.basis, now), true);
});

test('swapProposal: sotto soglia, nessuna proposta', () => {
  const now = neutral();
  now.s1 = summ({ eveningMin: 10 }); // piccola penalità: meglio altrove, ma di poco
  assert.notEqual(perm(slotsOf(now)), perm(slotsOf(neutral())));
  const cur = scheduleBreakdown({ satA: now.s1, satB: now.s2, sunA: now.s3, sunB: now.s4 }).cost;
  assert.ok(cur - scheduleShifts(now).cost < SWAP_GAIN_MIN);
  assert.equal(swapProposal({ basis: neutral(), summaries: now, now: BEFORE, deadline: DEADLINE }), null);
});

test('swapProposal: stessa assegnazione, dopo la scadenza e basis mancante o incompleta', () => {
  const now = neutral();
  now.s4 = summ({ durMin: 240, lightMin: 240 });
  assert.equal(swapProposal({ basis: now, summaries: now, now: BEFORE, deadline: DEADLINE }), null); // la fotografia è già quella
  assert.equal(swapProposal({ basis: neutral(), summaries: now, now: DEADLINE, deadline: DEADLINE }), null); // dal momento dell'inizio
  assert.equal(swapProposal({ basis: neutral(), summaries: now, now: '2026-12-05T08:59:00+01:00', deadline: DEADLINE }) !== null, true);
  assert.equal(swapProposal({ basis: neutral(), summaries: now, now: '2026-12-05T09:01:00+01:00', deadline: DEADLINE }), null);
  assert.equal(swapProposal({ basis: undefined, summaries: now, now: BEFORE, deadline: DEADLINE }), null);
  assert.equal(swapProposal({ basis: null, summaries: now, now: BEFORE, deadline: DEADLINE }), null);
  assert.equal(swapProposal({ basis: { s1: summ() }, summaries: now, now: BEFORE, deadline: DEADLINE }), null);
  assert.equal(swapProposal({ basis: neutral(), summaries: { s1: summ() }, now: BEFORE, deadline: DEADLINE }), null);
});

test('scambio dei turni: voti del proprio posto, applicazione solo con 4 sì e prima della scadenza', () => {
  const pr = { basis: neutral(), votes: ['s1', 's2', 's3', 's4'] };
  assert.equal(withVote(['s1'], 's2', true).join(), 's1,s2');
  assert.equal(withVote(['s1', 's2'], 's2', true).join(), 's1,s2'); // nessun doppione
  assert.equal(withVote(['s1', 's2'], 's1', false).join(), 's2');
  assert.equal(canApplySwap({ viewer: 's1', proposal: pr, now: BEFORE, deadline: DEADLINE }), true);
  assert.equal(canApplySwap({ viewer: 's1', proposal: { ...pr, votes: ['s1', 's2', 's3'] }, now: BEFORE, deadline: DEADLINE }), false);
  assert.equal(canApplySwap({ viewer: 's1', proposal: pr, now: DEADLINE, deadline: DEADLINE }), false);
  assert.equal(canApplySwap({ viewer: 's1', proposal: { ...pr, applied: true }, now: BEFORE, deadline: DEADLINE }), false);
  assert.equal(canVoteSwap({ viewer: 's1', proposal: { ...pr, applied: true }, now: BEFORE, deadline: DEADLINE }), false);
  assert.equal(canVoteSwap({ viewer: 's1', proposal: pr, now: BEFORE, deadline: DEADLINE }), true);
});

test('bestOrder: conta il rientro a Tirana e, per il turno A, penalizza il finire oltre handoffMaxMin', () => {
  // due tappe: una vicina a Tirana e una lontana (oltre 60 minuti di guida); finire sulla lontana costa il rientro
  const near = P(41.36, 19.82, { dur: 60 });
  const far = P(41.85, 19.82, { dur: 60 });
  assert.ok(estDrive(far, CONFIG.center) > CONFIG.handoffMaxMin);
  const withBack = bestOrder([far, near], CONFIG.center, A_START);
  assert.equal(withBack.gainMin, 0); // andata e ritorno costano uguale senza vincolo di turno
  const rA = bestOrder([near, far], CONFIG.center, A_START, estDrive, { part: 'A' });
  assert.deepEqual(rA.order, [1, 0]); // per A si finisce vicino a Tirana
  const rB = bestOrder([near, far], CONFIG.center, B_START, estDrive, { part: 'B' });
  assert.equal(rB.gainMin, 0); // il turno B non ha la penalità del rientro
  assert.ok(rA.gainMin > 1000 && rA.driveMin === rA.baseDriveMin); // stessa guida, ma finisce vicino a Tirana
});
