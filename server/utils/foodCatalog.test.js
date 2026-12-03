// The generated catalog (data/foods/catalog.json.gz, rules in scripts/food-import/catalog.js, docs/food-sources.md §12):
// every complete record of the approved sources that no curated food carries. Works without the source files.
// Run: cd server && node --test utils/foodCatalog.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const catalog = require('../data/foods/catalog');
const { FOODS } = require('../data/foods');

const DBS = ['moh', 'fdc-foundation', 'fdc-sr', 'fndds', 'bls', 'cofid', 'cnf', 'afcd'];
const HEB = /[֐-׿]/;

test('requiring the food database does not load the catalog (start-up and memory are untouched)', () => {
  const idx = path.join(__dirname, '..', 'data', 'foods', 'index.js');
  for (const k of Object.keys(require.cache)) if (k.endsWith('index.js') && k.includes('foods') || k.endsWith('catalog.js')) delete require.cache[k];
  require(idx);
  assert.ok(!Object.keys(require.cache).some((k) => k.endsWith(`foods${path.sep}catalog.js`)), 'data/foods/index.js must not require catalog.js');
});

test('the catalog is complete: tens of thousands of records, unique ids, every value a number', () => {
  const recs = catalog.records();
  assert.ok(recs.length >= 30000, `only ${recs.length} records`);
  assert.strictEqual(new Set(recs.map((r) => r.id)).size, recs.length, 'duplicate ids');
  for (const r of recs) {
    assert.ok(DBS.includes(r.src[0]), `${r.id}: unknown source ${r.src[0]}`);
    assert.strictEqual(r.id, `${r.src[0]}:${r.src[1]}`);
    assert.ok(r.he || r.en, `${r.id}: no name`);
    assert.strictEqual(r.v.length, catalog.FIELDS.length, r.id);
    for (const i of [0, 1, 2, 5]) assert.ok(typeof r.v[i] === 'number' && r.v[i] >= 0, `${r.id}: ${catalog.FIELDS[i]} = ${r.v[i]}`); // kcal, protein, carbs, fat always published
    assert.ok(r.v[0] <= 902, `${r.id}: ${r.v[0]} kcal per 100 g is impossible`);
    assert.ok(r.v[3] === null || r.v[3] <= r.v[2] + 0.11, `${r.id}: fibre ${r.v[3]} > carbs ${r.v[2]}`);
  }
});

test('a record that a curated food already carries (primary or check) is not repeated in the catalog', () => {
  const used = new Set();
  for (const f of FOODS) { if (f.source) used.add(`${f.source.db}:${f.source.recordId}`); for (const c of f.checks) used.add(`${c.db}:${c.recordId}`); }
  const dup = catalog.records().filter((r) => used.has(r.id)).map((r) => r.id);
  assert.deepStrictEqual(dup, []);
});

test('names: translated Hebrew names say so, carry Hebrew letters, and a record without a Hebrew name says nothing', () => {
  for (const r of catalog.records()) {
    if (r.nameSource === 'translated') assert.ok(r.he && HEB.test(r.he), `${r.id}: marked translated without a Hebrew name`);
    else if (r.nameSource === 'source') assert.ok(r.he, `${r.id}: source name missing`);
    else assert.ok(!r.he, `${r.id}: has a Hebrew name but no nameSource`);
    if (r.he) assert.ok(!/[\u0001\u0002]/.test(r.he) && !r.he.includes('undefined') && !r.he.includes('dangling'), `${r.id}: broken name ${r.he}`);
    if (r.src[0] === 'moh') assert.strictEqual(r.nameSource, 'source', `${r.id}: a Ministry of Health record keeps its own Hebrew name`);
  }
  const share = catalog.records().filter((r) => r.he).length / catalog.records().length;
  assert.ok(share > 0.85, `only ${Math.round(share * 100)}% of the records have a Hebrew name`);
});

test('merged records: the extra sources are other sources, with agreement and independence flags', () => {
  const merged = catalog.records().filter((r) => r.also);
  assert.ok(merged.length > 500, 'the same food from two sources should have been merged');
  for (const r of merged) for (const a of r.also) {
    assert.strictEqual(a.length, 4);
    assert.ok(DBS.includes(a[0]) && a[0] !== r.src[0], `${r.id}: also ${a[0]}`);
    assert.ok([0, 1].includes(a[2]) && [0, 1].includes(a[3]));
  }
});

test('findByName finds a record by its exact name, in either language, ignoring case and punctuation', () => {
  const r = catalog.records().find((x) => x.he && x.en);
  assert.ok(catalog.findByName(r.en.toUpperCase()).some((x) => x.id === r.id));
  assert.ok(catalog.findByName(r.he).some((x) => x.id === r.id));
  assert.deepStrictEqual(catalog.findByName('zzz no such food zzz'), []);
  assert.strictEqual(catalog.per100g(r).kcal, r.v[0]);
});
