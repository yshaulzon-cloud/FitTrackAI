// Every value of a food copied from an official record equals that record's value (rounded to one
// decimal), and the record itself is the one the build read from the source file. Replaces the
// former utils/usdaCheck.test.js, which only guarded the 238 USDA-checked legacy entries.
// No source files needed: the record values are in data/foods/source-records.json, written by the
// build (scripts/food-import/source-excerpt.js) and re-checked against the files by build.test.js.
//
// Run: cd server && node --test utils/foodSourceValues.test.js
const test = require('node:test');
const assert = require('node:assert');
const data = require('../data/foods/foods.json');
const excerpt = require('../data/foods/source-records.json');
const { round1, NUTRIENTS } = require('../scripts/food-import/source-excerpt');

test('every food copied from an official record carries exactly that record\'s values', () => {
  const off = [];
  for (const f of data.foods) {
    if (!f.source || f.source.db === 'label') continue;
    const rec = excerpt.records[`${f.source.db}:${f.source.recordId}`];
    if (!rec) { off.push(`${f.id}: record ${f.source.db}:${f.source.recordId} missing from source-records.json`); continue; }
    if (rec.name !== f.source.name || rec.version !== f.source.version) off.push(`${f.id}: source name/version differ from the record`);
    for (const k of NUTRIENTS) if (f.per100g[k] !== round1(rec.per100g[k])) off.push(`${f.id} ${k}: ${f.per100g[k]} vs record ${rec.per100g[k]}`);
  }
  assert.deepStrictEqual(off, []);
});

test('source-records.json holds only records that foods.json uses', () => {
  const used = new Set(data.foods.filter((f) => f.source && f.source.db !== 'label').map((f) => `${f.source.db}:${f.source.recordId}`));
  assert.deepStrictEqual(Object.keys(excerpt.records).filter((k) => !used.has(k)), []);
});
