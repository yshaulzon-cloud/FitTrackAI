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
const { NAME_LANGS, EN_VARIANTS } = require('../data/foods/langs');
const { displayName } = require('../data/foods/displayName');
const calc = require('./calculations');

const REPORT = path.join(__dirname, '..', '..', 'docs', 'food-db-report.md');
const decimals = (x) => { const s = String(x); return s.includes('.') ? s.split('.')[1].length : 0; };

test('foods.json has the expected shape', () => {
  assert.strictEqual(data.schema, 1);
  assert.ok(Array.isArray(data.foods) && data.foods.length > 0);
  for (const f of data.foods) {
    assert.match(f.id, /^(areto|il|fdc|bls|cofid|cnf|afcd):\S+$/, `id ${f.id}`);
    assert.ok(Array.isArray(f.names.he) && Array.isArray(f.names.en), `${f.id} names`);
    for (const lang of NAME_LANGS) assert.ok(Array.isArray(f.names[lang]), `${f.id} names.${lang}`);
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

// A valid name in each of the ten languages, for a food called "test".
const TEST_NAMES = { zh: '测试', hi: 'परीक्षण', es: 'prueba', fr: 'essai', ar: 'اختبار', bn: 'পরীক্ষা', pt: 'teste', ru: 'тест', ur: 'امتحان', id: 'ujian' };
const testNames = () => ({ he: ['מבחן'], en: ['test'], ...Object.fromEntries(NAME_LANGS.map((l) => [l, [TEST_NAMES[l]]])) });
const testSources = () => Object.fromEntries(NAME_LANGS.map((l) => [l, 'translated']));

test('every managed food has a name (or a declaration) in each of the ten languages, with its source', () => {
  for (const f of data.foods) {
    if (f.tail) continue;
    for (const lang of NAME_LANGS) {
      const src = f.nameSources[lang];
      if (f.names[lang].length) assert.strictEqual(src, 'translated', `${f.id} ${lang}`);
      else assert.ok(['same-as-en', 'absent'].includes(src), `${f.id} ${lang}: no name and no declaration`);
    }
  }
  // the translation record of every language is in the file head: who wrote it, when, whether a person reviewed it
  for (const lang of [...NAME_LANGS, 'en']) {
    const t = data.nameTranslation[lang];
    assert.ok(t && t.kind && t.by && t.date && typeof t.reviewed === 'boolean', `nameTranslation.${lang}`);
  }
});

test('English variants: every variant finds the food under every English name, and each shows its own name', () => {
  const eggplant = FOODS.find((f) => f.id === 'areto:eggplant');
  assert.ok(eggplant.names.en.includes('eggplant') && eggplant.names.en.includes('aubergine'));
  assert.deepStrictEqual(EN_VARIANTS, ['en-US', 'en-GB', 'en-AU', 'en']);
  assert.strictEqual(displayName(eggplant, 'en-US'), 'eggplant');
  assert.strictEqual(displayName(eggplant, 'en-GB'), 'aubergine');
  assert.strictEqual(displayName(eggplant, 'en'), 'aubergine', 'International English follows the British names');
  assert.strictEqual(displayName(eggplant, 'en-AU'), 'eggplant');
  const chips = FOODS.find((f) => f.id === 'areto:chips-snack');
  assert.deepStrictEqual(['en-US', 'en-GB', 'en-AU'].map((v) => displayName(chips, v)), ['potato chips', 'crisps', 'potato chips']);
  // a display name is always one of the food's own English names
  for (const f of FOODS) for (const [v, n] of Object.entries(f.enDisplay || {})) assert.ok(f.names.en.includes(n), `${f.id} ${v} "${n}"`);
});

test('displayName: the language of the tag, English when the food has no name there, Hebrew for he', () => {
  const rice = FOODS.find((f) => f.id === 'areto:rice');
  assert.strictEqual(displayName(rice, 'es'), rice.names.es[0]);
  assert.strictEqual(displayName(rice, 'zh'), rice.names.zh[0]);
  assert.strictEqual(displayName(rice, 'he'), rice.names.he[0]);
  assert.strictEqual(displayName(rice, 'xx'), rice.names.en[0], 'an unknown tag is English');
  const brand = FOODS.find((f) => f.nameSources && Object.values(f.nameSources).includes('same-as-en'));
  const lang = Object.keys(brand.nameSources).find((l) => brand.nameSources[l] === 'same-as-en');
  assert.strictEqual(displayName(brand, lang), brand.names.en[0], 'same-as-en shows the English name');
});

test('each integrity rule catches a broken food (and a waiver is accepted on legacy entries only)', () => {
  const base = () => ({
    id: 'areto:test', names: testNames(), nameSources: testSources(), state: null, checks: [], portions: [], confidence: 'single-source',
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
  // names in the ten languages
  assert.ok(rules((f) => { f.names.es = []; delete f.nameSources.es; }).includes('names'), 'no Spanish name and no declaration');
  assert.deepStrictEqual(rules((f) => { f.names.es = []; f.nameSources.es = 'same-as-en'; }), [], 'same-as-en is a declaration');
  assert.deepStrictEqual(rules((f) => { f.names.zh = []; f.nameSources.zh = 'absent'; }), [], 'absent is a declaration');
  assert.ok(rules((f) => { delete f.names.fr; }).includes('names'), 'a language missing altogether');
  assert.ok(rules((f) => { f.nameSources.ru = 'guessed'; }).includes('names'), 'an unknown source');
  assert.ok(rules((f) => { delete f.nameSources.pt; }).includes('names'), 'names without their source');
  assert.ok(rules((f) => { f.names.zh = ['מבחן']; }).includes('names'), 'Hebrew letters in a Chinese name');
  assert.ok(rules((f) => { f.names.zh = ['test']; }).includes('names'), 'the first Chinese name must contain Han characters');
  assert.deepStrictEqual(rules((f) => { f.names.zh = ['测试', 'Test']; }), [], 'a Latin alias is fine (brands)');
  assert.ok(rules((f) => { f.names.ru = ['тест', '测试']; }).includes('names'), 'Han characters in a Russian name');
  assert.ok(rules((f) => { f.names.es = ['prueba', 'тест']; }).includes('names'), 'Cyrillic in a Spanish name');
  assert.ok(rules((f) => { f.names.ar = ['اختبار', 'اختبار']; }).includes('names'), 'the same name twice');
  assert.ok(rules((f) => { f.source = null; }).includes('source'));
  assert.ok(rules((f) => { f.source = null; f.confidence = 'unverified'; }).includes('source'), 'unverified needs a reason');
  assert.ok(rules((f) => { f.waivers = [{ rule: 'atwater', reason: 'x' }]; f.per100g.kcal = 160; }).includes('waiver'), 'waiver on a non-legacy food');
  assert.deepStrictEqual(rules((f) => { f.legacy = true; f.waivers = [{ rule: 'atwater', reason: 'old value' }]; f.per100g.kcal = 160; }), []);
  assert.ok(rules((f) => { f.legacy = true; f.waivers = [{ rule: 'atwater', reason: 'old value' }]; }).includes('waiver'), 'a stale waiver fails');
  const two = [base(), { ...base(), id: 'areto:test-2' }];
  assert.ok(evaluate(two).errors.some((e) => e.rule === 'duplicateName'), 'one name on two foods');
  // the same name on two foods across two different languages is also a duplicate (the reader understands all languages at once)
  const other = { ...base(), id: 'areto:test-2', names: { ...testNames(), he: ['אחר'], en: ['other'], es: ['otro'], fr: ['autre'], ar: ['آخر'], ru: ['другое'], zh: ['其他'], hi: ['अन्य'], bn: ['অন্য'], ur: ['دوسرا'], pt: ['teste'], id: ['lain'] } };
  assert.ok(evaluate([base(), other]).errors.some((e) => e.rule === 'duplicateName'), 'Portuguese "teste" on two foods');
  const accents = { ...other, names: { ...other.names, pt: ['outro'], es: ['PRUEBA'] } };
  assert.ok(evaluate([base(), accents]).errors.some((e) => e.rule === 'duplicateName'), 'case folds');
  const arabic = { ...other, names: { ...other.names, pt: ['outro'], ar: ['الاختبار'] } };
  assert.ok(evaluate([base(), arabic]).errors.some((e) => e.rule === 'duplicateName'), 'the Arabic article folds');
  assert.ok(evaluate([base(), base()]).errors.some((e) => e.rule === 'id'), 'duplicate id');
});

test('FOOD_DB is the engine view of foods.json, and calculations.js exports that very array', () => {
  assert.strictEqual(calc.FOOD_DB, FOOD_DB);
  const usable = FOODS.filter((f) => ['kcal', 'protein', 'carbs', 'fat'].every((k) => typeof f.per100g[k] === 'number'));
  assert.strictEqual(FOOD_DB.length, usable.length);
  FOOD_DB.forEach((e, i) => {
    const f = usable[i];
    assert.deepStrictEqual(e.keys, [...f.names.he, ...f.names.en]);
    assert.deepStrictEqual(e.more, NAME_LANGS.flatMap((l) => f.names[l] || []));
    assert.deepStrictEqual([e.cal, e.p, e.c, e.f, e.fb], [f.per100g.kcal, f.per100g.protein, f.per100g.carbs, f.per100g.fat, f.per100g.fiber ?? 0]);
  });
});
