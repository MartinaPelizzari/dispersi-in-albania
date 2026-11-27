import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mealPrompt } from '../js/prompts.js';

// I testi per l'AI non devono contenere segnaposto rimasti non interpolati
test('mealPrompt: pranzo e cena senza segnaposto, con la preposizione giusta', () => {
  const ctx = { zone: 'N', meal: { id: 'sat-pranzo', kind: 'pranzo', day: 'sat' }, lastStop: { name: 'Krujë', lat: 41.51, lng: 19.79 } };
  for (const kind of ['pranzo', 'cena']) {
    const p = mealPrompt(ctx, kind);
    assert.ok(!p.includes('${'), `${kind}: segnaposto non interpolato`);
    assert.ok(p.includes("dall'ultima tappa"), kind);
  }
  assert.match(mealPrompt(ctx, 'pranzo'), /si riparte alle 15:00/);
  assert.match(mealPrompt({ ...ctx, lastStop: null }, 'cena'), /guida da Tirana/);
});
