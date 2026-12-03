// Composite dishes and recipes (task 8): the Ministry of Health recipes and the FNDDS dishes are `derived` records,
// with the values as the source published them; the Israeli dishes people write are covered. Works without the
// source files. Run: cd server && node --test utils/foodDishes.test.js
const test = require('node:test');
const assert = require('node:assert');
const catalog = require('../data/foods/catalog');
const { resolveName } = require('../data/foods/resolve');
const { FOODS } = require('../data/foods');
const { estimateNutrition } = require('./calculations');

// name people write -> what it must resolve to (a curated food id, or a catalog record id) and a plausible range
const DISHES = [
  ['שקשוקה', 'areto:shakshuka', 60, 200],
  ['סביח', 'areto:sabich', 150, 350],
  ["ג'חנון", 'areto:jachnun', 250, 450],
  ["ג'חנון תימני", 'areto:jachnun', 250, 450],
  ['מלאווח', 'areto:malawach', 250, 450],
  ['מלוואח', 'areto:malawach', 250, 450],
  ['בורקס', 'areto:burekas', 250, 450],
  ['בורקס גבינה', 'areto:cheese-burekas', 250, 450],
  ['בורקס תפוחי אדמה', 'areto:potato-burekas', 200, 450],
  ['בורקס תרד', 'moh:3014', 200, 400],
  ['בורקס בשר', 'moh:3004', 200, 400],
  ['קובה', 'areto:kubbeh', 120, 350],
  ['קובה סלק', 'areto:beet-kubbeh', 80, 300],
  ["מג'דרה", 'areto:mujadara', 100, 220],
  ["מוג'דרה", 'areto:mujadara', 100, 220],
  ['חמין', 'areto:cholent', 150, 350],
  ['שניצל', 'areto:schnitzel', 180, 330],
  ['פתיתים', 'areto:ptitim', 100, 220],
  ['קציצות', 'areto:meatballs', 120, 280],
  ['סלט ישראלי', 'areto:salad', 10, 80],
  ['טבולה', 'moh:3093', 30, 150],
  ['מלבי', 'areto:malabi', 50, 200],
  ['קוגל', 'areto:jerusalem-kugel', 120, 320],
  ['לביבות', 'moh:3538', 100, 320],
];

for (const [name, id, lo, hi] of DISHES) {
  test(`the dish "${name}" resolves to ${id}, with a plausible energy value`, () => {
    const r = resolveName(name);
    assert.ok(r, `"${name}" resolves to nothing`);
    assert.strictEqual(r.id, id);
    const kcal = r.food ? r.food.per100g.kcal : r.record.v[0];
    assert.ok(kcal >= lo && kcal <= hi, `${name}: ${kcal} kcal per 100 g is outside ${lo}-${hi}`);
  });
}

test('a dish record from an official source is `derived` and keeps the published values (recipes are not recomputed)', () => {
  for (const [, id] of DISHES) {
    if (!id.startsWith('moh:')) continue;
    const r = catalog.byId(id);
    assert.strictEqual(r.derived, true, `${id} should be a derived record`);
  }
  const derivedFoods = FOODS.filter((f) => f.confidence === 'derived');
  assert.ok(derivedFoods.length >= 100, `only ${derivedFoods.length} curated foods are derived`);
  for (const f of derivedFoods) assert.ok(['fndds', 'moh'].includes(f.source.db), `${f.id}: derived but not from FNDDS or a Ministry of Health recipe`);
});

test('the catalog holds the recipes and the dishes: about 1,400 Ministry of Health recipes and the FNDDS dishes', () => {
  const recs = catalog.records();
  const mohRecipes = recs.filter((r) => r.src[0] === 'moh' && r.derived).length;
  const fndds = recs.filter((r) => r.src[0] === 'fndds' && r.derived).length;
  assert.ok(mohRecipes >= 1200, `only ${mohRecipes} MoH recipes`);
  assert.ok(fndds >= 5000, `only ${fndds} FNDDS dishes`);
  assert.ok(recs.filter((r) => r.derived).length > 6000);
});

test('dish or ingredients, never both: "חביתה מ-3 ביצים" counts the three eggs once (and no extra omelette)', () => {
  for (const text of ['חביתה מ-3 ביצים', 'חביתה עם 3 ביצים', 'חביתה ו-3 ביצים']) {
    const e = estimateNutrition(text);
    assert.strictEqual(e.items.length, 1, `${text}: ${JSON.stringify(e.items)}`);
    assert.strictEqual(e.items[0].grams, 150, text);
  }
  const alone = estimateNutrition('חביתה');
  assert.strictEqual(alone.items.length, 1);
  assert.notStrictEqual(alone.items[0].name, 'eggs', 'an omelette on its own is the omelette');
});
