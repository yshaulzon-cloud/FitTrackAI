import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultGrams, parseGrams, portionNumbers, shareOfTarget, pickPayload } from './foodPick.mjs';

const chicken = { name: 'חזה עוף', nameHe: 'חזה עוף', nameEn: 'chicken breast', cal: 165, p: 31, c: 0, f: 3.6, fb: 0, serving: null };
const egg = { name: 'ביצים', nameHe: 'ביצים', nameEn: 'eggs', cal: 155, p: 13, c: 1.1, f: 11, fb: 0, serving: 50 };

test('the quantity opens at one serving when the food has one, else 100 g', () => {
  assert.equal(defaultGrams(egg), 50);
  assert.equal(defaultGrams(chicken), 100);
  assert.equal(defaultGrams(null), 100);
});

test('typed grams: whole numbers 1–2000 only', () => {
  assert.equal(parseGrams('150'), 150);
  assert.equal(parseGrams(' 12,6 '), 13);
  for (const bad of ['', '   ', 'abc', '0', '-5', '2001', null, undefined, 'NaN']) assert.equal(parseGrams(bad), null, String(bad));
});

test('the numbers scale with the weight (200 g chicken breast = 2 × 165 kcal)', () => {
  const n = portionNumbers(chicken, 200);
  assert.equal(n.calories, 330);
  assert.equal(n.protein, 62);
  assert.equal(n.fat, 7);
  assert.equal(portionNumbers(egg, 100).calories, 155);
  assert.equal(portionNumbers(egg, 50).calories, 78);
});

test('share of the target — and no division by zero when no target is loaded', () => {
  assert.equal(shareOfTarget(330, 2200), 15);
  assert.equal(shareOfTarget(62, 150), 41);
  for (const t of [0, null, undefined, NaN, -1]) assert.equal(shareOfTarget(330, t), null);
});

test('the log payload carries the exact numbers shown, a readable description and the English name', () => {
  const p = pickPayload(chicken, 200, HE);
  assert.equal(p.description, '200 גרם חזה עוף');
  assert.deepEqual(p.nutrition, { calories: 330, protein: 62, carbs: 0, fat: 7, fiber: 0, englishName: 'chicken breast', source: 'database' });
  assert.equal(pickPayload(chicken, 200, EN).description, '200 g chicken breast');
  // a food with only one name still gets a description
  assert.equal(pickPayload({ ...chicken, nameHe: null, nameEn: null }, 100, HE).description, '100 גרם חזה עוף');
});

import { SUGGESTION_LIMIT, capSuggestions, unitChoices, gramsForUnit, stepCount, countText } from './foodPick.mjs';
import { HE, EN } from './testTr.mjs';

test('suggestions are capped at five, whatever the server sent', () => {
  assert.equal(SUGGESTION_LIMIT, 5);
  assert.equal(capSuggestions(Array.from({ length: 8 }, (_, i) => i)).length, 5);
  assert.deepEqual(capSuggestions([1, 2]), [1, 2]);
  assert.deepEqual(capSuggestions(null), []);
  assert.deepEqual(capSuggestions(undefined), []);
});

test('measure chips come from the food: an egg has a unit, rice a cup (which is also its serving, shown once)', () => {
  const eggs = { serving: 50, units: { unit: 50 } };
  assert.deepEqual(unitChoices(eggs, HE.tr).map((c) => [c.key, c.label, c.grams]), [['unit', 'יחידה', 50]]);
  const rice = { serving: 158, units: { cup: 158 } };
  assert.deepEqual(unitChoices(rice, EN.tr).map((c) => [c.key, c.label, c.grams]), [['cup', 'cup', 158]]);
});

test('measure chips: specific measures first, then a serving that is not the same weight, then nothing for a food with none', () => {
  const tahini = { serving: 30, units: { tbsp: 15, tsp: 5 } };
  assert.deepEqual(unitChoices(tahini, HE.tr).map((c) => c.key), ['tbsp', 'tsp', 'serving']);
  assert.deepEqual(unitChoices({ serving: null, units: null }, HE.tr), []);
  assert.deepEqual(unitChoices(null, HE.tr), []);
  assert.deepEqual(unitChoices({ serving: 0, units: { cup: 0, unit: -3 } }, HE.tr), []);
});

test('n measures → grams, rounded and kept inside 1–2000 g', () => {
  assert.equal(gramsForUnit(50, 2), 100);
  assert.equal(gramsForUnit(158, 1.5), 237);
  assert.equal(gramsForUnit(14.5, 1), 15);
  assert.equal(gramsForUnit(1.2, 0.5), 1);          // never 0
  assert.equal(gramsForUnit(500, 10), 2000);        // never above the limit
});

test('− / + on the count: whole steps for pieces, half steps for cups and spoons, never below one step', () => {
  const egg = unitChoices({ units: { unit: 50 } }, HE.tr)[0];
  const cup = unitChoices({ units: { cup: 158 } }, HE.tr)[0];
  assert.equal(stepCount(egg, 1, +1), 2);
  assert.equal(stepCount(egg, 1, -1), 1);
  assert.equal(stepCount(cup, 1, +1), 1.5);
  assert.equal(stepCount(cup, 0.5, -1), 0.5);
  assert.equal(stepCount(cup, 12, +1), 12.5);        // 12.5 cups = 1975 g, still allowed
  assert.equal(stepCount(cup, 12.5, +1), 12.5);      // 13 cups = 2054 g: capped
  const big = unitChoices({ units: { unit: 900 } }, HE.tr)[0];
  assert.equal(stepCount(big, 2, +1), 2);            // 3 × 900 g > 2000 g
});

test('the count is written the way people say it', () => {
  assert.equal(countText(1, true), '1');
  assert.equal(countText(0.5, true), '½');
  assert.equal(countText(1.5, false), '1½');
  assert.equal(countText(3, false), '3');
});
