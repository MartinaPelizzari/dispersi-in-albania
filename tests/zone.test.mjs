import test from 'node:test';
import assert from 'node:assert/strict';
import { bearing, haversine, classify, destination, sectorPolygon } from '../js/zone.js';
import { PLACES } from '../js/places.js';
import { CONFIG } from '../js/config.js';

const C = CONFIG.center;

test('bearing ai quattro confini (45, 135, 225, 315)', () => {
  for (const b of [45, 135, 225, 315, 0, 90, 180, 270]) {
    const p = destination(C, b, 50);
    assert.ok(Math.abs(bearing(C, p) - b) < 0.5, `bearing ${b}`);
    assert.ok(Math.abs(haversine(C, p) - 50) < 0.1);
  }
});

test('fasci centrali: dentro', () => {
  const t = { N: 0, E: 90, S: 180, O: 270 };
  for (const [z, b] of Object.entries(t)) {
    assert.equal(classify(destination(C, b, 40), z).level, 'dentro');
    assert.equal(classify(destination(C, b + 40, 40), z).level, 'dentro');
    assert.equal(classify(destination(C, b + 180, 40), z).ok, false);
  }
});

test('fascia urbana neutra per tutti', () => {
  for (const z of ['N', 'E', 'S', 'O']) {
    for (const b of [10, 100, 190, 280]) {
      const r = classify(destination(C, b, 2.5), z);
      assert.equal(r.level, 'urbana');
      assert.equal(r.ok, true);
    }
  }
});

test('oltre il raggio: fuori', () => {
  assert.equal(classify(destination(C, 0, CONFIG.radiusKm + 1), 'N').level, 'fuori');
  assert.equal(classify(destination(C, 0, CONFIG.radiusKm - 1), 'N').level, 'dentro');
});

test('tolleranza al confine: gradi e km', () => {
  // 3 gradi oltre il bordo a 40 km: dentro la tolleranza angolare
  assert.equal(classify(destination(C, 48, 40), 'N').level, 'confine');
  // 8 gradi oltre il bordo a 40 km: 40*sin(8) = 5.6 km, fuori
  assert.equal(classify(destination(C, 53, 40), 'N').level, 'fuori');
  // 7 gradi oltre ma a 5 km dal centro: 5*sin(7) = 0.6 km, tollerato per i km
  assert.equal(classify(destination(C, 52, 5), 'N').level, 'confine');
  assert.match(classify(destination(C, 48, 40), 'N').msg, /cavallo con la fetta Est/);
});

test('ogni luogo curato cade davvero nella sua fetta (dentro)', () => {
  assert.ok(PLACES.length >= 24);
  for (const p of PLACES) {
    const r = classify(p, p.zone);
    assert.equal(r.level, 'dentro', `${p.name}: ${r.level} (${r.msg})`);
  }
});

test('ogni luogo curato sta entro radiusKm da Tirana e nella fetta dichiarata', () => {
  assert.equal(CONFIG.radiusKm, 50);
  for (const p of PLACES) {
    const d = haversine(C, p);
    assert.ok(d <= CONFIG.radiusKm, `${p.name}: ${d.toFixed(1)} km da Tirana, oltre ${CONFIG.radiusKm}`);
    const r = classify(p, p.zone);
    assert.ok(r.ok, `${p.name} non è nella fetta ${p.zone}: ${r.msg}`);
  }
});

test('ogni fetta ha almeno 6 luoghi', () => {
  for (const z of ['N', 'E', 'S', 'O']) assert.ok(PLACES.filter((p) => p.zone === z).length >= 6, z);
});

test('poligono del settore: parte dal centro e arriva al raggio', () => {
  const poly = sectorPolygon('E');
  assert.deepEqual(poly[0], [C.lat, C.lng]);
  assert.ok(poly.length > 40);
  const last = { lat: poly.at(-1)[0], lng: poly.at(-1)[1] };
  assert.ok(Math.abs(haversine(C, last) - CONFIG.radiusKm) < 0.5);
});
