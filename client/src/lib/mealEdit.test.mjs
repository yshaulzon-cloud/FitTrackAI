// Run with:  node --test src/lib/mealEdit.test.mjs   (from client/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureItems, totalsOf, scaleItem, itemFromFood, setItemGrams, removeItem, addFood, replaceWithFood, rebuildMeal, applyMealToMenu, logValuesOf } from './mealEdit.mjs';

const item = (he, grams, calories, protein, carbs, fat) => ({ name: { he, en: he + '-en' }, grams, calories, protein, carbs, fat, estimated: false });
const meal = { type: 'lunch', he: 'עוף + אורז', en: 'chicken + rice', calories: 500, protein: 40, carbs: 50, fat: 10, items: [item('עוף', 150, 250, 35, 0, 6), item('אורז', 200, 250, 5, 50, 4)] };
const rice = { name: 'קינואה', cal: 120, p: 4.4, c: 21, f: 1.9, fb: 2.8 };

test('ensureItems: uses the server items, or wraps the whole meal in one item', () => {
  assert.equal(ensureItems(meal), meal.items);
  const legacy = ensureItems({ he: 'x', en: 'y', calories: 300, protein: 20, carbs: 30, fat: 10 });
  assert.equal(legacy.length, 1);
  assert.deepEqual(totalsOf(legacy), { calories: 300, protein: 20, carbs: 30, fat: 10 });
  assert.equal(legacy[0].estimated, true);
});

test('scaleItem: nutrition scales with the weight', () => {
  const half = scaleItem(meal.items[0], 75);
  assert.deepEqual([half.grams, half.calories, half.protein, half.fat], [75, 125, 18, 3]);
  const dbl = scaleItem(meal.items[1], 400);
  assert.deepEqual([dbl.calories, dbl.carbs], [500, 100]);
});

test('scaleItem clamps silly weights and never divides by zero', () => {
  assert.equal(scaleItem(meal.items[0], 0).grams, 5);
  assert.equal(scaleItem(meal.items[0], 99999).grams, 2000);
  assert.ok(Number.isFinite(scaleItem({ ...meal.items[0], grams: 0 }, 50).calories));
});

test('itemFromFood: per-100g values at the chosen weight, not estimated', () => {
  const it = itemFromFood(rice, 150);
  assert.deepEqual([it.grams, it.calories, it.protein, it.carbs, it.fat, it.estimated], [150, 180, 7, 32, 3, false]);
});

test('edit operations return new arrays and never mutate', () => {
  const copy = JSON.parse(JSON.stringify(meal.items));
  setItemGrams(meal.items, 0, 300); removeItem(meal.items, 0); addFood(meal.items, rice); replaceWithFood(meal.items, 1, rice);
  assert.deepEqual(meal.items, copy);
});

test('replaceWithFood keeps the portion size; addFood appends; removeItem drops', () => {
  const rep = replaceWithFood(meal.items, 1, rice);
  assert.equal(rep[1].grams, 200);
  assert.equal(rep[1].calories, 240);
  assert.equal(rep[0], meal.items[0]);
  assert.equal(addFood(meal.items, rice, 50).length, 3);
  assert.equal(removeItem(meal.items, 0).length, 1);
});

test('rebuildMeal: totals equal the sum of the items, text follows the items, flagged edited', () => {
  const items = replaceWithFood(setItemGrams(meal.items, 0, 300), 1, rice);
  const m = rebuildMeal(meal, items);
  assert.deepEqual(totalsOf(items), { calories: m.calories, protein: m.protein, carbs: m.carbs, fat: m.fat });
  assert.equal(m.he, 'עוף + קינואה (200 גרם)'); // a food from the search carries its weight
  assert.equal(m.en, 'עוף-en + קינואה (200 g)');
  assert.equal(m.edited, true);
  assert.equal(m.type, 'lunch');
});

test('removing every item gives an empty (zero) meal rather than NaN', () => {
  const m = rebuildMeal(meal, []);
  assert.deepEqual(logValuesOf(m), { calories: 0, protein: 0, carbs: 0, fat: 0 });
});

test('applyMealToMenu recomputes the menu totals and leaves other meals alone', () => {
  const menu = { totalCalories: 900, meals: [{ type: 'breakfast', calories: 400, protein: 20, carbs: 40, fat: 10 }, meal] };
  const edited = rebuildMeal(meal, setItemGrams(meal.items, 0, 75));
  const out = applyMealToMenu(menu, 1, edited);
  assert.equal(out.meals[0], menu.meals[0]);
  assert.equal(out.totalCalories, 400 + edited.calories);
  assert.equal(menu.meals[1], meal); // input untouched
});

import { menuHasUserState } from './mealEdit.mjs';
test('menuHasUserState: eaten today or edited meals protect the menu from a rebuild', () => {
  const menu = { meals: [{ type: 'lunch' }, { type: 'dinner' }] };
  assert.equal(menuHasUserState(menu, { date: 'D', idxs: [] }, 'D'), false);
  assert.equal(menuHasUserState(menu, { date: 'D', idxs: [0] }, 'D'), true);
  assert.equal(menuHasUserState(menu, { date: 'OLD', idxs: [0] }, 'D'), false); // yesterday's ticks do not count
  assert.equal(menuHasUserState({ meals: [{ edited: true }] }, { date: 'D', idxs: [] }, 'D'), true);
  assert.equal(menuHasUserState(null, null, 'D'), false);
});

import { countOf, stepCount, setItemCount, fillForms, measureWords } from './mealEdit.mjs';

const egg = {
  name: { he: '2 ביצים', en: '2 eggs' }, grams: 100, calories: 155, protein: 13, carbs: 1, fat: 11,
  measure: {
    by: 'count', per: 50, split: false,
    he: { food: 'ביצים', line: { one: 'ביצה אחת', other: '{n} ביצים' }, amount: { other: '{n}' }, numbers: {}, decimal: '.' },
    en: { food: 'egg', line: { one: '1 egg', other: '{n} eggs' }, amount: { other: '{n}' }, numbers: {}, decimal: '.' },
  },
};
const milk = {
  name: { he: 'כוס חלב', en: '1 cup milk', text: '1 taza de leche', textLang: 'es' }, grams: 244, calories: 146, protein: 8, carbs: 12, fat: 8,
  measure: {
    by: 'count', per: 244, split: true,
    he: { food: 'חלב', line: { one: 'כוס חלב', other: '{n} כוסות חלב', part: '{n} כוס חלב', 1.5: 'כוס וחצי חלב' }, amount: { one: 'כוס', other: '{n} כוסות', part: '{n} כוס' }, numbers: { 0.75: 'שלושת רבעי' }, decimal: '.' },
    en: { food: 'milk', line: { one: '1 cup milk', other: '{n} cups milk', part: '{n} cup milk' }, amount: { one: '1 cup', other: '{n} cups', part: '{n} cup' }, numbers: { 0.75: '3/4' }, decimal: '.' },
    text: { food: 'leche', line: { one: '{n} taza de leche', other: '{n} tazas de leche', part: '{n} taza de leche' }, amount: { other: '{n} tazas' }, numbers: { 0.75: '3/4' }, decimal: ',' },
  },
};
const rice2 = {
  name: { he: 'כוס אורז (160 גרם)', en: '1 cup rice (160 g)' }, grams: 160, calories: 208, protein: 4, carbs: 45, fat: 0,
  measure: { by: 'grams', he: { food: 'אורז', line: 'אורז ({g} גרם)' }, en: { food: 'rice', line: 'rice ({g} g)' } },
};

test('a counted food moves by whole units and its line follows ("2 ביצים" → "ביצה אחת")', () => {
  assert.equal(countOf(egg), 2);
  const one = setItemCount([egg], 0, stepCount(egg, -1))[0];
  assert.deepEqual([one.grams, one.name.he, one.name.en, one.calories], [50, 'ביצה אחת', '1 egg', 78]);
  assert.equal(stepCount(one, -1), 1); // never below one
  const back = setItemCount([one], 0, stepCount(one, 1))[0];
  assert.deepEqual([back.grams, back.name.he, back.calories, back.protein], [100, '2 ביצים', 155, 13]); // no rounding drift
});

test('a split measure goes by quarters below one and halves above it, in each language', () => {
  assert.equal(stepCount(milk, 1), 1.5);
  const less = setItemCount([milk], 0, stepCount(milk, -1))[0];
  assert.deepEqual([less.grams, less.name.he, less.name.en, less.name.text], [183, 'שלושת רבעי כוס חלב', '3/4 cup milk', '3/4 taza de leche']);
  const more = setItemCount([milk], 0, 1.5)[0];
  assert.deepEqual([more.name.he, more.name.text], ['כוס וחצי חלב', '1,5 tazas de leche']);
  assert.equal(fillForms(milk.measure.he, milk.measure.he.amount, 0.75, 'he'), 'שלושת רבעי כוס');
});

test('a weighed food is changed in grams and rewritten with its weight', () => {
  const [more] = setItemGrams([rice2], 0, 170);
  assert.deepEqual([more.name.he, more.name.en], ['אורז (170 גרם)', 'rice (170 g)']);
});

test('measureWords: Hebrew, the language of the meal, else English', () => {
  assert.equal(measureWords(milk, 'he').words.food, 'חלב');
  assert.equal(measureWords(milk, 'es').words.food, 'leche');
  assert.equal(measureWords(milk, 'fr').words.food, 'milk');
});

test('rebuildMeal: menu items keep their wording, a searched food gets its weight in the app language', () => {
  const items = addFood([egg, { ...milk }], { name: 'quinoa', nameHe: 'קינואה', nameEn: 'quinoa', textLang: 'es', cal: 120, p: 4, c: 21, f: 2 }, 100);
  const m = rebuildMeal({ type: 'breakfast' }, items, { gramWord: 'g' });
  assert.equal(m.he, '2 ביצים + כוס חלב + קינואה (100 גרם)');
  assert.equal(m.text, '2 eggs + 1 taza de leche + quinoa (100 g)');
});
