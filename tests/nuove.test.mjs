import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import {
  mapsLink, mapyLink, planLinks, planGoogleLinks, tiranaRoute, tiranaLinks, tiranaGoogleLinks, MAPY_MAX_WAYPOINTS, mapyCoords, estWalk, estDrive, inTirana, validPlace, canCreatePlace, canEditPlace, canPickPlace, canDeletePlace, tiranaLabel,
  scheduleBreakdown, scheduleCost, bestOrder, startPoint, A_START, cellPoint, checkConstraints, TIRANA_MAX,
  UNLOCK_NEEDED, unlockList, shiftUnlocked, isRevealed, nextUnlockStep, canVoteUnlock, withUnlock, anyUnlocked, canReadSlot, canReadMeal, canVoteSwap, canApplySwap, swapProposal, scheduleShifts,
  validAlts, swapWithMain, SEATS,
} from '../js/logic.js';

const P = (lat, lng, extra = {}) => ({ lat, lng, name: 'x', dur: 30, ...extra });

// ---------- Casa ----------
test('CONFIG: casa e giornata a Tirana', () => {
  assert.deepEqual(CONFIG.home, { lat: 41.332, lng: 19.828, label: 'Casa' }); // arrotondata: la precisa sta nel documento del viaggio
  assert.equal(CONFIG.tiranaDay, '2026-12-07');
  assert.equal(tiranaLabel(), 'Lunedì 7 dicembre a Tirana');
  assert.equal(tiranaLabel(null), 'Giornata a Tirana');
  assert.deepEqual(CONFIG.center, { lat: 41.3275, lng: 19.8187 }); // il centro delle fette non cambia
});

test('costi: la partenza del turno A e il rientro dopo B usano la casa, non il centro', () => {
  const far = { startCell: { lat: 833, lng: 397 }, endCell: { lat: 833, lng: 397 }, durMin: 120, lightMin: 0, eveningMin: 0 };
  const map = { satA: far, satB: far, sunA: far, sunB: far };
  const viaHome = scheduleBreakdown(map);
  const viaHomeExplicit = scheduleBreakdown(map, CONFIG.home);
  const viaCenter = scheduleBreakdown(map, CONFIG.center);
  assert.equal(viaHome.cost, viaHomeExplicit.cost);
  const p = cellPoint(far.startCell);
  assert.equal(viaHome.driveMin - viaCenter.driveMin, 2 * (estDrive(CONFIG.home, p) - estDrive(CONFIG.center, p)) + 2 * (estDrive(p, CONFIG.home) - estDrive(p, CONFIG.center)));
  assert.equal(scheduleCost(map), viaHome.cost);
});

test('bestOrder: partenza e ritorno a casa (end di default), il rientro conta', () => {
  const stops = [P(41.40, 19.83), P(41.34, 19.83), P(41.37, 19.83)];
  const r = bestOrder(stops, CONFIG.home, A_START);
  const drive = (l) => l.reduce((t, x, i) => t + estDrive(i ? l[i - 1] : CONFIG.home, x), 0) + estDrive(l.at(-1), CONFIG.home);
  assert.equal(r.driveMin, drive(r.order.map((i) => stops[i])));
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  assert.equal(r.driveMin, Math.min(...perms.map((o) => drive(o.map((i) => stops[i]))))); // andata e ritorno: due versi equivalenti
  assert.ok(r.driveMin < drive(stops) || r.order.join() === '0,1,2');
});

test('startPoint: A da casa; B dal pranzo, poi dalla consegna, poi da casa (anche a turno non noto)', () => {
  const lunch = { lat: 41.5, lng: 19.9 }; const ho = { lat: 41.4, lng: 19.8 };
  assert.equal(startPoint({ part: 'A', lunch }), CONFIG.home);
  assert.equal(startPoint({ part: null }), CONFIG.home);
  assert.equal(startPoint({ part: 'B', lunch, handoffPoint: ho }), lunch);
  assert.equal(startPoint({ part: 'B', handoffPoint: ho }), ho);
  assert.equal(startPoint({ part: 'B' }), CONFIG.home);
});

test('checkConstraints: il messaggio dice casa', () => {
  assert.match(checkConstraints({ kind: 'A', endMin: 780, driveMin: 90 }).warnings.join(' '), /casa/);
});

// ---------- Link Google Maps ----------
const pts = (n, base = 41.4) => Array.from({ length: n }, (_, i) => ({ lat: base + i * 0.001, lng: 19.8 + i * 0.001, name: `T${i + 1}` }));

test('mapsLink: formato con origine, tappe, destinazione e modo', () => {
  const [l] = mapsLink({ origin: CONFIG.home, stops: pts(2), destination: { lat: 41.5, lng: 19.9 }, mode: 'driving' });
  assert.equal(l.url, 'https://www.google.com/maps/dir/?api=1&origin=41.332000,19.828000&destination=41.500000,19.900000&waypoints=41.400000,19.800000%7C41.401000,19.801000&travelmode=driving');
  assert.equal(l.part, 1); assert.equal(l.parts, 1);
  const [w] = mapsLink({ origin: CONFIG.home, stops: [], destination: { lat: 41.5, lng: 19.9 }, mode: 'walking' });
  assert.equal(w.url, 'https://www.google.com/maps/dir/?api=1&origin=41.332000,19.828000&destination=41.500000,19.900000&travelmode=walking'); // senza tappe niente waypoints
  assert.deepEqual(mapsLink({ origin: null, stops: [], destination: null }), []);
});

test('mapsLink: origine omessa se non c\'è', () => {
  const [l] = mapsLink({ stops: pts(1), destination: { lat: 41.5, lng: 19.9 } });
  assert.ok(!l.url.includes('origin='));
  assert.match(l.url, /destination=41\.500000,19\.900000&waypoints=41\.400000,19\.800000&travelmode=driving$/);
});

test('mapsLink: fino a 9 tappe intermedie un solo link, oltre si divide e la parte dopo parte dall\'ultima della precedente', () => {
  const dest = { lat: 42, lng: 20 };
  assert.equal(mapsLink({ origin: CONFIG.home, stops: pts(9), destination: dest }).length, 1);
  const two = mapsLink({ origin: CONFIG.home, stops: pts(10), destination: dest });
  assert.equal(two.length, 2);
  assert.deepEqual(two.map((l) => [l.part, l.parts]), [[1, 2], [2, 2]]);
  const wp = (u) => (u.match(/waypoints=([^&]*)/)?.[1] || '').split('%7C').filter(Boolean);
  assert.equal(wp(two[0].url).length, 9);
  // la parte 2 parte dall'ultima tappa della parte 1 (la 10ª) e arriva alla destinazione
  assert.match(two[0].url, /destination=41\.409000,19\.809000/);
  assert.match(two[1].url, /origin=41\.409000,19\.809000&destination=42\.000000,20\.000000/);
  assert.ok(!two[1].url.includes('waypoints='));
  const big = mapsLink({ origin: CONFIG.home, stops: pts(25), destination: dest });
  assert.equal(big.length, 3);
  for (const l of big) assert.ok(wp(l.url).length <= 9);
  assert.ok(big[0].url.includes('%7C') && !big[0].url.includes('|')); // pipe codificato
});

test('planLinks: turno A parte da casa, B e turno non noto senza origine; destinazione l\'ultima tappa', () => {
  const s = pts(3);
  const a = planGoogleLinks(s, { part: 'A' })[0].url;
  assert.match(a, /origin=41\.332000,19\.828000&destination=41\.402000,19\.802000&waypoints=41\.400000,19\.800000%7C41\.401000,19\.801000/);
  for (const part of ['B', null]) assert.ok(!planGoogleLinks(s, { part })[0].url.includes('origin='));
  assert.deepEqual(planGoogleLinks([], { part: 'A' }), []);
});

// ---------- Giornata a Tirana ----------
test('Tirana: percorso ottimale a piedi, parte e torna a casa', () => {
  const H = CONFIG.home;
  const places = [P(H.lat + 0.02, H.lng, { name: 'lontano' }), P(H.lat + 0.005, H.lng, { name: 'vicino' }), P(H.lat + 0.012, H.lng, { name: 'medio' })];
  const r = tiranaRoute({ places, mode: 'walk', startMin: 600 });
  // tre posti in fila: andata e ritorno hanno lo stesso costo nei due versi, il percorso è quello senza zig-zag
  const names = r.items.map((x) => x.place.name).join();
  assert.ok(['vicino,medio,lontano', 'lontano,medio,vicino'].includes(names), names);
  const seq = r.items.map((x) => x.place);
  assert.equal(r.items[0].arrive, 600 + estWalk(H, seq[0]));
  assert.equal(r.items[1].arrive, r.items[0].depart + estWalk(seq[0], seq[1]));
  assert.equal(r.backAt, r.items.at(-1).depart + estWalk(seq[2], H)); // ritorno a casa
  assert.equal(r.totalMin, r.backAt - 600);
  assert.equal(r.moveMin, estWalk(H, seq[0]) + estWalk(seq[0], seq[1]) + estWalk(seq[1], seq[2]) + estWalk(seq[2], H));
  const zigzag = estWalk(H, places[0]) + estWalk(places[0], places[1]) + estWalk(places[1], places[2]) + estWalk(places[2], H);
  assert.ok(r.moveMin < zigzag);
});

test('Tirana: stima a piedi (4,5 km/h, fattore 1,3) e in macchina, costo totale, link a piedi', () => {
  const a = { lat: 41.3315, lng: 19.8279 }; const b = { lat: 41.3315 + 0.045, lng: 19.8279 }; // circa 5 km in linea d'aria
  const km = 0.045 * 111.19;
  assert.equal(estWalk(a, b), Math.round(km * 1.3 / 4.5 * 60));
  const places = [P(41.34, 19.83, { cost: 10 }), P(41.345, 19.835, { cost: 5 }), P(41.35, 19.84)];
  const w = tiranaRoute({ places, mode: 'walk' });
  const d = tiranaRoute({ places, mode: 'drive' });
  assert.equal(w.costTotal, 15);
  assert.equal(w.items[0].arrive - 600 > 0, true);
  assert.ok(w.moveMin > d.moveMin); // a piedi si impiega di più
  const [l] = tiranaGoogleLinks(w);
  assert.match(l.url, /origin=41\.332000,19\.828000&destination=41\.332000,19\.828000&waypoints=.*&travelmode=walking$/);
  assert.match(tiranaGoogleLinks(d)[0].url, /travelmode=driving$/);
  assert.deepEqual(tiranaRoute({ places: [], mode: 'walk' }).items, []);
  assert.deepEqual(tiranaGoogleLinks(tiranaRoute({ places: [] })), []);
});

test('Tirana: più di 9 posti dividono il link, fino a 40 posti il calcolo regge', () => {
  const many = Array.from({ length: TIRANA_MAX }, (_, i) => P(41.33 + (i % 8) * 0.004, 19.82 + Math.floor(i / 8) * 0.004, { name: `p${i}` }));
  const r = tiranaRoute({ places: many });
  assert.equal(new Set(r.order).size, TIRANA_MAX);
  assert.ok(tiranaGoogleLinks(r).length > 1);
});

test('Tirana: raggio di 8 km dal centro e validità dei dati', () => {
  assert.equal(inTirana({ lat: 41.3275, lng: 19.8187 }), true);
  assert.equal(inTirana({ lat: 41.5, lng: 19.8187 }), false);
  const ok = { name: 'Bunk\'Art', lat: 41.33, lng: 19.83, dur: 60, by: 's1', picked: false, at: 'x' };
  assert.equal(validPlace(ok), true);
  assert.equal(validPlace({ ...ok, cost: 12, note: 'ok' }), true);
  for (const bad of [{ cost: 501 }, { cost: 1.5 }, { dur: 2 }, { dur: 481 }, { name: '' }, { name: 'x'.repeat(81) }, { lat: 42.5 }, { by: 's9' }, { picked: 'si' }, { note: 'x'.repeat(161) }, { extra: 1 }]) assert.equal(validPlace({ ...ok, ...bad }), false, JSON.stringify(bad));
  const { by, ...noBy } = ok;
  assert.equal(validPlace(noBy), false);
});

test('Tirana: crea l\'autore, modifica l\'autore, "Da vedere" chiunque, toglie l\'autore', () => {
  const old = { name: 'X', lat: 41.33, lng: 19.83, dur: 60, by: 's1', picked: false, at: 'x' };
  assert.equal(canCreatePlace({ viewer: 's1', place: old }), true);
  assert.equal(canCreatePlace({ viewer: 's2', place: old }), false); // non a nome di un altro
  assert.equal(canEditPlace({ viewer: 's1', old, place: { ...old, dur: 90 } }), true);
  assert.equal(canEditPlace({ viewer: 's2', old, place: { ...old, dur: 90, by: 's2' } }), false);
  assert.equal(canEditPlace({ viewer: 's1', old, place: { ...old, by: 's2' } }), false);
  assert.equal(canPickPlace({ viewer: 's3', old, place: { ...old, picked: true } }), true);
  assert.equal(canPickPlace({ viewer: 's3', old, place: { ...old, picked: true, dur: 15 } }), false); // gli altri toccano solo picked
  assert.equal(canDeletePlace({ viewer: 's1', old }), true);
  assert.equal(canDeletePlace({ viewer: 's2', old }), false);
});

// ---------- Sblocco a voto ----------
test('sblocco: 2 persone diverse, la stessa persona due volte non basta, documento vecchio senza unlock', () => {
  assert.equal(UNLOCK_NEEDED, 2);
  assert.equal(shiftUnlocked(undefined, 'satA'), false);
  assert.equal(shiftUnlocked({}, 'satA'), false);
  assert.equal(shiftUnlocked({ satA: ['s1'] }, 'satA'), false);
  assert.equal(shiftUnlocked({ satA: ['s1', 's1'] }, 'satA'), false);
  assert.equal(shiftUnlocked({ satA: ['s1', 's2'] }, 'satA'), true);
  assert.deepEqual(unlockList({ satA: ['s1', 'x', 's1'] }, 'satA'), ['s1']);
  assert.equal(shiftUnlocked({ satA: ['s1', 's2'] }, 'satB'), false);
});

test('sblocco: nessuno sblocco a orario, 4 voti rivelano tutto', () => {
  const slots = { s1: { shift: 'satA' }, s2: { shift: 'satB' }, s3: { shift: 'sunA' }, s4: { shift: 'sunB' } };
  const base = { slots, votes: {}, unlock: {}, shifts: CONFIG.shifts, now: new Date('2030-01-01T00:00:00Z'), viewer: 's2', owner: 's1' };
  assert.equal(canReadSlot(base), false);
  assert.equal(canReadSlot({ ...base, votes: { s1: true, s2: true, s3: true, s4: true } }), true);
  assert.equal(isRevealed({ unlock: {}, votes: { s1: true, s2: true, s3: true }, shift: 'satA' }), false);
  assert.equal(isRevealed({ unlock: { satB: ['s1', 's3'] }, votes: {}, shift: 'satB' }), true);
});

test('sblocco: il passo successivo è il primo turno non sbloccato, ma si può sbloccare qualsiasi turno', () => {
  assert.equal(nextUnlockStep(undefined), 'satA');
  assert.equal(nextUnlockStep({ satA: ['s1', 's2'] }), 'satB');
  assert.equal(nextUnlockStep({ satA: ['s1', 's2'], satB: ['s1'] }), 'satB');
  assert.equal(nextUnlockStep({ satA: ['s1', 's2'], satB: ['s1', 's2'], sunA: ['s1', 's2'], sunB: ['s3', 's4'] }), null);
  assert.equal(canVoteUnlock({ viewer: 's1', shift: 'sunB', unlock: {}, on: true }), true); // anche fuori ordine
});

test('sblocco: voto proprio, ritirabile sotto i 2, non ritirabile da 2 in poi, solo a turni assegnati', () => {
  assert.equal(canVoteUnlock({ viewer: 's1', shift: 'satA', unlock: {}, on: true, scheduled: false }), false); // prima dei turni
  assert.equal(canVoteUnlock({ viewer: null, shift: 'satA', unlock: {}, on: true }), false);
  assert.equal(canVoteUnlock({ viewer: 's1', shift: 'boh', unlock: {}, on: true }), false);
  assert.equal(canVoteUnlock({ viewer: 's1', shift: 'satA', unlock: { satA: ['s1'] }, on: false }), true); // sotto i 2: si ritira
  assert.equal(canVoteUnlock({ viewer: 's2', shift: 'satA', unlock: { satA: ['s1'] }, on: false }), false); // non il voto altrui
  assert.equal(canVoteUnlock({ viewer: 's1', shift: 'satA', unlock: { satA: ['s1', 's2'] }, on: false }), false); // definitivo
  assert.deepEqual(withUnlock({ satA: ['s1'] }, 'satA', 's2', true).satA, ['s1', 's2']);
  assert.deepEqual(withUnlock(undefined, 'satB', 's3', true), { satB: ['s3'] });
  assert.deepEqual(withUnlock({ satA: ['s1'] }, 'satA', 's1', false).satA, []);
});

test('scambio dei turni: solo prima di sabato 09:00 e finché nessun turno è sbloccato', () => {
  const proposal = { basis: {}, votes: ['s1', 's2', 's3', 's4'] };
  const base = { viewer: 's1', proposal, now: new Date('2026-12-01T00:00:00Z'), deadline: CONFIG.shifts.satA.start };
  assert.equal(canVoteSwap(base), true);
  assert.equal(canApplySwap(base), true);
  assert.equal(canVoteSwap({ ...base, unlock: { satB: ['s2'] } }), true); // un solo voto (ritirabile) non blocca lo scambio
  assert.equal(canVoteSwap({ ...base, unlock: { satB: ['s2', 's3'] } }), false); // un turno davvero sbloccato (2 voti) sì
  assert.equal(canApplySwap({ ...base, unlock: { satA: ['s2', 's3'] } }), false);
  assert.equal(canVoteSwap({ ...base, unlock: {} }), true);
  assert.equal(anyUnlocked({ satA: [] }), false);
  assert.equal(anyUnlocked({ satA: ['s1'] }), false);
  assert.equal(anyUnlocked({ satA: ['s1', 's2'] }), true);
  assert.equal(canVoteSwap({ ...base, now: new Date('2026-12-05T09:00:00+01:00') }), false);
  const cell = { startCell: { lat: 833, lng: 397 }, endCell: { lat: 833, lng: 397 }, durMin: 120, lightMin: 0, eveningMin: 0 };
  const far = { ...cell, startCell: { lat: 850, lng: 410 }, endCell: { lat: 850, lng: 410 } };
  const basis = { s1: cell, s2: cell, s3: cell, s4: cell };
  const sums = { s1: far, s2: cell, s3: cell, s4: cell };
  const p = swapProposal({ basis, summaries: { s1: cell, s2: far, s3: far, s4: far }, now: base.now, deadline: base.deadline, unlock: { satA: ['s1'] } });
  assert.equal(p, null);
  assert.ok(scheduleShifts(sums));
});

// ---------- manualOrder e dati vecchi ----------
test('manualOrder: facoltativo nelle alternative (solo true), le alternative vecchie restano valide', () => {
  const stop = { name: 'A', lat: 41.3, lng: 19.8, dur: 60 };
  assert.equal(validAlts([{ title: 'Se piove', stops: [stop] }]), true); // formato di prima
  assert.equal(validAlts([{ title: 'Se piove', stops: [stop], manualOrder: true }]), true);
  assert.equal(validAlts([{ title: 'Se piove', stops: [stop], manualOrder: false }]), false);
  assert.equal(validAlts([{ title: 'Se piove', stops: [stop], manualOrder: 'x' }]), false);
});

test('swapWithMain: l\'ordine manuale segue le tappe, e senza il campo tutto come prima', () => {
  const s = (n) => ({ name: n });
  const r = swapWithMain([s('a')], [{ title: 'Alt', stops: [s('b')], manualOrder: true }], 0, false);
  assert.deepEqual(r.main, [s('b')]);
  assert.equal(r.mainManual, true);
  assert.equal(r.items[0].manualOrder, undefined);
  const r2 = swapWithMain([s('a')], [{ title: 'Alt', stops: [s('b')] }], 0, true);
  assert.equal(r2.mainManual, false);
  assert.equal(r2.items[0].manualOrder, true);
  assert.equal(swapWithMain([], [{ title: 'Alt', stops: [s('b')] }], 0).items.length, 0);
});

test('riassunto e piano nel formato attuale restano validi (nessun campo nuovo obbligatorio)', async () => {
  const { planSummary, validStop } = await import('../js/logic.js');
  const stops = [{ name: 'A', lat: 41.3, lng: 19.8, dur: 60, tag: '', note: '' }, { name: 'B', lat: 41.4, lng: 19.9, dur: 30, tag: 'luce', note: '', cost: 5 }];
  assert.ok(stops.every(validStop));
  assert.deepEqual(Object.keys(planSummary(stops, [10])).sort(), ['costEur', 'durMin', 'endCell', 'eveningMin', 'lightMin', 'startCell']);
  assert.equal(SEATS.length, 4);
});

test('mapyLink: formato dei percorsi condivisi, coordinate codificate come il sito, auto e a piedi', () => {
  // Valori attesi presi dai reindirizzamenti di mapy.com/fnc/v1/route
  assert.equal(mapyCoords([{ lng: 19.828, lat: 41.332 }, { lng: 19.8, lat: 41.4 }, { lng: 19.75, lat: 41.45 }, { lng: 19.7, lat: 41.5 }]), '99UdxwiGaVbuowia6w99I8Iwip-099B6hwj2jE');
  assert.equal(mapyCoords([{ lng: 14.4606, lat: 50.0878 }, { lng: 14.3681, lat: 50.0292 }]), '9hGZKxXxVR9gtg1xXfDt');
  const [l] = mapyLink({ origin: { lat: 41.332, lng: 19.828 }, stops: [{ lat: 41.4, lng: 19.8 }, { lat: 41.45, lng: 19.75 }], destination: { lat: 41.5, lng: 19.7 } });
  assert.equal(l.url, 'https://mapy.com/zakladni?planovani-trasy&rs=coor&ri=&rs=coor&ri=&rs=coor&ri=&rs=coor&ri=&rc=99UdxwiGaVbuowia6w99I8Iwip-099B6hwj2jE&mrp=%7B%22c%22%3A111%7D&navigate=1');
  const [w] = mapyLink({ stops: [], destination: { lat: 41.5, lng: 19.7 }, mode: 'walking' });
  assert.equal(w.url, 'https://mapy.com/zakladni?planovani-trasy&rs=&ri=&rs=coor&ri=&rc=99B6hwj2jE&mrp=%7B%22c%22%3A131%7D&navigate=1');
  assert.deepEqual(mapyLink({ destination: null }), []);
});

test('mapyLink: oltre 15 tappe intermedie il link si divide; planLinks e tiranaLinks usano Mapy.com', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ lat: 41 + i / 100, lng: 19.5 + i / 100 }));
  const parts = mapyLink({ origin: null, stops: many.slice(0, -1), destination: many.at(-1) });
  assert.equal(parts.length, 2);
  assert.equal(parts[0].url.split('rs=coor').length - 1, MAPY_MAX_WAYPOINTS + 1);
  assert.ok(parts[1].url.includes(`&rc=${mapyCoords([many[15]]).slice(0, 10)}`));
  const s = [{ lat: 41.4, lng: 19.8 }, { lat: 41.41, lng: 19.81 }];
  assert.match(planLinks(s, { part: 'A' })[0].url, /^https:\/\/mapy\.com\/zakladni\?planovani-trasy&rs=coor/);
  assert.match(planLinks(s, { part: 'B' })[0].url, /planovani-trasy&rs=&ri=&rs=coor/);
  const r = tiranaRoute({ places: [{ id: 'a', name: 'A', lat: 41.33, lng: 19.82, dur: 30 }], mode: 'walk' });
  assert.match(tiranaLinks(r)[0].url, /%3A131%7D/);
});

test('pasti sulla strada: punto successivo, deviazione e testo, senza rivelare la direzione', async () => {
  const L = await import('../js/logic.js');
  const { mealPrompt } = await import('../js/prompts.js');
  const cell = (lat, lng) => ({ lat: Math.round(lat * 20), lng: Math.round(lng * 20) });
  const sm = (a, b) => ({ startCell: cell(...a), endCell: cell(...b), durMin: 180, lightMin: 0, eveningMin: 0 });
  const basis = { s1: sm([41.6, 19.7], [41.7, 19.6]), s2: sm([41.0, 19.9], [40.9, 20.0]), s3: sm([41.3, 20.2], [41.3, 20.3]), s4: sm([41.3, 19.4], [41.3, 19.3]) };
  const slots = L.scheduleShifts(basis).slots;
  const seatB = L.SEATS.find((s) => slots[s].shift === 'satB');
  const seatA = L.SEATS.find((s) => slots[s].shift === 'satA');
  assert.deepEqual(L.mealNextPoint('sat-pranzo', { basis }), L.cellPoint(basis[seatB].startCell));
  assert.deepEqual(L.mealFromPoint('sat-pranzo', { basis }), L.cellPoint(basis[seatA].endCell));
  assert.deepEqual(L.mealNextPoint('sat-cena', { basis, home: { lat: 1, lng: 2 } }), { lat: 1, lng: 2 });
  assert.equal(L.mealNextPoint('sat-pranzo', { basis: null }), null);
  // un posto a metà strada non allunga, uno fuori strada sì
  const from = { lat: 41.3, lng: 19.8 }; const next = { lat: 41.5, lng: 19.8 };
  assert.ok(L.mealDetour(from, { lat: 41.4, lng: 19.8 }, next) <= 1);
  const far = L.mealDetour(from, { lat: 41.4, lng: 20.3 }, next);
  assert.ok(far > L.MEAL_ON_WAY_MIN);
  assert.equal(L.mealDetourLabel(3, 'pranzo'), 'Sulla strada del pomeriggio');
  assert.equal(L.mealDetourLabel(3, 'cena'), 'Sulla strada di casa');
  assert.match(L.mealDetourLabel(far, 'pranzo'), /^Allunga il viaggio del pomeriggio di circa \d+ minuti$/);
  assert.equal(L.mealDetourLabel(null, 'pranzo'), null);
  // Gemini riceve il punto solo se c'è, e gli si chiede di non nominarlo
  const base = { meal: { day: 'sat' }, lastStop: { name: 'X', lat: 41.3, lng: 19.8 } };
  assert.ok(!mealPrompt(base, 'pranzo').includes('riparte da'));
  const p = mealPrompt({ ...base, mealNext: next }, 'pranzo');
  assert.match(p, /riparte da un'area intorno a \(41\.50, 19\.80\)/);
  assert.match(p, /Non nominare quel punto/);
  assert.ok(!/\$\{|undefined/.test(p));
});
