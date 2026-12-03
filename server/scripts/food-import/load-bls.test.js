// Tests for load-bls.js (BLS 4.0). Skipped when the source files are not downloaded.
// Every expected number below was copied from the cells of BLS_4_0_Daten_2025_DE.xlsx by a
// separate read of the raw rows (sheet row numbers given), NOT from the loader's output.
// Run: node --test scripts/food-import/load-bls.test.js
const test = require('node:test');
const assert = require('node:assert');
const { haveSource } = require('./lib/sources');
const { SOURCE, load } = require('./load-bls');

const opts = { skip: !haveSource('bls', '4.0') && 'source files not downloaded' };

let cache = null;
const rows = () => cache || (cache = load());
const byId = (id) => {
  const r = rows().find((x) => x.recordId === id);
  assert.ok(r, `record ${id} not found`);
  return r;
};

// carbs = CHO (available) + FIBT, worked out by hand from the two published cells.
const KNOWN = [
  { row: 250, id: 'F503100', name: 'Banane roh', nameEn: 'Banana raw',
    kcal: 79, protein: 1.319, fat: 0.4, cho: 15.89, fiber: 2, carbs: 17.89, sugars: 13.89, sodium: 0.52, water: 74.4 },
  { row: 231, id: 'E111100', name: 'Hühnerei roh', nameEn: 'Chicken egg raw',
    kcal: 135, protein: 13.175, fat: 9, cho: 0.34, fiber: 0, carbs: 0.34, sugars: 0.34, sodium: 154, water: 76.36 },
  { row: 201, id: 'B311000', name: 'Weizenbrot/Weißbrot', nameEn: 'White bread/wheat bread',
    kcal: 272, protein: 8.69, fat: 2.97, cho: 50.54, fiber: 4, carbs: 54.54, sugars: 3.97, sodium: 568.2, water: 31.4 },
  { row: 340, id: 'M111300', name: 'Vollmilch frisch, 3,5 % Fett, pasteurisiert', nameEn: 'Whole milk, fresh, 3.5 % fat, pasteurised',
    kcal: 62, protein: 3.55, fat: 3.49, cho: 4.03, fiber: 0, carbs: 4.03, sugars: 4.03, sodium: 34.9, water: 87.5 },
  { row: 3539, id: 'K110132', name: 'Kartoffel geschält, gekocht', nameEn: 'Potatoe peeled, boiled',
    kcal: 76, protein: 2, fat: 0.1, cho: 15.832, fiber: 2.05, carbs: 17.882, sugars: 0.65, sodium: 2.6, water: 76.3 },
];

test('BLS 4.0: all 7,140 foods load as valid rows with unique BLS codes', opts, () => {
  const all = rows();
  assert.strictEqual(all.length, 7140); // Dokumentation p. 5: "7.140 Lebensmittel"
  assert.strictEqual(new Set(all.map((r) => r.recordId)).size, all.length);
  for (const r of all) {
    assert.match(r.recordId, /^[A-Z][0-9A-Z]{6}$/);
    assert.strictEqual(r.group, r.recordId[0]);
    assert.strictEqual(r.db, 'bls');
    assert.strictEqual(r.version, '4.0');
    assert.strictEqual(r.carbsBasis, 'available');
    assert.ok(r.nameEn, `${r.recordId}: BLS publishes an English name for every food`);
    assert.strictEqual(r.nameHe, null);
    assert.strictEqual(r.edible, null);
    assert.deepStrictEqual(r.portions, []);
  }
  // Every food has a published ENERCC, so no row needs the kJ fallback note.
  assert.strictEqual(all.filter((r) => r.per100g.kcal === null).length, 0);
  assert.strictEqual(SOURCE.db, 'bls');
  assert.strictEqual(SOURCE.version, '4.0');
});

for (const k of KNOWN) {
  test(`BLS 4.0: ${k.id} ${k.name} (sheet row ${k.row}) matches the file`, opts, () => {
    const r = byId(k.id);
    assert.strictEqual(r.name, k.name);
    assert.strictEqual(r.nameEn, k.nameEn);
    assert.strictEqual(r.per100g.kcal, k.kcal);
    assert.strictEqual(r.per100g.protein, k.protein);
    assert.strictEqual(r.per100g.fat, k.fat);
    assert.strictEqual(r.carbsPublished, k.cho);
    assert.strictEqual(r.per100g.fiber, k.fiber);
    assert.strictEqual(r.per100g.carbs, k.carbs);
    assert.strictEqual(r.per100g.sugars, k.sugars);
    assert.strictEqual(r.per100g.sodium, k.sodium); // NA is published in mg/100g
    assert.strictEqual(r.per100g.water, k.water);
    assert.strictEqual(r.kcalBasis, 'bls:ENERCC');
    assert.match(r.derivedFrom, /^ENERCC:Formelberechnung; PROT625:/);
  });
}

test('BLS 4.0: "<LOD" and "TR" become null with a note; "-" is null; a published 0 stays 0', opts, () => {
  const bread = byId('B311000'); // row 201: ALC "<LOD" (Analyse)
  assert.strictEqual(bread.per100g.alcohol, null);
  assert.ok(bread.notes.some((n) => /alcohol \(ALC\): published <LOD/.test(n)));
  assert.strictEqual(bread.derivedFrom, 'ENERCC:Formelberechnung; PROT625:Analyse; FAT:Analyse; CHO:Formelberechnung; FIBT:Analyse');

  const egg = byId('E111100'); // row 231: FIBT 0, origin "Logische Null"
  assert.strictEqual(egg.per100g.fiber, 0);
  assert.match(egg.derivedFrom, /FIBT:Logische Null/);

  const must = byId('P355000'); // row 97 "Most": FIBT "-", CHO 1.6
  assert.strictEqual(must.per100g.fiber, null);
  assert.strictEqual(must.per100g.carbs, 1.6);
  assert.ok(must.notes.some((n) => /no fibre value/.test(n)));

  const beer = byId('P150000'); // row 374 "Weizenbier kristallklar": FAT "TR", FIBT "TR", CHO 2.433
  assert.strictEqual(beer.per100g.fat, null);
  assert.strictEqual(beer.per100g.fiber, null);
  assert.strictEqual(beer.per100g.carbs, 2.433);
  assert.ok(beer.notes.some((n) => /fat \(FAT\): published TR/.test(n)));
  assert.match(beer.derivedFrom, /FIBT:Spuren/);
});

test('BLS 4.0: derivedFrom lists each published reference once', opts, () => {
  const potato = byId('K110132'); // row 3539: FAT Literatur, FIBT Literatur, different references
  assert.strictEqual(potato.derivedFrom,
    'ENERCC:Formelberechnung; PROT625:Analyse; FAT:Literatur[1]; CHO:Formelberechnung; FIBT:Literatur[2] | refs: '
    + '[1] Health, D. o; Nutrient analysis of fruit and vegetables; 2013 '
    + '[2] Converted value from: Li, B. W. and Andrews, K. W.; Individual sugars, soluble, and insoluble dietary fiber contents of 70 high consumption foods.; Journal of Food Composition and Analysis; 2002; 15');
});

test('BLS 4.0: erratum items are noted, values stay as published', opts, () => {
  const all = rows();
  // Erratum section 3 / Anhang 7.4: 411 foods with OLSAC, energy double-counted.
  assert.strictEqual(all.filter((r) => r.notes.some((n) => /erratum .*section 3/.test(n))).length, 411);
  const syrup = byId('S151000'); // row 426: ENERCC 413, OLSAC 47.7 (erratum: +23.1 %)
  assert.strictEqual(syrup.per100g.kcal, 413);
  assert.ok(syrup.notes.some((n) => /OLSAC here = 47\.7 g/.test(n)));
  // Erratum section 6 / Anhang 7.7: "Sardelle roh" plus 16 derived entries, no replacement value.
  assert.strictEqual(all.filter((r) => r.notes.some((n) => /erratum .*section 6/.test(n))).length, 17);
  const anchovy = byId('T104100'); // row 166: FAT 13.7, ENERCC 204 (the erratum quotes the same)
  assert.strictEqual(anchovy.per100g.fat, 13.7);
  assert.strictEqual(anchovy.per100g.kcal, 204);
});
