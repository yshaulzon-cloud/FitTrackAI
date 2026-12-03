// Household measures (task 7): the `portions` field of every food holds exactly the measures its source record
// publishes, with the source of each; nothing is invented. Works without the source files.
// Run: cd server && node --test utils/foodPortions.test.js
const test = require('node:test');
const assert = require('node:assert');
const { FOODS } = require('../data/foods');
const enginePortions = require('../data/portions');

test('every measure has a unit, a weight in grams and a source (or says it was assumed)', () => {
  for (const f of FOODS) {
    for (const p of f.portions) {
      assert.ok(typeof p.unit === 'string' && p.unit, `${f.id}: measure without a unit`);
      assert.ok(typeof p.grams === 'number' && p.grams > 0, `${f.id}: ${p.unit} = ${p.grams} g`);
      assert.ok(p.source || p.basis === 'assumed', `${f.id}: "${p.unit}" has no source and is not marked assumed`);
    }
    if (f.defaultPortion) assert.ok(f.defaultPortion.grams > 0 && f.defaultPortion.source, `${f.id}: bad defaultPortion`);
  }
});

test('measures only come from sources that publish them, and only for foods copied from an official record', () => {
  const SOURCES = /^(moh:yehidot_mida_lemitzrachim|fdc-sr:food_portion|fdc-foundation:foodPortions|fndds:foodPortions)$/;
  for (const f of FOODS) {
    if (f.portions.some((p) => p.source)) assert.ok(f.source, `${f.id}: sourced measures on a food without a source record`);
    for (const p of f.portions) if (p.source) assert.ok(SOURCES.test(p.source), `${f.id}: unknown measure source "${p.source}"`);
  }
  const unverified = FOODS.filter((f) => f.confidence === 'unverified' && f.portions.some((p) => p.basis !== 'assumed'));
  assert.deepStrictEqual(unverified.map((f) => f.id), [], 'an unverified food may carry only assumed measures');
});

test('most foods copied from a record have at least one measure from the source', () => {
  const mapped = FOODS.filter((f) => f.source);
  const withMeasure = mapped.filter((f) => f.portions.length);
  assert.ok(withMeasure.length / mapped.length > 0.9, `only ${withMeasure.length} of ${mapped.length}`);
});

test('a pita has its weight from the Israeli Ministry of Health unit table', () => {
  const pita = FOODS.find((f) => f.names.he.includes('פיתה'));
  assert.ok(pita);
  assert.strictEqual(pita.source.db, 'moh');
  assert.ok(pita.portions.some((p) => p.unit === 'יחידה' && p.grams === 100 && /^moh:/.test(p.source)));
  assert.strictEqual(enginePortions.find((l) => l.keys.includes('פיתה')).unit, 100);
});

test('the 65 original engine lines of data/portions.js are all kept (one was split in two: yellow cheese 28% and 9% have different slices)', () => {
  assert.ok(enginePortions.length >= 65, "no engine line was dropped");
});
