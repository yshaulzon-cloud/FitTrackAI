// Re-checks the committed food database (data/foods/foods.json) against every build rule, without
// the official source files: a hand edit of foods.json, or a build from a broken curated.json, fails here.
// The rules themselves live in data/foods/integrity.js (shared with scripts/food-import/build.js).
//
// Run: cd server && node --test utils/foodDbIntegrity.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const data = require('../data/foods/foods.json');
const { FOODS, FOOD_DB } = require('../data/foods');
const { evaluate, NUTRIENTS, CONFIDENCE } = require('../data/foods/integrity');
const calc = require('./calculations');

const REPORT = path.join(__dirname, '..', '..', 'docs', 'food-db-report.md');
const decimals = (x) => { const s = String(x); return s.includes('.') ? s.split('.')[1].length : 0; };

test('foods.json has the expected shape', () => {
  assert.strictEqual(data.schema, 1);
  assert.ok(Array.isArray(data.foods) && data.foods.length > 0);
  for (const f of data.foods) {
    assert.match(f.id, /^(areto|il|fdc|bls|cofid|cnf|afcd):\S+$/, `id ${f.id}`);
    assert.ok(Array.isArray(f.names.he) && Array.isArray(f.names.en), `${f.id} names`);
    for (const k of NUTRIENTS) assert.ok(k in f.per100g, `${f.id} per100g.${k}`);
    assert.ok(CONFIDENCE.includes(f.confidence), `${f.id} confidence ${f.confidence}`);
    assert.ok(Array.isArray(f.checks) && Array.isArray(f.portions), `${f.id} checks/portions`);
  }
});

test('every build rule passes (waivers only on legacy entries, none stale)', () => {
  const { errors, waived } = evaluate(data.foods);
  assert.deepStrictEqual(errors, []);
  const declared = data.foods.reduce((a, f) => a + (f.waivers || []).length, 0);
  assert.strictEqual(waived.filter((w, i, all) => all.findIndex((x) => x.id === w.id && x.rule === w.rule) === i).length, declared, 'every waiver is used');
});

test('no value without a source: a food without a source record is unverified, legacy and has a reason', () => {
  for (const f of data.foods) {
    if (f.source) {
      for (const k of ['db', 'recordId', 'version', 'name']) assert.ok(f.source[k], `${f.id} source.${k}`);
      assert.notStrictEqual(f.confidence, 'unverified', `${f.id} has a source but is unverified`);
      for (const k of NUTRIENTS) if (f.per100g[k] !== null) assert.ok(decimals(f.per100g[k]) <= 1, `${f.id} ${k}=${f.per100g[k]} has more than one decimal`);
    } else {
      assert.strictEqual(f.confidence, 'unverified', `${f.id} has no source`);
      assert.strictEqual(f.legacy, true, `${f.id} has no source and is not a legacy entry`);
      assert.ok((f.unverifiedReason || '').trim(), `${f.id} unverified without a reason`);
    }
  }
});

test('cross-checks: every check is computed; a failing one carries a decision; cross-checked means an independent pass', () => {
  for (const f of data.foods) {
    for (const c of f.checks) {
      assert.ok(c.db && c.recordId && c.name && c.diffPct && typeof c.pass === 'boolean', `${f.id} check ${c.db}:${c.recordId}`);
      if (!c.pass) assert.ok((c.decision || '').trim(), `${f.id}: ${c.db} ${c.recordId} fails without a decision`);
    }
    if (f.confidence === 'cross-checked') assert.ok(f.checks.some((c) => c.pass && c.independent === true), `${f.id} cross-checked without an independent passing check`);
  }
});

test('the report lists every unverified food', () => {
  const report = fs.readFileSync(REPORT, 'utf8');
  const missing = data.foods.filter((f) => f.confidence === 'unverified').map((f) => f.names.he[0] || f.names.en[0]).filter((n) => !report.includes(n));
  assert.deepStrictEqual(missing, []);
});

test('each integrity rule catches a broken food (and a waiver is accepted on legacy entries only)', () => {
  const base = () => ({
    id: 'areto:test', names: { he: ['מבחן'], en: ['test'] }, state: null, checks: [], portions: [], confidence: 'single-source',
    source: { db: 'fdc-sr', recordId: '1', version: 'v', name: 'x' },
    per100g: { kcal: 100, protein: 5, carbs: 10, fiber: 2, sugars: 3, fat: 4.4, satFat: 1, sodium: 10, alcohol: null },
  });
  const rules = (mod) => { const f = base(); mod(f); return evaluate([f]).errors.map((e) => e.rule); };
  assert.deepStrictEqual(rules(() => {}), [], 'the base food is valid');
  assert.ok(rules((f) => { f.per100g.fat = NaN; }).includes('number'));
  assert.ok(rules((f) => { f.per100g.protein = -1; }).includes('number'));
  assert.ok(rules((f) => { f.per100g.fiber = 11; }).includes('fiber'));
  assert.ok(rules((f) => { f.per100g.sugars = 11; }).includes('sugars'));
  assert.ok(rules((f) => { f.per100g.satFat = 5; }).includes('satFat'));
  assert.ok(rules((f) => { Object.assign(f.per100g, { protein: 50, carbs: 40, fat: 11, fiber: 0, sugars: 0, satFat: 0, kcal: 459 }); }).includes('macroSum'));
  assert.ok(rules((f) => { Object.assign(f.per100g, { protein: 0, carbs: 0, fiber: 0, sugars: 0, fat: 100, satFat: 10, kcal: 903 }); }).includes('kcalMax'));
  assert.ok(rules((f) => { f.per100g.kcal = 160; }).includes('atwater'));
  assert.deepStrictEqual(rules((f) => { f.per100g.kcal = 160; f.atwaterNote = 'specific Atwater factors'; }), [], 'a written explanation clears the Atwater rule');
  assert.ok(rules((f) => { f.names.en = []; }).includes('names'));
  assert.deepStrictEqual(rules((f) => { f.names.en = []; f.tail = true; }), [], 'a tail record may have one language');
  assert.ok(rules((f) => { f.source = null; }).includes('source'));
  assert.ok(rules((f) => { f.source = null; f.confidence = 'unverified'; }).includes('source'), 'unverified needs a reason');
  assert.ok(rules((f) => { f.waivers = [{ rule: 'atwater', reason: 'x' }]; f.per100g.kcal = 160; }).includes('waiver'), 'waiver on a non-legacy food');
  assert.deepStrictEqual(rules((f) => { f.legacy = true; f.waivers = [{ rule: 'atwater', reason: 'old value' }]; f.per100g.kcal = 160; }), []);
  assert.ok(rules((f) => { f.legacy = true; f.waivers = [{ rule: 'atwater', reason: 'old value' }]; }).includes('waiver'), 'a stale waiver fails');
  const two = [base(), { ...base(), id: 'areto:test-2' }];
  assert.ok(evaluate(two).errors.some((e) => e.rule === 'duplicateName'), 'one name on two foods');
  assert.ok(evaluate([base(), base()]).errors.some((e) => e.rule === 'id'), 'duplicate id');
});

test('FOOD_DB is the engine view of foods.json, and calculations.js exports that very array', () => {
  assert.strictEqual(calc.FOOD_DB, FOOD_DB);
  const usable = FOODS.filter((f) => ['kcal', 'protein', 'carbs', 'fat'].every((k) => typeof f.per100g[k] === 'number'));
  assert.strictEqual(FOOD_DB.length, usable.length);
  FOOD_DB.forEach((e, i) => {
    const f = usable[i];
    assert.deepStrictEqual(e.keys, [...f.names.he, ...f.names.en]);
    assert.deepStrictEqual([e.cal, e.p, e.c, e.f, e.fb], [f.per100g.kcal, f.per100g.protein, f.per100g.carbs, f.per100g.fat, f.per100g.fiber ?? 0]);
  });
});
