// Plan text that is stored in Hebrew (day names, rep targets, muscle groups, exercise names) and the menu lines:
// what each language shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { translateDayName } from './dayNames.mjs';
import { exerciseName, repsText } from './exerciseNames.mjs';
import { mealLine, itemLine, tagMeal, foodName, needsLocalText } from './mealLine.mjs';
import { testTr } from './testTr.mjs';

const HEBREW = /[א-ת]/;

test('a stored plan day name has no Hebrew left in another language', () => {
  for (const lang of ['en', 'es', 'ar']) {
    const tr = testTr(lang);
    for (const day of ["יום א' - Full Body A", "יום ב' - פלג גוף עליון (כוח)", "יום ג' - פלג גוף תחתון (היפרטרופיה)", "יום ד' - אירובי קל + ליבה"]) {
      assert.doesNotMatch(translateDayName(day, false, tr), HEBREW, `${lang}: ${day}`);
    }
  }
  assert.equal(translateDayName("יום ב' - Full Body B", true, testTr('he')), "יום ב' - Full Body B");
});

test('rep targets with a Hebrew unit are written in the app language', () => {
  const es = testTr('es');
  assert.equal(repsText('8-12', false, es), '8-12');
  assert.equal(repsText('45-60 שניות', false, es), '45-60 s');
  assert.equal(repsText('30-45 דקות', false, es), '30-45 minutos');
  assert.doesNotMatch(repsText('לאורך היום', false, es), HEBREW);
  assert.equal(repsText('45-60 שניות', true, testTr('he')), '45-60 שניות');
});

test('the plan lines the server writes in Hebrew only still get an English name', () => {
  for (const name of ['הליכה מהירה / אופניים', 'אימון Full Body קל או אירובי בינוני', '10,000 צעדים']) {
    assert.doesNotMatch(exerciseName(name, false), HEBREW, name);
    assert.equal(exerciseName(name, true), name);
  }
});

test('menu lines: the local text only for the language it was written in', () => {
  const meal = tagMeal({
    he: '100 גרם ביצה', en: '100 g egg', text: '100 g huevo',
    items: [{ name: { he: '100 גרם ביצה', en: '100 g egg', text: '100 g huevo' } }],
  }, 'es');
  assert.equal(mealLine(meal, 'he'), '100 גרם ביצה');
  assert.equal(mealLine(meal, 'en'), '100 g egg');
  assert.equal(mealLine(meal, 'es'), '100 g huevo');
  assert.equal(mealLine(meal, 'fr'), '100 g egg'); // a menu kept from another language
  assert.equal(itemLine(meal.items[0], 'es'), '100 g huevo');
  assert.equal(itemLine(meal.items[0], 'ar'), '100 g egg');
  assert.equal(needsLocalText('he'), false);
  assert.equal(needsLocalText('es'), true);
});

test('a searched food is named in the language that was asked for', () => {
  const food = { name: 'arroz', nameHe: 'אורז', nameEn: 'rice' };
  assert.equal(foodName(food, false), 'arroz');
  assert.equal(foodName(food, true), 'אורז');
  assert.equal(foodName({ name: 'אורז', nameHe: 'אורז', nameEn: 'rice' }, false), 'rice'); // a server that ignores ?lang=
});
