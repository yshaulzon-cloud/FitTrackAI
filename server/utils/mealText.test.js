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
  assert.strictEqual(meals.length, 580);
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

test('the app lines say household amounts, with the weight only for a food with no clear unit', () => {
  const m = mealPlans['1000-1500'][0].meals[0];
  assert.strictEqual(m.he, '2 ביצים קשות + מנת ירקות (150 גרם) + פרוסת לחם מלא');
  assert.strictEqual(m.en, '2 hard-boiled eggs + serving of vegetables (150 g) + 1 slice whole wheat bread');
  assert.ok(m.calories > 0 && m.protein > 0);
  for (const x of meals) { assert.strictEqual(x.he, mealText(x, 'he')); assert.strictEqual(x.en, mealText(x, 'en')); }
});

test('no part of any meal starts with a weight, in any language', () => {
  const weightFirst = /^\s*[\d.,/]+\s*(גרם|מ״ל|g |ml |克|毫升|ग्राम|मिली|গ্রাম|মিলি|غرام|مل |г |мл |گرام|ملی)/;
  for (const tag of TAGS) for (const m of meals) for (const p of mealParts(m, tag)) assert.ok(!weightFirst.test(p.text), `${tag}: ${p.text}`);
});

test('one is written as one and two as two ("ביצה אחת" / "2 ביצים")', () => {
  const eggs = (amount, tag) => mealParts({ parts: [{ id: 'areto:eggs', amount, unit: 'g', he: 'ביצים', en: 'egg' }] }, tag)[0].text;
  assert.deepStrictEqual([eggs(50, 'he'), eggs(100, 'he')], ['ביצה אחת', '2 ביצים']);
  assert.deepStrictEqual([eggs(50, 'en'), eggs(100, 'en')], ['1 egg', '2 eggs']);
  assert.deepStrictEqual([eggs(50, 'es'), eggs(100, 'es')], ['1 huevo', '2 huevos']);
  assert.deepStrictEqual([eggs(50, 'fr'), eggs(100, 'fr')], ['1 œuf', '2 œufs']);
});

test('a whole meal line reads back with every part, so it can be logged as one entry', () => {
  for (const tag of TAGS) for (const m of meals) {
    const line = mealText(m, tag);
    assert.ok(line.length <= 500, `${tag}: longer than a log entry may be: ${line}`);
    assert.strictEqual(estimator.parse(line).foods.length, m.parts.length, `${tag}: ${line}`);
  }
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

test('the line is written in the language: names from the database, the measures of the language', () => {
  const m = mealPlans['1000-1500'][0].meals[2]; // chicken breast 150 g + salad 200 g + olive oil 9 g
  assert.strictEqual(m.he, 'נתח חזה עוף (150 גרם) + קערת סלט ירקות (200 גרם) + 2 כפיות שמן זית');
  assert.strictEqual(mealText(m, 'es'), '1 trozo de pechuga de pollo (150 g) + 1 tazón de ensalada (200 g) + 2 cucharaditas de aceite de oliva');
  assert.strictEqual(mealText(m, 'zh'), '1块鸡胸肉(150克) + 1碗沙拉(200克) + 2茶匙橄榄油');
  assert.strictEqual(mealText(m, 'ru'), 'куриная грудка — кусок (150 г) + салат — миска (200 г) + оливковое масло (2 чайные ложки)');
  assert.ok(mealText(m, 'ar').includes('(150 غرام)'));
  // a drink is a cup, without millilitres
  const drink = meals.find((x) => x.parts.some((p) => p.id === 'areto:milk'));
  assert.ok(/כוס[^+]*חלב/.test(drink.he), drink.he);
  assert.ok(/cups? milk/.test(drink.en), drink.en);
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
  assert.ok(menu.meals[0].text.includes('telur'), menu.meals[0].text);
});
