// A suggested-menu meal written in every language from the food names of the database (utils/mealText.js, task 2h).
// Run: cd server && node --test utils/mealText.test.js
const test = require('node:test');
const assert = require('node:assert');
const { mealPlans } = require('../data/mealPlans');
const { FOODS } = require('../data/foods');
const { mealText, mealParts } = require('./mealText');
const { withItems, withItemsForMenu } = require('./mealItems');
const { estimator } = require('./calculations');

const TAGS = ['he', 'en', 'en-US', 'en-GB', 'en-AU', 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id'];
const meals = Object.values(mealPlans).flat().flatMap((p) => p.meals);

test('every part of every meal is a food of the database with an amount (the meal is data, not text)', () => {
  const ids = new Set(FOODS.map((f) => f.id));
  assert.strictEqual(meals.length, 150);
  for (const m of meals) {
    assert.ok(Array.isArray(m.parts) && m.parts.length >= 1);
    // the Hebrew line is made of the same parts, in the same order
    assert.strictEqual(m.he.split(' + ').length, m.parts.length, m.he);
    for (const p of m.parts) {
      assert.ok(ids.has(p.id), `${p.id} is not a food`);
      assert.ok(p.amount > 0 && ['g', 'ml'].includes(p.unit), JSON.stringify(p));
    }
  }
});

test('the Hebrew and English lines and the computed numbers are unchanged by the parts', () => {
  const m = mealPlans['1000-1500'][0].meals[0];
  assert.strictEqual(m.he, '100 גרם ביצה קשה + 150 גרם ירקות + 30 גרם לחם מלא');
  assert.strictEqual(m.en, '100 g hard-boiled egg + 150 g vegetables + 30 g whole wheat bread');
  assert.ok(m.calories > 0 && m.protein > 0);
});

for (const tag of TAGS) {
  test(`${tag}: every part of every meal reads back through the free-text reader as the same food and the same grams`, () => {
    const bad = [];
    for (const m of meals) {
      for (const p of mealParts(m, tag)) {
        assert.ok(p.text && p.name, `${tag}: ${p.id} has no text`);
        const r = estimator.parse(p.text);
        const ok = r.foods.length === 1 && r.foods[0].entry.id === p.id && Math.abs(r.foods[0].grams - p.amount) <= 1;
        if (!ok) bad.push(`${p.text} → ${r.foods.map((f) => `${f.entry.id} ${f.grams}`).join(', ') || 'nothing'} (wanted ${p.id} ${p.amount})`);
      }
    }
    assert.deepStrictEqual(bad.slice(0, 10), [], `${bad.length} parts do not read back`);
  });
}

test('the line is written in the language: names from the database, the unit of the language, no hand-typed text', () => {
  const m = mealPlans['1000-1500'][0].meals[2]; // 150 g chicken breast + 200 g salad + 10 g olive oil
  assert.strictEqual(mealText(m, 'es'), '150 g pechuga de pollo + 200 g ensalada + 10 g aceite de oliva');
  assert.strictEqual(mealText(m, 'zh'), '150克鸡胸肉 + 200克沙拉 + 10克橄榄油');
  // Hebrew too can be derived (the database name of the food: "סלט"), the hand-written line ("סלט ירקות") stays in `he`
  assert.strictEqual(mealText(m, 'he'), '150 גרם חזה עוף + 200 גרם סלט + 10 גרם שמן זית');
  assert.strictEqual(m.he, '150 גרם חזה עוף + 200 גרם סלט ירקות + 10 גרם שמן זית');
  assert.ok(/^150 غرام /.test(mealText(m, 'ar')));
  assert.ok(/^150 г /.test(mealText(m, 'ru')));
  // a drink is in millilitres
  const drink = meals.find((x) => x.parts.some((p) => p.unit === 'ml'));
  assert.ok(/(ml|мл|مل|毫升|मिली|মিলি|ملی)/.test(mealText(drink, 'es') + mealText(drink, 'ru') + mealText(drink, 'ar') + mealText(drink, 'zh')));
});

test('withItems with a language adds text and the item names in that language; without it nothing is added', () => {
  const m = mealPlans['1000-1500'][0].meals[0];
  const plain = withItems(m);
  assert.ok(!('text' in plain));
  assert.deepStrictEqual(Object.keys(plain.items[0].name), ['he', 'en']);
  const fr = withItems(m, 'fr');
  assert.strictEqual(fr.text, mealText(m, 'fr'));
  assert.strictEqual(fr.items.length, m.parts.length);
  fr.items.forEach((it, i) => { assert.strictEqual(it.name.text, mealParts(m, 'fr')[i].text); assert.ok(it.name.food); assert.ok(it.name.he && it.name.en); });
  // the plan itself is never changed (menu plans are shared)
  assert.ok(!('text' in m) && !('items' in m));
  const menu = withItemsForMenu({ id: 1, meals: [m] }, 'id');
  assert.ok(menu.meals[0].text.includes('gram') || menu.meals[0].text.includes(' g '));
});
