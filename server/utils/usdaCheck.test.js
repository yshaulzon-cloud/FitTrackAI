// What is left of the USDA guard. The main check ("every value equals its source record") moved to
// utils/foodSourceValues.test.js in Dec 2026: every food copied from an official record carries exactly that
// record's values, for all sources, without needing the source files. This file keeps three audit regressions.
//
// Run: cd server && node --test utils/usdaCheck.test.js
const test = require('node:test');
const assert = require('node:assert');
const { FOOD_DB } = require('./calculations');

test('the corrected entries hold per-100 g values (they used to hold one portion or a different product)', () => {
  const by = (k) => FOOD_DB.find((x) => x.keys.includes(k));
  assert.strictEqual(by('טחינה').cal, 592);
  assert.strictEqual(by('חלבון').cal, 352);
  assert.strictEqual(by('חומוס').cal, 237);
  assert.strictEqual(by('whey'), by('אבקת חלבון'), 'one protein-powder entry, not two');
});

test('no entry has more fibre than carbohydrate (impossible; USDA carbs include fibre)', () => {
  const bad = FOOD_DB.filter((e) => (e.fb || 0) > e.c).map((e) => e.keys[0]);
  assert.deepStrictEqual(bad, []);
});
