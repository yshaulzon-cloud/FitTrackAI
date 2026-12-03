// Tests for the USDA loaders on known records. Every expected number below was copied from the
// raw source files by a separate read (grep of the SR Legacy CSV rows; the one-food-per-line JSON
// lines of Foundation and FNDDS printed directly), not from the loader's output. Read 29.11.2026.
// Tests skip themselves when the downloads are absent (FOOD_SOURCES_DIR, lib/sources.js).
// Run: node --test scripts/food-import/load-usda.test.js
const test = require('node:test');
const assert = require('node:assert');
const { haveSource } = require('./lib/sources');
const { SOURCES, loadFoundation, loadSrLegacy, loadFndds, portionUnit } = require('./load-usda');

const FOUNDATION = ['usda', 'foundation-2026-10-29', 'json-extracted', 'FoodData_Central_foundation_food_json_2026-10-29.json'];
const SR = ['usda', 'sr-legacy-2018-04', 'extracted', 'FoodData_Central_sr_legacy_food_csv_2018-04', 'food_nutrient.csv'];
const FNDDS = ['usda', 'fndds-2024-10-31', 'extracted', 'surveyDownload.json'];
const NOT_DOWNLOADED = 'source files not downloaded';

let cache = {};
const rowsOf = (key, load) => (cache[key] ??= load());
const byId = (rows, id) => {
  const r = rows.find((x) => x.recordId === id);
  assert.ok(r, `record ${id} not found`);
  return r;
};

// kcal, protein, fat, carbs (per100g.carbs), fiber; portion = [unit text, grams] or null = none published.
function checkKnown(rows, k) {
  const r = byId(rows, k.id);
  assert.strictEqual(r.name, k.name);
  assert.strictEqual(r.nameEn, k.name);
  assert.strictEqual(r.per100g.kcal, k.kcal, `${k.id} kcal`);
  if (k.kcalBasis) assert.strictEqual(r.kcalBasis, k.kcalBasis, `${k.id} kcalBasis`);
  assert.strictEqual(r.per100g.protein, k.protein, `${k.id} protein`);
  assert.strictEqual(r.per100g.fat, k.fat, `${k.id} fat`);
  assert.strictEqual(r.per100g.carbs, k.carbs, `${k.id} carbs`);
  assert.strictEqual(r.carbsPublished, k.carbs, `${k.id} carbsPublished`);
  assert.strictEqual(r.carbsBasis, 'total');
  assert.strictEqual(r.per100g.fiber, k.fiber, `${k.id} fiber`);
  if ('fiberMethod' in k) assert.strictEqual(r.fiberMethod, k.fiberMethod);
  if (k.portion === null) assert.deepStrictEqual(r.portions, []);
  else {
    const p = r.portions.find((x) => x.unit === k.portion[0]);
    assert.ok(p, `${k.id}: portion "${k.portion[0]}" missing; have ${r.portions.map((x) => x.unit).join(' | ')}`);
    assert.strictEqual(p.grams, k.portion[1]);
  }
  assert.strictEqual(r.edible, null);
  return r;
}

function checkAll(rows, db, version, count, portionSource) {
  assert.strictEqual(rows.length, count);
  assert.strictEqual(new Set(rows.map((r) => r.recordId)).size, rows.length, 'recordIds unique');
  for (const r of rows) {
    assert.strictEqual(r.db, db);
    assert.strictEqual(r.version, version);
    assert.match(r.recordId, /^\d+$/);
    for (const p of r.portions) assert.strictEqual(p.source, portionSource);
  }
}

// ---------- pure (no files needed) ----------

test('portionUnit: amount + unit + modifier / description as published', () => {
  assert.strictEqual(portionUnit('1', null, ['cup, mashed', '']), '1 cup, mashed'); // SR: unit text lives in modifier
  assert.strictEqual(portionUnit(2, 'tablespoon', ['', undefined]), '2 tablespoon'); // Foundation
  assert.strictEqual(portionUnit(1, 'Banana', ['Peeled', undefined]), '1 Banana, Peeled');
  assert.strictEqual(portionUnit(null, null, ['1 cup']), '1 cup'); // FNDDS: amount is inside the description
  assert.strictEqual(portionUnit('1', null, ['']), '1'); // no unit text: the loader skips such a portion
});

// ---------- SR Legacy ----------

const SR_KNOWN = [
  { id: '173944', name: 'Bananas, raw', kcal: 89, protein: 1.09, fat: 0.33, carbs: 22.84, fiber: 2.6, portion: ['1 cup, mashed', 225] },
  { id: '171287', name: 'Egg, whole, raw, fresh', kcal: 143, protein: 12.56, fat: 9.51, carbs: 0.72, fiber: 0, portion: ['1 large', 50] },
  { id: '171413', name: 'Oil, olive, salad or cooking', kcal: 884, protein: 0, fat: 100, carbs: 0, fiber: 0, portion: ['1 tablespoon', 13.5] },
  { id: '171477', name: 'Chicken, broilers or fryers, breast, meat only, cooked, roasted', kcal: 165, protein: 31.02, fat: 3.57, carbs: 0, fiber: 0, portion: ['0.5 breast, bone and skin removed', 86] },
  // no fibre, sugars or alcohol row in food_nutrient.csv: null, never 0
  { id: '167774', name: 'Grapefruit juice, pink, raw', kcal: 39, protein: 0.5, fat: 0.1, carbs: 9.2, fiber: null, portion: ['1 cup', 247] },
];

test('SR Legacy: 7,793 foods, unique ids, all energy from fdc:1008', { skip: !haveSource(...SR) && NOT_DOWNLOADED }, () => {
  const rows = rowsOf('sr', loadSrLegacy);
  checkAll(rows, 'fdc-sr', '2018-04', 7793, 'fdc-sr:food_portion');
  assert.ok(rows.every((r) => r.kcalBasis === 'fdc:1008' && r.per100g.kcal !== null));
  assert.strictEqual(rows.stats.skipped['amount 0'], 18); // 18 food_portion rows with amount "0"
});

test('SR Legacy: 5 known records (incl. FDC 173944 Bananas, raw = 89 kcal)', { skip: !haveSource(...SR) && NOT_DOWNLOADED }, () => {
  const rows = rowsOf('sr', loadSrLegacy);
  for (const k of SR_KNOWN) checkKnown(rows, { ...k, kcalBasis: 'fdc:1008' });
  const banana = byId(rows, '173944');
  assert.deepStrictEqual(banana.per100g, { kcal: 89, protein: 1.09, carbs: 22.84, fiber: 2.6, sugars: 12.23, fat: 0.33, satFat: 0.112, sodium: 1, alcohol: 0, water: 74.91 });
  assert.strictEqual(banana.group, 'Fruits and Fruit Juices'); // food_category_id 9
  assert.strictEqual(banana.derivedFrom, 'ndb:9040');
  assert.strictEqual(banana.portions.length, 8);
  const gj = byId(rows, '167774');
  assert.strictEqual(gj.per100g.sugars, null);
  assert.strictEqual(gj.per100g.alcohol, null);
});

test('SR Legacy: a portion published with amount 0 is skipped and noted, not repaired', { skip: !haveSource(...SR) && NOT_DOWNLOADED }, () => {
  const r = byId(rowsOf('sr', loadSrLegacy), '168789'); // food_portion 83785: amount "0", "cup", 142 g
  assert.deepStrictEqual(r.portions, []);
  assert.ok(r.notes.some((n) => n.includes('amount 0') && n.includes('142')));
});

// ---------- Foundation Foods ----------

const FOUNDATION_KNOWN = [
  { id: '321358', name: 'Hummus, commercial', kcal: 229, kcalBasis: 'fdc:1008', protein: 7.35, fat: 17.1, carbs: 14.9, fiber: 5.4, fiberMethod: null, portion: ['2 tablespoon', 33.9] },
  { id: '1105314', name: 'Bananas, ripe and slightly ripe, raw', kcal: 97, kcalBasis: 'fdc:1008', protein: 0.74, fat: 0.29, carbs: 23, fiber: 1.7, fiberMethod: null, portion: ['1 Banana, Peeled', 115] },
  { id: '2646170', name: 'Chicken, breast, boneless, skinless, raw', kcal: 112, kcalBasis: 'fdc:2048', protein: 22.5, fat: 1.93, carbs: 0, fiber: null, portion: ['1 RACC', 114] },
  { id: '2346396', name: 'Oats, whole grain, rolled, old fashioned', kcal: 379, kcalBasis: 'fdc:2048', protein: 13.5, fat: 5.89, carbs: 68.7, fiber: 10.4, fiberMethod: 'AOAC 2011.25', portion: ['1 RACC', 40] },
  { id: '2747659', name: 'Parsnips, raw', kcal: 87.1, kcalBasis: 'fdc:2047', protein: 1.27, fat: 0.538, carbs: 19.3, fiber: 5.35, fiberMethod: null, portion: null },
];

test('Foundation: 424 foods, unique ids, energy basis 1008/2048/2047/none = 95/200/79/50', { skip: !haveSource(...FOUNDATION) && NOT_DOWNLOADED }, () => {
  const rows = rowsOf('foundation', loadFoundation);
  checkAll(rows, 'fdc-foundation', '2026-10-29', 424, 'fdc-foundation:foodPortions');
  const basis = {};
  for (const r of rows) basis[r.kcalBasis] = (basis[r.kcalBasis] || 0) + 1;
  assert.deepStrictEqual(basis, { 'fdc:1008': 95, 'fdc:2048': 200, 'fdc:2047': 79, 'not published': 50 });
  assert.ok(rows.filter((r) => r.kcalBasis === 'not published').every((r) => r.per100g.kcal === null));
});

test('Foundation: 5 known records', { skip: !haveSource(...FOUNDATION) && NOT_DOWNLOADED }, () => {
  const rows = rowsOf('foundation', loadFoundation);
  for (const k of FOUNDATION_KNOWN) checkKnown(rows, k);
  const hummus = byId(rows, '321358');
  assert.strictEqual(hummus.per100g.sugars, 0.34); // fdc:1063, no fdc:2000 for this food
  assert.ok(hummus.notes.some((n) => n.startsWith('sugars: fdc:1063')));
  assert.strictEqual(hummus.group, 'Legumes and Legume Products');
  assert.strictEqual(hummus.derivedFrom, 'ndb:16158');
  assert.ok(byId(rows, '1105314').notes.some((n) => n.includes('fdc:2033') && n.includes('4.62'))); // also published, not used
  assert.ok(byId(rows, '2346396').notes.some((n) => n.includes('fdc:2047') && n.includes('382')));
});

test('Foundation: edge cases stay null with a note (0% moisture, NLEA fat only, negative carbs)', { skip: !haveSource(...FOUNDATION) && NOT_DOWNLOADED }, () => {
  const rows = rowsOf('foundation', loadFoundation);
  const beans = byId(rows, '747444'); // Beans, Dry, Black (0% moisture): 1051=0 1003=24.4 1004=1.45 1079=4.2, no energy
  assert.strictEqual(beans.per100g.kcal, null);
  assert.strictEqual(beans.per100g.carbs, null);
  assert.strictEqual(beans.per100g.protein, 24.4);
  assert.strictEqual(beans.per100g.water, 0);
  assert.ok(beans.notes.some((n) => n.includes('0% moisture')));
  const oil = byId(rows, '748608'); // Oil, olive, extra virgin: only 1258=15.4 and 1085=93.7
  assert.strictEqual(oil.per100g.fat, null);
  assert.strictEqual(oil.per100g.satFat, 15.4);
  assert.ok(oil.notes.some((n) => n.includes('fdc:1085') && n.includes('93.7')));
  assert.strictEqual(oil.portions[0].unit, '100 milliliter');
  assert.strictEqual(oil.portions[0].grams, 90.7);
  const drumstick = byId(rows, '2727566'); // 1005 = -0.475
  assert.strictEqual(drumstick.per100g.carbs, null);
  assert.strictEqual(drumstick.carbsPublished, -0.475);
  assert.strictEqual(rows.stats.negative.carbs, 10);
});

// ---------- FNDDS ----------

const FNDDS_KNOWN = [
  { id: '2705385', code: '11111000', name: 'Milk, whole', kcal: 61, protein: 3.27, fat: 3.2, carbs: 4.63, fiber: 0, portion: ['1 cup', 244] },
  { id: '2707402', code: '41205070', name: 'Hummus, plain', kcal: 243, protein: 7.35, fat: 17.1, carbs: 14.9, fiber: 5.4, portion: ['1 tablespoon', 15] },
  { id: '2707408', code: '41209000', name: 'Falafel', kcal: 514, protein: 8.28, fat: 41.2, carbs: 29, fiber: 4.8, portion: ['1 patty', 17] },
  { id: '2707158', code: '31105030', name: 'Egg, whole, fried with oil', kcal: 192, protein: 11.6, fat: 15.8, carbs: 0.9, fiber: 0, portion: ['1 egg', 55] },
  { id: '2707684', code: '51180010', name: 'Bagel', kcal: 264, protein: 10.6, fat: 1.32, carbs: 52.4, fiber: 1.6, portion: ['1 regular', 105] },
];

test('FNDDS: 5,432 foods, unique ids, food code kept in derivedFrom', { skip: !haveSource(...FNDDS) && NOT_DOWNLOADED }, () => {
  const rows = rowsOf('fndds', loadFndds);
  checkAll(rows, 'fndds', '2024-10-31', 5432, 'fndds:foodPortions');
  assert.ok(rows.every((r) => /^foodCode:\d+$/.test(r.derivedFrom)));
  assert.strictEqual(rows.filter((r) => r.kcalBasis === 'fdc:1008').length, 5431);
  assert.strictEqual(rows.stats.skipped['gram weight 0'], 1);
});

test('FNDDS: 5 known records', { skip: !haveSource(...FNDDS) && NOT_DOWNLOADED }, () => {
  const rows = rowsOf('fndds', loadFndds);
  for (const k of FNDDS_KNOWN) {
    const r = checkKnown(rows, { ...k, kcalBasis: 'fdc:1008' });
    assert.strictEqual(r.derivedFrom, `foodCode:${k.code}`);
  }
  assert.strictEqual(byId(rows, '2707402').group, 'Dips, gravies, other sauces'); // wweiaFoodCategoryDescription
});

test('FNDDS: "Milk, human" publishes no nutrients: all null, 0 g portion skipped', { skip: !haveSource(...FNDDS) && NOT_DOWNLOADED }, () => {
  const r = byId(rowsOf('fndds', loadFndds), '2705383');
  assert.ok(Object.values(r.per100g).every((v) => v === null));
  assert.deepStrictEqual(r.portions.map((p) => [p.unit, p.grams]), [['1 cup', 246], ['1 fl oz', 30.8]]);
  assert.strictEqual(r.derivedFrom, 'foodCode:11000000');
});

test('SOURCES: versions and db ids match the contract', () => {
  assert.deepStrictEqual(Object.values(SOURCES).map((s) => [s.db, s.version]),
    [['fdc-foundation', '2026-10-29'], ['fdc-sr', '2018-04'], ['fndds', '2024-10-31']]);
});
