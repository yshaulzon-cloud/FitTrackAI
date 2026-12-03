// The build is reproducible: the same curated.json and source files give the same bytes, and the
// committed foods.json / food-db-report.md are exactly what the build produces now.
// Needs the source files (C:/areto-tools/food-sources or FOOD_SOURCES_DIR); skips without them.
// Run: cd server && node --test "scripts/food-import/**/*.test.js"
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { haveSource } = require('./lib/sources');
const { build, catalogData, foodsJson, report } = require('./build');

const skip = !haveSource('usda', 'sr-legacy-2018-04') && 'source files not downloaded';
const SERVER = path.join(__dirname, '..', '..');

// A minimal curated input around one food, for the rule tests below.
const banana = (extra = {}) => ({ schema: 1, foods: [{ id: 'areto:banana-test', names: { he: ['בננה'], en: ['banana'] }, primary: { db: 'fdc-sr', recordId: '173944' }, checks: [], ...extra }] });
const rulesOf = (r) => r.errors.map((e) => e.rule);

test('a primary record is copied exactly, rounded to one decimal; an independent passing check makes it cross-checked', { skip: (!haveSource('cofid', '2021') || skip) && 'source files not downloaded' }, () => {
  const r = build({ curated: banana({ checks: [{ db: 'cofid', recordId: '14-318' }] }) });
  assert.deepStrictEqual(r.errors, []);
  const f = r.foods[0];
  assert.deepStrictEqual(f.source, { db: 'fdc-sr', recordId: '173944', version: '2018-04', name: 'Bananas, raw' });
  assert.deepStrictEqual([f.per100g.kcal, f.per100g.protein, f.per100g.carbs, f.per100g.fat, f.per100g.fiber], [89, 1.1, 22.8, 0.3, 2.6]); // SR: 89 / 1.09 / 22.84 / 0.33 / 2.6
  assert.strictEqual(f.checks[0].pass, true);
  assert.strictEqual(f.checks[0].independent, true);
  assert.strictEqual(f.confidence, 'cross-checked');
});

test('a check that differs beyond the threshold is a conflict until a written decision is recorded', { skip }, () => {
  const wrong = { db: 'fdc-sr', recordId: '171477' }; // roasted chicken breast, not a banana
  assert.ok(rulesOf(build({ curated: banana({ checks: [wrong] }) })).includes('conflict'));
  const decided = build({ curated: banana({ checks: [wrong], decisions: [{ ...wrong, text: 'test: deliberately kept' }] }) });
  assert.ok(!rulesOf(decided).includes('conflict'));
  assert.strictEqual(decided.foods[0].checks[0].decision, 'test: deliberately kept');
});

test('a check copied from the same source family is refused as not independent', { skip: (!haveSource('cnf', '2026') || skip) && 'source files not downloaded' }, () => {
  // CNF 1704 "Banana, raw" is declared "No change from USDA": it cannot cross-check USDA.
  assert.ok(rulesOf(build({ curated: banana({ checks: [{ db: 'cnf', recordId: '1704' }] }) })).includes('notIndependent'));
});

test('a Ministry of Health record per 100 g as purchased is refused as primary', { skip: (!haveSource('moh', '2022-10-26') || skip) && 'source files not downloaded' }, () => {
  const r = build({ curated: { schema: 1, foods: [{ id: 'areto:banana-peel-test', names: { he: ['בננה'], en: ['banana'] }, primary: { db: 'moh', recordId: '3226' }, checks: [] }] } });
  assert.ok(rulesOf(r).includes('asPurchased'));
});

test('a food with neither a primary record nor legacy values fails; an unknown record id fails loudly', { skip }, () => {
  assert.ok(rulesOf(build({ curated: { schema: 1, foods: [{ id: 'areto:nothing', names: { he: ['כלום'], en: ['nothing'] }, checks: [] }] } })).includes('source'));
  assert.throws(() => build({ curated: banana({ primary: { db: 'fdc-sr', recordId: '999999999' } }) }), /no fdc-sr record "999999999"/);
});

test('two builds give identical bytes, equal to the committed files', { skip }, () => {
  const a = build(); const b = build();
  assert.deepStrictEqual(a.errors, []);
  const catA = catalogData(a); const catB = catalogData(b);
  assert.strictEqual(foodsJson(a), foodsJson(b));
  assert.strictEqual(report({ ...a, catalog: catA }), report({ ...b, catalog: catB }));
  assert.ok(Buffer.compare(catA.gz, catB.gz) === 0, 'the catalog build is not reproducible');
  assert.ok(Buffer.compare(catA.gz, fs.readFileSync(path.join(SERVER, 'data', 'foods', 'catalog.json.gz'))) === 0, 'catalog.json.gz is stale: run node scripts/food-import/build.js');
  assert.strictEqual(foodsJson(a), fs.readFileSync(path.join(SERVER, 'data', 'foods', 'foods.json'), 'utf8'), 'foods.json is stale: run node scripts/food-import/build.js');
  assert.strictEqual(report({ ...a, catalog: catA }), fs.readFileSync(path.join(SERVER, '..', 'docs', 'food-db-report.md'), 'utf8'), 'food-db-report.md is stale');
  assert.strictEqual(a.sourceRecords, fs.readFileSync(path.join(SERVER, 'data', 'foods', 'source-records.json'), 'utf8'), 'source-records.json is stale (or an edit of it): run node scripts/food-import/build.js');
});
