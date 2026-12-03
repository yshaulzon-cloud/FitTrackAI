// Tests for load-afcd.js against the downloaded AFCD Release 3 files (skipped when they are absent).
// Every expected number below was copied from the raw sheet XML (unzipped xlsx, cell <v> values of
// "All solids & liquids per 100 g", Food details and Recipes), not from loader output.
// Run: node --test scripts/food-import/load-afcd.test.js
const test = require('node:test');
const assert = require('node:assert');
const { haveSource } = require('./lib/sources');

const skip = !haveSource('afcd', 'release-3') && 'source files not downloaded';

let cache = null;
function rows() {
  if (!cache) {
    const { load } = require('./load-afcd');
    cache = load();
  }
  return cache;
}
const byKey = (k) => rows().find((r) => r.recordId === k);

// raw cells: E = Energy with dietary fibre, equated (kJ); H = Protein (g); J = Fat, total (g);
// L = Total dietary fibre (g); AN = Available carbohydrate, with sugar alcohols (g); D = Food Name;
// Food details J = Analysed Portion. carbs = AN + L (the documented total-carbohydrate convention).
const KNOWN = [
  { key: 'F000262', name: 'Banana, cavendish, peeled, raw', kJ: 399, protein: 1.4, fat: 0.2, avail: 19.9, fiber: 2.2, carbs: 22.1, edible: 0.65 },
  { key: 'F003729', name: 'Egg, chicken, whole, raw', kJ: 533, protein: 12.6, fat: 8.5, avail: 0.3, fiber: 0, carbs: 0.3, edible: 0.87 },
  { key: 'F001463', name: 'Bread, from white flour', kJ: 1050, protein: 9.5, fat: 2, avail: 46.2, fiber: 3.2, carbs: 49.4, edible: 1 },
  { key: 'F005634', name: 'Milk, cow, fluid, regular fat (~3.5%)', kJ: 270, protein: 3.3, fat: 3.4, avail: 5.4, fiber: 0, carbs: 5.4, edible: 1 },
  { key: 'F007661', name: 'Rice, white, boiled or rice cooker, no added salt', kJ: 659, protein: 3.1, fat: 0.2, avail: 34.7, fiber: 0.8, carbs: 35.5, edible: 1 },
];

test('afcd: every food becomes one valid row, keys unique', { skip }, () => {
  const all = rows();
  assert.strictEqual(all.length, 1588); // About p.2 "includes 1,588 foods"; 1588 key cells below the header
  assert.strictEqual(new Set(all.map((r) => r.recordId)).size, all.length);
  for (const r of all) {
    assert.strictEqual(r.db, 'afcd');
    assert.strictEqual(r.version, 'Release 3');
    assert.strictEqual(r.carbsBasis, 'available');
    assert.strictEqual(r.kcalBasis, 'afcd:Energy with dietary fibre, equated (kJ) kJ/4.184');
    assert.deepStrictEqual(r.portions, []);
  }
});

for (const k of KNOWN) {
  test(`afcd: ${k.key} ${k.name}`, { skip }, () => {
    const r = byKey(k.key);
    assert.ok(r, `food ${k.key} missing`);
    assert.strictEqual(r.name, k.name);
    assert.strictEqual(r.nameEn, k.name);
    assert.strictEqual(r.per100g.kcal, k.kJ / 4.184); // the one documented unit conversion, unrounded
    assert.strictEqual(r.per100g.protein, k.protein);
    assert.strictEqual(r.per100g.fat, k.fat);
    assert.strictEqual(r.carbsPublished, k.avail);
    assert.strictEqual(r.per100g.fiber, k.fiber);
    assert.strictEqual(r.per100g.carbs, k.carbs);
    assert.strictEqual(r.edible, k.edible);
    const { isUsdaDerived } = require('./load-afcd');
    assert.strictEqual(isUsdaDerived(r), false); // Sampling details of all five name no USDA source
  });
}

test('afcd: other published fields of the banana (raw row 609)', { skip }, () => {
  const r = byKey('F000262');
  assert.strictEqual(r.group, '16502');        // Classification
  assert.strictEqual(r.per100g.sugars, 13.4);  // T  Total sugars (g)
  assert.strictEqual(r.per100g.satFat, 0);     // GJ Total saturated fatty acids, equated (g)
  assert.strictEqual(r.per100g.sodium, 0);     // BU Sodium (Na) (mg); <LOR is published as 0
  assert.strictEqual(r.per100g.alcohol, 0);    // M
  assert.strictEqual(r.per100g.water, 75.8);   // G
  assert.strictEqual(r.derivedFrom, 'derivation=Analysed');
});

test('afcd: USDA provenance from Sampling details and Recipes', { skip }, () => {
  const { isUsdaDerived } = require('./load-afcd');
  // F002258: "The majority of nutrient data were borrowed from USDA SR Legacy, FDC ID 170919 ..."
  const cardamom = byKey('F002258');
  assert.match(cardamom.derivedFrom, /^derivation=Borrowed; usda:profile$/);
  assert.strictEqual(isUsdaDerived(cardamom), true);
  // F005267 (Recipe) = 100 g of F005268 Mackerel, raw, whose majority of data were borrowed from USDA
  const mackerel = byKey('F005267');
  assert.match(mackerel.derivedFrom, /usda:recipe-majority=F005268 \(100% of ingredient energy\)/);
  assert.strictEqual(isUsdaDerived(mackerel), true);
  // F002102 carrot cake: 3 g of F002963 cinnamon (USDA-borrowed) among ~1.3 kg of ingredients
  const cake = byKey('F002102');
  assert.match(cake.derivedFrom, /usda:recipe-minor=[^ ]*F002963/);
  assert.strictEqual(isUsdaDerived(cake), false);
  assert.strictEqual(isUsdaDerived({ db: 'cnf', derivedFrom: 'usda:profile' }), false);
});

test('afcd: usdaScope reads the sentence subject, not the USDA record name', { skip }, () => {
  const { usdaScope } = require('./load-afcd');
  assert.strictEqual(usdaScope('Fatty acids and tryptophan were borrowed from USDA SR Legacy, FDC ID 1 - Soy flour, low-fat.'), 'other');
  assert.strictEqual(usdaScope('Proximates (moisture, ash) and vitamin B6 were borrowed from USDA SR Legacy.'), 'other');
  assert.strictEqual(usdaScope('Proximates (fibre, total sugar) and folate were borrowed from the USDA SR Legacy.'), 'macros');
  assert.strictEqual(usdaScope('The majority of nutrient data were imputed from USDA SR Legacy, FDC ID 2.'), 'profile');
  assert.strictEqual(usdaScope('The majority of nutrient data were derived from 5 samples.'), null);
  assert.strictEqual(usdaScope(null), null);
});
