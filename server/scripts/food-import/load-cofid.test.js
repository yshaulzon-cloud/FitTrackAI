// Tests for the CoFID 2021 loader against the downloaded file (skipped when it is absent).
// Run: cd server && node --test scripts/food-import/load-cofid.test.js
// Every expected number below was copied from the raw cells of CoFID_2021.xlsx (sheets
// 1.2 Factors, 1.3 Proximates, 1.4 Inorganics), printed by a separate read of the file,
// not from the loader's output. Text cells are shown as they appear, e.g. "Tr", "N", "2.70".
const test = require('node:test');
const assert = require('node:assert');
const { haveSource } = require('./lib/sources');

const skip = { skip: !haveSource('cofid', '2021') && 'source files not downloaded' };

let cache;
function rows() {
  if (!cache) cache = require('./load-cofid').load();
  return cache;
}
function byId(id) {
  const r = rows().find((x) => x.recordId === id);
  assert.ok(r, `record ${id} not found`);
  return r;
}
const hasNote = (r, re) => r.notes.some((n) => re.test(n));

test('cofid: 5 known records match the published cells', skip, () => {
  // 14-318, sheet row 100: kcal "81", PROT "1.2", FAT "0.1", CHO "20.3", TOTSUG "18.1",
  // ENGFIB "0.8", AOACFIB "1.4", SATFOD "0.04", ALCO "0.0", WATER "75.0", NA "Tr", EDPOR 1
  const banana = byId('14-318');
  assert.strictEqual(banana.name, 'Bananas, flesh only');
  assert.strictEqual(banana.nameEn, 'Bananas, flesh only');
  assert.strictEqual(banana.nameHe, null);
  assert.strictEqual(banana.group, 'FA');
  assert.deepStrictEqual(banana.per100g, { kcal: 81, protein: 1.2, carbs: 21.7 /* 20.3 + 1.4 */, fiber: 1.4,
    sugars: 18.1, fat: 0.1, satFat: 0.04, sodium: 0, alcohol: 0, water: 75 });
  assert.strictEqual(banana.carbsPublished, 20.3);
  assert.strictEqual(banana.fiberMethod, 'AOAC');
  assert.strictEqual(banana.edible, 1);

  // 12-940, row 1091: kcal "143", PROT "14.1", FAT "9.6", CHO "Tr", TOTSUG "Tr", ENGFIB "0.0",
  // AOACFIB "0.0", SATFOD "2.70", ALCO blank, WATER "75.4", NA "150", EDPOR "1.00"
  const egg = byId('12-940');
  assert.strictEqual(egg.name, 'Eggs, chicken, whole, boiled');
  assert.strictEqual(egg.group, 'CA');
  assert.deepStrictEqual(egg.per100g, { kcal: 143, protein: 14.1, carbs: 0, fiber: 0,
    sugars: 0, fat: 9.6, satFat: 2.7, sodium: 150, alcohol: null, water: 75.4 });
  assert.strictEqual(egg.carbsPublished, 0);
  assert.strictEqual(egg.fiberMethod, 'AOAC');

  // 11-1145, row 404: kcal "236", PROT "8.7", FAT "2.1", CHO "48.7", TOTSUG "3.0", ENGFIB "2.1",
  // AOACFIB "2.9", SATFOD "N", ALCO blank, WATER "36.1", NA "400", EDPOR "1.00"
  const bread = byId('11-1145');
  assert.strictEqual(bread.name, 'Bread, white, average');
  assert.strictEqual(bread.group, 'AF');
  assert.deepStrictEqual(bread.per100g, { kcal: 236, protein: 8.7, carbs: 51.6 /* 48.7 + 2.9 */, fiber: 2.9,
    sugars: 3, fat: 2.1, satFat: null, sodium: 400, alcohol: null, water: 36.1 });
  assert.strictEqual(bread.carbsPublished, 48.7);
  assert.strictEqual(bread.fiberMethod, 'AOAC');
  assert.strictEqual(bread.derivedFrom, 'Updated 2014');

  // 12-596, row 1681: kcal "63", PROT "3.4", FAT "3.6", CHO "4.6", TOTSUG "4.6", ENGFIB "0.0",
  // AOACFIB "0.0", SATFOD "2.29", ALCO "0.0", WATER "87.6", NA "42", EDPOR "1.00"
  const milk = byId('12-596');
  assert.strictEqual(milk.name, 'Milk, whole, pasteurised, average');
  assert.strictEqual(milk.group, 'BAK');
  assert.deepStrictEqual(milk.per100g, { kcal: 63, protein: 3.4, carbs: 4.6, fiber: 0,
    sugars: 4.6, fat: 3.6, satFat: 2.29, sodium: 42, alcohol: 0, water: 87.6 });
  assert.strictEqual(milk.carbsPublished, 4.6);
  assert.strictEqual(milk.fiberMethod, 'AOAC');

  // 11-862, row 2357: kcal "131", PROT "2.8", FAT "0.4", CHO "31.1", TOTSUG "Tr", ENGFIB "Tr",
  // AOACFIB "0.5", SATFOD "0.09", ALCO "0.0", WATER "68.2", NA "11", EDPOR "1.00"
  const rice = byId('11-862');
  assert.strictEqual(rice.name, 'Rice, white, long grain, boiled in unsalted water');
  assert.strictEqual(rice.group, 'AC');
  assert.deepStrictEqual(rice.per100g, { kcal: 131, protein: 2.8, carbs: 31.6 /* 31.1 + 0.5 */, fiber: 0.5,
    sugars: 0, fat: 0.4, satFat: 0.09, sodium: 11, alcohol: 0, water: 68.2 });
  assert.strictEqual(rice.carbsPublished, 31.1);
  assert.strictEqual(rice.fiberMethod, 'AOAC');

  for (const r of [banana, egg, bread, milk, rice]) {
    assert.strictEqual(r.db, 'cofid');
    assert.strictEqual(r.version, '2021');
    assert.strictEqual(r.carbsBasis, 'available');
    assert.strictEqual(r.kcalBasis, 'cofid:KCALS');
    assert.deepStrictEqual(r.portions, []);
    assert.ok(hasNote(r, /^carbsPublished = CHO exactly as published.*monosaccharide equivalents.*not divided by 1\.05/), r.recordId);
  }
});

test('cofid: Tr becomes 0 with a note naming the nutrient; N and blank become null', skip, () => {
  assert.strictEqual(byId('14-318').per100g.sodium, 0); // NA "Tr"
  assert.ok(hasNote(byId('14-318'), /^trace \(Tr\) treated as 0: sodium \(NA\)$/));
  assert.ok(hasNote(byId('12-940'), /^trace \(Tr\) treated as 0: sugars \(TOTSUG\), carbsPublished \(CHO\)$/));
  // the unused ENGFIB "Tr" of 11-862 is not reported; only the TOTSUG one is
  assert.ok(hasNote(byId('11-862'), /^trace \(Tr\) treated as 0: sugars \(TOTSUG\)$/));
  assert.strictEqual(byId('11-1145').per100g.satFat, null); // SATFOD "N"
  assert.ok(hasNote(byId('11-1145'), /^N \(present in significant quantities.*-> null: satFat \(SATFOD\)$/));
  assert.strictEqual(byId('12-940').per100g.alcohol, null); // ALCO blank
  assert.ok(!hasNote(byId('12-940'), /alcohol/));
});

test('cofid: fibre falls back to NSP (Englyst) when AOAC fibre is not published', skip, () => {
  // 13-042, row 124: CHO "22.5", ENGFIB "5.5", AOACFIB blank, SATFOD "N"
  const r = byId('13-042');
  assert.strictEqual(r.name, 'Beans, aduki, whole, dried, boiled in unsalted water');
  assert.strictEqual(r.fiberMethod, 'NSP (Englyst)');
  assert.strictEqual(r.per100g.fiber, 5.5);
  assert.strictEqual(r.carbsPublished, 22.5);
  assert.strictEqual(r.per100g.carbs, 28); // 22.5 + 5.5
  assert.ok(hasNote(r, /^fiber = ENGFIB .*AOACFIB is blank$/));
});

test('cofid: documented special cases are noted, values not converted', skip, () => {
  // 17-752 "Wine, red", group QE, row 2858: kcal "76", ALCO "10.7", Specific gravity 1.00
  const wine = byId('17-752');
  assert.strictEqual(wine.per100g.kcal, 76);
  assert.strictEqual(wine.per100g.alcohol, 10.7);
  assert.ok(hasNote(wine, /^alcoholic beverage: values are per 100 ml as published .*not converted \(specific gravity in Factors: 1\)$/));
  // 14-347, row 101: kcal "51", EDPOR "0.63"
  const ww = byId('14-347');
  assert.strictEqual(ww.name, 'Bananas, raw, flesh only, weighed with skin');
  assert.strictEqual(ww.per100g.kcal, 51);
  assert.strictEqual(ww.edible, 0.63);
  assert.ok(hasNote(ww, /^values are per 100 g of the food weighed with its inedible part.*EDPOR = 0\.63$/));
  // The file uses Food Code 13-669 twice: row 55 and row 2827.
  assert.strictEqual(byId('13-669').name, 'Aubergine, flesh and skin, roasted in rapeseed oil');
  assert.strictEqual(byId('13-669#2').name, 'Watercress, raw');
  assert.ok(hasNote(byId('13-669#2'), /^duplicate Food Code in the published file: 13-669/));
});

test('cofid: row count, unique recordIds, fibre method totals', skip, () => {
  const all = rows();
  // Sheet 1.3 Proximates has 2,890 rows: 3 heading rows and 2,887 foods.
  assert.strictEqual(all.length, 2887);
  assert.strictEqual(new Set(all.map((r) => r.recordId)).size, 2887);
  // AOACFIB has a number or "Tr" in 1,548 rows (1,348 text numbers + 125 Excel numbers + 75 "Tr");
  // the other 1,339 rows have it blank (868) or "N" (471).
  assert.strictEqual(all.filter((r) => r.fiberMethod === 'AOAC').length, 1548);
  assert.strictEqual(all.filter((r) => r.fiberMethod !== 'AOAC').length, 1339);
  for (const r of all) {
    if (r.carbsPublished !== null) assert.ok(hasNote(r, /^carbsPublished = CHO exactly as published/), r.recordId);
    if (r.fiberMethod === null) assert.strictEqual(r.per100g.fiber, null, r.recordId);
  }
});

test('cofid: readCell rejects any marker the guide does not define', skip, () => {
  const { readCell } = require('./load-cofid');
  assert.deepStrictEqual(readCell('Tr', 'x'), { value: 0, marker: 'Tr' });
  assert.deepStrictEqual(readCell('N', 'x'), { value: null, marker: 'N' });
  assert.deepStrictEqual(readCell(null, 'x'), { value: null, marker: 'blank' });
  assert.deepStrictEqual(readCell('2.70', 'x'), { value: 2.7, marker: null });
  assert.deepStrictEqual(readCell(1.7999999999999998, 'x'), { value: 1.8, marker: 'float', raw: 1.7999999999999998 });
  assert.throws(() => readCell('(0.5)', 'x'), /unexpected value/);
  assert.throws(() => readCell('tr', 'x'), /unexpected value/);
});
