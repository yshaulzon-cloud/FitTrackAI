import test from 'node:test';
import assert from 'node:assert/strict';
import { fitSize, scaleItem, replaceItem, itemAt, totalsOf, fitsOneMeal, logPayload, parseAmount, MAX_SIDE } from './photoScan.mjs';
import { portionNumbers } from './foodPick.mjs';

test('the photo is shrunk to 1024 on its long side, never enlarged, shape kept', () => {
  assert.deepEqual(fitSize(4000, 3000), { width: 1024, height: 768 });
  assert.deepEqual(fitSize(3000, 4000), { width: 768, height: 1024 });
  assert.deepEqual(fitSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitSize(0, 0), { width: 0, height: 0 });
  assert.deepEqual(fitSize(5000, 1), { width: MAX_SIDE, height: 1 });
});

const rice = { name: 'Rice', grams: 200, calories: 260, protein: 5, carbs: 56, fat: 0.6 };

test('a new amount scales every number in proportion to the scanned item, so editing never drifts', () => {
  assert.deepEqual(scaleItem(rice, 100), { name: 'Rice', grams: 100, calories: 130, protein: 2.5, carbs: 28, fat: 0.3 });
  const back = scaleItem(rice, 200);
  assert.deepEqual(back, rice);
  // 150 g, then 250 g: both come from the scanned item, not from each other
  assert.equal(scaleItem(rice, 250).calories, 325);
  assert.equal(scaleItem(rice, 0).calories, 0);
  assert.deepEqual(scaleItem(rice, -5), rice);
  assert.deepEqual(scaleItem(rice, NaN), rice);
  assert.deepEqual(scaleItem({ name: 'x', grams: 0, calories: 10 }, 50), { name: 'x', grams: 0, calories: 10 });
});

test('a replaced food takes the database numbers for the same grams, and keeps them when the amount changes', () => {
  const quinoa = { cal: 120, p: 4.4, c: 21.3, f: 1.9, fb: 2.8 }; // per 100 g, as the food search returns it
  const item = replaceItem(quinoa, 150, 'Quinoa');
  const search = portionNumbers(quinoa, 150); // what the normal food search would log
  for (const k of ['grams', 'calories', 'protein', 'carbs', 'fat']) assert.equal(item[k], search[k], k);
  assert.equal(item.name, 'Quinoa');
  assert.equal(itemAt(item, 300).calories, portionNumbers(quinoa, 300).calories);
  assert.equal(itemAt(item, 300).name, 'Quinoa');
  // a row that was not replaced is still scaled from what the scan said
  assert.deepEqual(itemAt(rice, 100), scaleItem(rice, 100));
  // the new name is what goes into the log
  assert.match(logPayload([item], { unit: 'g' }).description, /Quinoa \(150 g\)/);
});

test('totals and the one-meal limits of the server', () => {
  const chicken = { name: 'Chicken', grams: 120, calories: 198, protein: 37, carbs: 0, fat: 4.3 };
  assert.deepEqual(totalsOf([rice, chicken]), { calories: 458, protein: 42, carbs: 56, fat: 4.9 });
  assert.deepEqual(totalsOf([]), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  assert.equal(fitsOneMeal({ calories: 3000, protein: 400, carbs: 600, fat: 300 }), true);
  assert.equal(fitsOneMeal({ calories: 3001, protein: 1, carbs: 1, fat: 1 }), false);
  assert.equal(fitsOneMeal({ calories: 100, protein: 1, carbs: 601, fat: 1 }), false);
});

test('what is saved: the foods as text, the checked numbers, marked as a photo estimate', () => {
  const chicken = { name: 'Chicken', grams: 120, calories: 198, protein: 37, carbs: 0, fat: 4.3 };
  assert.deepEqual(logPayload([rice, chicken], { unit: 'g' }), {
    description: 'Rice (200 g), Chicken (120 g)',
    nutrition: { calories: 458, protein: 42, carbs: 56, fat: 5, source: 'ai' },
  });
  assert.equal(logPayload([{ ...rice, name: 'אורז' }], { unit: 'ג׳' }).description, 'אורז (200 ג׳)');
  const long = Array.from({ length: 12 }, (_, i) => ({ ...rice, name: `Food number ${i} with a quite long name indeed` }));
  assert.ok(logPayload(long, { unit: 'g' }).description.length <= 480);
});

test('an amount typed by hand', () => {
  assert.equal(parseAmount('150'), 150);
  assert.equal(parseAmount(' 150 g '), 150);
  assert.equal(parseAmount('150 גרם'), 150);
  assert.equal(parseAmount('٢٠٠'), 200);
  assert.equal(parseAmount('150.7'), 150);
  for (const bad of ['', 'abc', '0', '-5', '3001', '12345', null, undefined, '1e3']) assert.equal(parseAmount(bad), null, String(bad));
});
