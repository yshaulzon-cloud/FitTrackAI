// Tests for load-cnf.js against the downloaded CNF 2026 files (skipped when they are absent).
// Every expected number below was copied from the raw CSV lines (grep of Food_Name.csv,
// Nutrient_Amount.csv, Measure_Weight_Conversion.csv, Measure_Name.csv), not from loader output.
// Run: node --test scripts/food-import/load-cnf.test.js
const test = require('node:test');
const assert = require('node:assert');
const { haveSource } = require('./lib/sources');

const skip = !haveSource('cnf', '2026') && 'source files not downloaded';

let cache = null;
function rows() {
  if (!cache) {
    const { load } = require('./load-cnf');
    cache = load();
  }
  return cache;
}
const byId = (id) => rows().find((r) => r.recordId === id);
const portion = (row, unit) => row.portions.find((p) => p.unit === unit);

// raw: Nutrient_Amount codes 208 / 203 / 204 / 205 / 291 for each Food_Code; one Measure_Weight_Conversion
// row (Measure_Type 6) joined with Measure_Name; Measure_Code 750 "total refuse" for edible.
const KNOWN = [
  { id: '1704', name: 'Banana, raw', kcal: 89, protein: 1.09, fat: 0.33, carbs: 22.84, fiber: 1.74,
    portion: ['1 extra small (less than 15cm long)', 81], edible: 0.64, usda: true },
  { id: '125', name: 'Egg, chicken, whole, fresh or frozen, raw', kcal: 152, protein: 12.268, fat: 10.608, carbs: 0.793, fiber: 0,
    portion: ['1 large egg', 52.61], edible: 0.88, usda: false },
  { id: '4066', name: 'Bread, white, commercial', kcal: 261, protein: 9.14, fat: 2.66, carbs: 49.21, fiber: 3.32,
    portion: ['1 slice', 36], edible: 1, usda: false },
  { id: '113', name: 'Milk, fluid, whole, pasteurized, homogenized, 3.25% M.F.', kcal: 59, protein: 3.3, fat: 3.094, carbs: 4.46, fiber: 0,
    portion: ['250 ml', 257.819], edible: 1, usda: false },
  { id: '4523', name: 'Grains, rice, white, long-grain, regular, cooked', kcal: 130, protein: 2.69, fat: 0.28, carbs: 28.17, fiber: 0.42,
    portion: ['250 ml', 166.948], edible: 1, usda: true },
];

test('cnf: every food becomes one valid row, ids unique', { skip }, () => {
  const all = rows();
  assert.strictEqual(all.length, 5993); // Food_Name.csv: 5994 lines incl. header; guide p.6 "over 5993 foods"
  assert.strictEqual(new Set(all.map((r) => r.recordId)).size, all.length);
  for (const r of all) {
    assert.strictEqual(r.db, 'cnf');
    assert.strictEqual(r.version, '2026');
    assert.strictEqual(r.carbsBasis, 'total');
    assert.strictEqual(r.kcalBasis, 'cnf:208');
    assert.strictEqual(r.per100g.carbs, r.carbsPublished); // by difference, already total
  }
});

for (const k of KNOWN) {
  test(`cnf: ${k.id} ${k.name}`, { skip }, () => {
    const r = byId(k.id);
    assert.ok(r, `food ${k.id} missing`);
    assert.strictEqual(r.name, k.name);
    assert.strictEqual(r.nameEn, k.name);
    assert.strictEqual(r.per100g.kcal, k.kcal);
    assert.strictEqual(r.per100g.protein, k.protein);
    assert.strictEqual(r.per100g.fat, k.fat);
    assert.strictEqual(r.carbsPublished, k.carbs);
    assert.strictEqual(r.per100g.carbs, k.carbs);
    assert.strictEqual(r.per100g.fiber, k.fiber);
    const p = portion(r, k.portion[0]);
    assert.ok(p, `portion "${k.portion[0]}" missing`);
    assert.strictEqual(p.grams, k.portion[1]);
    assert.strictEqual(p.source, 'cnf:measure_weight_conversion');
    assert.strictEqual(r.edible, k.edible);
    const { isUsdaDerived } = require('./load-cnf');
    assert.strictEqual(isUsdaDerived(r), k.usda);
  });
}

test('cnf: other published fields of the banana (raw 1704 lines)', { skip }, () => {
  const r = byId('1704');
  assert.strictEqual(r.group, 'Fruits and fruit juices');     // CNF_Food_Group_Code 9
  assert.strictEqual(r.per100g.sugars, 12.23);                // 269
  assert.strictEqual(r.per100g.satFat, 0.112);                // 606
  assert.strictEqual(r.per100g.sodium, 1);                    // 307, mg
  assert.strictEqual(r.per100g.alcohol, 0);                   // 221
  assert.strictEqual(r.per100g.water, 74.91);                 // 255
  // Food_Source_Code 3 (USDA-based), USDA_NDB_Code 09040, Nutrient_Source 0 for 208/203/204/205, 3 for 291
  assert.strictEqual(r.derivedFrom, 'food_source=3:usda ndb=09040 kcal=0:usda protein=0:usda fat=0:usda carbs=0:usda fiber=3');
});

test('cnf: USDA decoding: "No changes" USDA food counts as USDA despite Canadian value codes', { skip }, () => {
  // raw: 1063 Food_Source_Code 0 ("Food based on data from USDA: No changes"); 208/203/204/205 source 17
  const { isUsdaDerived } = require('./load-cnf');
  const r = byId('1063');
  assert.match(r.derivedFrom, /^food_source=0:usda /);
  assert.strictEqual(isUsdaDerived(r), true);
  assert.strictEqual(isUsdaDerived({ db: 'afcd', derivedFrom: 'kcal=0:usda' }), false);
});

test('cnf: no invented values: nulls only where Nutrient_Amount has no row', { skip }, () => {
  // raw: 291 (fibre) is published for 5774 foods (guide p.29, Appendix B), so 219 rows have fibre null
  assert.strictEqual(rows().filter((r) => r.per100g.fiber === null).length, 5993 - 5774);
  // raw: 208, 203, 204, 205, 255 are published for all 5993 foods (guide p.28)
  for (const k of ['kcal', 'protein', 'fat', 'carbs', 'water']) {
    assert.strictEqual(rows().filter((r) => r.per100g[k] === null).length, 0, k);
  }
});
