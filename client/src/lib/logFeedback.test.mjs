import test from 'node:test';
import assert from 'node:assert/strict';
import { remainingLine, describeLogResult, restoreValuesOf } from './logFeedback.mjs';
import { HE, EN } from './testTr.mjs';

const target = { calories: 2210, protein: 150, carbs: 240, fat: 70 };
const res = (remaining, extra = {}) => ({
  meal: { description: '200 גרם חזה עוף', calories: 330, protein: 62, ...extra },
  target, remaining,
});

test('remaining line: calories and protein left', () => {
  assert.equal(remainingLine(res({ calories: 640, protein: 48 }), HE), 'נשארו 640 קלוריות, 48 ג׳ חלבון להיום');
  assert.equal(remainingLine(res({ calories: 640, protein: 48 }), EN), '640 kcal and 48 g protein left today');
});

test('remaining line: protein target already reached', () => {
  assert.equal(remainingLine(res({ calories: 300, protein: 0 }), HE), 'נשארו 300 קלוריות להיום · יעד החלבון הושג');
  assert.equal(remainingLine(res({ calories: 300, protein: -12 }), EN), '300 kcal left today · protein target reached');
});

test('remaining line: over the calorie target', () => {
  assert.equal(remainingLine(res({ calories: -290, protein: 20 }), HE), 'עברת את יעד היום ב-290 קלוריות · חסרים עוד 20 ג׳ חלבון');
  assert.equal(remainingLine(res({ calories: -290, protein: -5 }), EN), "290 kcal over today's target");
});

test('remaining line: exactly on the target counts as 0 left, not over', () => {
  assert.match(remainingLine(res({ calories: 0, protein: 10 }), HE), /^נשארו 0 קלוריות/);
});

test('no target (or an empty response) → no line, no NaN', () => {
  assert.equal(remainingLine({ meal: {}, target: null, remaining: null }, HE), null);
  assert.equal(remainingLine({ meal: {} }, EN), null);
  assert.equal(remainingLine(null, HE), null);
  assert.equal(remainingLine({ target: { calories: 0 }, remaining: { calories: 0, protein: 0 } }, HE), null);
});

test('describeLogResult: one line — what was added and its calories, nothing else when nothing was guessed', () => {
  const d = describeLogResult(res({ calories: 640, protein: 48 }), HE);
  assert.deepEqual(d, { text: 'נוסף: 200 גרם חזה עוף · 330 קלוריות', hasNotes: false });
  assert.equal(describeLogResult(res({ calories: 640, protein: 48 }), EN).text, 'Added: 200 גרם חזה עוף · 330 kcal');
});

test('describeLogResult: a long description is cut, so the line stays one line', () => {
  const long = 'שתי ביצים קשות, פרוסת לחם מלא עם גבינה צהובה וסלט ירקות גדול';
  const [head] = describeLogResult({ meal: { description: long, calories: 500 } }, HE).text.split('\n');
  assert.equal(head, 'נוסף: שתי ביצים קשות, פרוסת… · 500 קלוריות');
});

test('describeLogResult: an assumed amount is a short second line with the grams', () => {
  const d = describeLogResult(res({ calories: 100, protein: 10 }, {
    items: [
      { name: 'chicken breast', nameHe: 'חזה עוף', grams: 100, quantityAssumed: true, basis: 'default' },
      { name: 'rice', nameHe: 'אורז', grams: 150, quantityAssumed: false, basis: 'written' },
    ],
  }), HE);
  assert.equal(d.hasNotes, true);
  assert.equal(d.text.split('\n')[1], 'כמות משוערת: חזה עוף 100 ג׳');
  const e = describeLogResult(res({ calories: 1 }, { items: [{ name: 'rice', grams: 100, quantityAssumed: true }] }), EN);
  assert.equal(e.text.split('\n')[1], 'Amount assumed: rice 100 g');
});

test('describeLogResult: a bare number read as grams counts as a guessed amount', () => {
  const d = describeLogResult(res({ calories: 100 }, { items: [{ name: 'rice', nameHe: 'אורז', grams: 150, basis: 'grams-implied' }] }), HE);
  assert.equal(d.text.split('\n')[1], 'כמות משוערת: אורז 150 ג׳');
});

test('describeLogResult: unrecognised words are said to be not counted, a long list ends in +N', () => {
  const d = describeLogResult(res({ calories: 100 }, { unmatched: ['קינואה', 'סומסום', 'צ׳יה'] }), HE);
  assert.equal(d.text.split('\n')[1], 'לא נספר: קינואה, סומסום +1');
  assert.equal(describeLogResult(res({ calories: 1 }, { unmatched: ['quinoa'] }), EN).text.split('\n')[1], 'Not counted: quinoa');
});

test('describeLogResult: a food found by spelling correction says how it was read', () => {
  const d = describeLogResult(res({ calories: 100 }, { items: [{ name: 'milk', nameHe: 'חלב', grams: 244, fuzzy: true, written: 'חלבב' }] }), HE);
  assert.equal(d.text.split('\n')[1], 'נקרא: חלב');
});

test('describeLogResult: several notes stay on ONE short line, the two most important only', () => {
  const d = describeLogResult(res({ calories: 100 }, {
    unmatched: ['קינואה', 'סומסום'],
    items: [
      { name: 'rice', nameHe: 'אורז', grams: 150, quantityAssumed: true },
      { name: 'milk', nameHe: 'חלב', grams: 244, fuzzy: true, written: 'חלבב' },
    ],
  }), HE);
  assert.equal(d.text, 'נוסף: 200 גרם חזה עוף · 330 קלוריות\nלא נספר: קינואה +1 · משוער: אורז 150 ג׳');
  assert.equal(d.text.split('\n').length, 2);
});

test('restoreValuesOf keeps every stored value, so a chip / an undo does not re-estimate', () => {
  assert.deepEqual(
    restoreValuesOf({ description: 'x', calories: 412, protein: 31, carbs: 40, fat: 12, fiber: 5, englishName: 'Chicken', source: 'manual', _id: 'a' }),
    { calories: 412, protein: 31, carbs: 40, fat: 12, fiber: 5, englishName: 'Chicken', source: 'manual' },
  );
  assert.deepEqual(restoreValuesOf({ calories: 10 }), { calories: 10, protein: 0, carbs: 0, fat: 0, fiber: 0, englishName: null, source: 'database' });
});

