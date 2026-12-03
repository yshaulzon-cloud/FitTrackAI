// Tests for load-moh.js against the downloaded MoH DataStore dumps.
// Every expected number below was copied by hand from the raw records in
// <FOOD_SOURCES_DIR>/moh/2022-10-26/datastore-<id>/combined.json (printed directly from the file,
// not from the loader). Skipped when the source folder is absent.
// Run: cd server && node --test scripts/food-import/load-moh.test.js
const test = require('node:test');
const assert = require('node:assert');
const { haveSource } = require('./lib/sources');
const { makeRow } = require('./lib/row');
const { SOURCE, load, loadRecipeIngredients, carbsBasisOf } = require('./load-moh');

const opts = { skip: !haveSource('moh', '2022-10-26') && 'source files not downloaded' };

let cache = null;
const rows = () => cache || (cache = load());
const byId = (id) => {
  const r = rows().find((x) => x.recordId === id);
  assert.ok(r, `record ${id} not found`);
  return r;
};
const portion = (r, unit) => {
  const p = r.portions.find((x) => x.unit === unit);
  assert.ok(p, `record ${r.recordId}: no portion "${unit}" (has ${r.portions.map((x) => x.unit).join(', ')})`);
  return p;
};

// Raw values (foods resource c3cb0630-0650-46c1-a068-82d575c094b2 and unit weights
// 755d28c0-75f7-40e1-9c8c-ecdd106f9b2d joined with units 98fb46fe-e8de-4067-94d2-b0a8ea4269da).
// carbs = the per100g.carbs the contract requires, worked out by hand from the published cells.
const KNOWN = [
  {
    // _id 1. Unit weights: only 700 גרמים = 1 and 2000 קילוגרם = 1000, both left out by design.
    code: '5', nameHe: 'מי גבינה, חומצי, נוזלי', nameEn: 'Whey, acid, fluid', makor: 1,
    kcal: 24, protein: 0.8, fat: 0.1, carbsPublished: 5.1, fiber: 0, carbs: 5.1, basis: 'available',
    edible: null, portions: [],
  },
  {
    // _id 1214, a pita (industry label with calculations).
    code: '1946', nameHe: "פיתה, פיתה ביס (50 ג'), אנג'ל, עינת, שמש", nameEn: 'Pita, Angel/Einat/Shemesh', makor: 3,
    kcal: 227, protein: 8.2, fat: 1.2, carbsPublished: 45.5, fiber: 4.5, carbs: 50, basis: 'available',
    edible: null, portions: [['יחידה', 100], ['יחידה קטנה', 50]],
  },
  {
    // _id 1188, raw tahini. shmmitzrach is published with a trailing space ("…לא מדוללת ").
    code: '1898', nameHe: 'טחינה גולמית, לא מדוללת', nameEn: 'Tahini, not diluted', makor: 3,
    kcal: 665, protein: 24, fat: 60, carbsPublished: 2, fiber: 11, carbs: 13, basis: 'available',
    edible: null, portions: [['כף', 15], ['כף גדושה', 17], ['כפית', 5]],
  },
  {
    // _id 1008, an Israeli dish computed as a recipe (makor 4).
    code: '1591', nameHe: 'שקשוקה בשמן זית', nameEn: 'Shakshuka in olive oil', makor: 4,
    kcal: 94, protein: 4, fat: 6.8, carbsPublished: 3.3, fiber: 1.2, carbs: 4.5, basis: 'available',
    edible: null, portions: [['מנה קטנה', 108], ['מנה בינונית', 200]],
  },
  {
    // _id 1956, as purchased with the peel: edible 0.63999998569, psolet 36. Carbohydrate is
    // fibre-inclusive (14.6 / 0.64 = 22.8 = banana 3225's 20.2 + 2.6 fibre), so carbs = 14.6.
    code: '3226', nameHe: 'בננה, עם קליפה', nameEn: 'Banana, with skin', makor: 6,
    kcal: 57, protein: 0.7, fat: 0.2, carbsPublished: 14.6, fiber: 1.7, carbs: 14.6, basis: 'total',
    edible: 0.63999998569, portions: [['יחידה קטנה', 92], ['יחידה בינונית', 110], ['יחידה גדולה', 162]],
  },
];

test('MoH: SOURCE identity', opts, () => {
  assert.strictEqual(SOURCE.db, 'moh');
  assert.strictEqual(SOURCE.version, '2022-10-26');
  assert.strictEqual(SOURCE.resources.foods, 'c3cb0630-0650-46c1-a068-82d575c094b2');
});

test('MoH: all 4,624 published records load, ids unique, every row passes makeRow', opts, () => {
  const all = rows();
  assert.strictEqual(all.length, 4624);
  assert.strictEqual(new Set(all.map((r) => r.recordId)).size, 4624);
  for (const r of all) {
    assert.strictEqual(r.db, 'moh');
    assert.strictEqual(r.version, '2022-10-26');
    assert.doesNotThrow(() => makeRow(r), `row ${r.recordId}`);
  }
});

test('MoH: makor counts match the file (1,130 / 533 / 1,257 / 1,401 / 17 / 167 / 5, 114 empty)', opts, () => {
  const counts = {};
  for (const r of rows()) {
    const k = r.derivedFrom === null ? 'none' : r.derivedFrom.match(/^makor:(\d)/)[1];
    counts[k] = (counts[k] || 0) + 1;
  }
  assert.deepStrictEqual(counts, { 1: 1130, 2: 533, 3: 1257, 4: 1401, 5: 17, 6: 167, 7: 5, none: 114 });
  assert.strictEqual(byId('5').derivedFrom, 'makor:1 (ארה"ב (NDB,FNDDS))');
});

for (const k of KNOWN) {
  test(`MoH: Code ${k.code} ${k.nameHe} matches the file`, opts, () => {
    const r = byId(k.code);
    assert.strictEqual(r.name, k.nameHe);
    assert.strictEqual(r.nameHe, k.nameHe);
    assert.strictEqual(r.nameEn, k.nameEn);
    assert.ok(r.derivedFrom.startsWith(`makor:${k.makor} `), r.derivedFrom);
    assert.strictEqual(r.per100g.kcal, k.kcal);
    assert.strictEqual(r.per100g.protein, k.protein);
    assert.strictEqual(r.per100g.fat, k.fat);
    assert.strictEqual(r.per100g.fiber, k.fiber);
    assert.strictEqual(r.carbsPublished, k.carbsPublished);
    assert.strictEqual(r.carbsBasis, k.basis);
    assert.strictEqual(r.per100g.carbs, k.carbs);
    assert.strictEqual(r.edible, k.edible);
    assert.strictEqual(r.kcalBasis, 'published kcal');
    if (!k.portions.length) assert.deepStrictEqual(r.portions, []);
    for (const [unit, grams] of k.portions) {
      const p = portion(r, unit);
      assert.strictEqual(p.grams, grams);
      assert.strictEqual(p.source, 'moh:yehidot_mida_lemitzrachim');
    }
    assert.strictEqual(r.portions.length, k.portions.length);
  });
}

test('MoH: as-purchased records (edible published) are flagged and kept as published', opts, () => {
  const ed = rows().filter((r) => r.edible !== null);
  assert.strictEqual(ed.length, 86);
  for (const r of ed) {
    assert.ok(r.edible > 0 && r.edible < 1, `${r.recordId} edible ${r.edible}`);
    assert.strictEqual(r.carbsBasis, 'total');
    assert.ok(r.notes.some((n) => /per 100 g as purchased/.test(n)), r.recordId);
  }
  assert.ok(byId('3226').notes.some((n) => /psolet = 36 g/.test(n)));
});

test('MoH: mass-balance rule (Code 8213 Medjool dates: 1.8+0.2+75+21.3 = 98.3 g, +6.7 fibre = 105 g)', opts, () => {
  const r = byId('8213');
  assert.strictEqual(r.nameHe, "תמר, מג'הול");
  assert.strictEqual(r.carbsPublished, 75);
  assert.strictEqual(r.per100g.fiber, 6.7);
  assert.strictEqual(r.carbsBasis, 'total');
  assert.strictEqual(r.per100g.carbs, 75);
  assert.strictEqual(portion(r, 'יחידה').grams, 24);
  // The same composition on label data (makor 3) is not tested this way: moisture is imputed there.
  const v = { makor: 1, edible: null, protein: 1.8, fat: 0.2, carbs: 75, alcohol: null, water: 21.3, fiber: 6.7 };
  assert.strictEqual(carbsBasisOf(v).basis, 'total');
  assert.strictEqual(carbsBasisOf({ ...v, makor: 3 }).basis, 'available');
  assert.strictEqual(carbsBasisOf({ ...v, water: 15 }).basis, 'available'); // 92 + 6.7 fits in 100 g
  assert.strictEqual(carbsBasisOf({ ...v, water: null }).basis, 'available');
});

test('MoH: portions leave out the mass units and cover 4,196 foods', opts, () => {
  const all = rows();
  assert.strictEqual(all.filter((r) => r.portions.length).length, 4196);
  for (const r of all) {
    for (const p of r.portions) assert.ok(p.unit !== 'גרמים' && p.unit !== 'קילוגרם', `${r.recordId} ${p.unit}`);
  }
});

test('MoH: recipe ingredient lines as published (shakshuka 1591)', opts, () => {
  const rec = loadRecipeIngredients();
  assert.strictEqual(rec.size, 1413);
  assert.strictEqual([...rec.values()].reduce((s, a) => s + a.length, 0), 8324);
  const lines = rec.get('1591');
  assert.strictEqual(lines.length, 7);
  // _id 1756: mmitzrach 1591, mitzbsisi 1561, mishkal 342, retention 103, ahuz/mida/kamut null.
  assert.deepStrictEqual(lines[0], {
    code: '1561', mishkal: 342, retention: '103', ahuz: null, mida: null, midaName: null, kamut: null, is_visible: 1,
  });
  assert.strictEqual(lines.reduce((s, l) => s + l.mishkal, 0), 1454);
  // _id 1 and 2: recipe 10 uses 1607 as 1 "כוס" = 202 g, and 3663 as 3 "יחידה בינונית" = 480 g.
  const r10 = rec.get('10');
  assert.deepStrictEqual([r10[0].code, r10[0].mida, r10[0].midaName, r10[0].kamut, r10[0].mishkal], ['1607', '200', 'כוס', 1, 202]);
  assert.deepStrictEqual([r10[1].code, r10[1].mida, r10[1].midaName, r10[1].kamut, r10[1].mishkal], ['3663', '103', 'יחידה בינונית', 3, 480]);
  // Recipes are the makor-4 foods: 1,399 of the 1,401 have lines.
  const m4 = rows().filter((r) => r.derivedFrom && r.derivedFrom.startsWith('makor:4 '));
  assert.strictEqual(m4.filter((r) => rec.has(r.recordId)).length, 1399);
});
