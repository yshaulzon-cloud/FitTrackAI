// Search over the whole food database (task 14, utils/foodSearch.js). Works without the source files.
// Run: cd server && node --test utils/foodSearch.test.js
const test = require('node:test');
const assert = require('node:assert');
const { FOOD_DB, estimator } = require('./calculations');
const { searchFoods } = require('./foodSearch');

const search = (q) => searchFoods(q, { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit: 8 });
const ids = (q) => search(q).map((r) => r.id);

test('"חזה" puts chicken breast first; "פד" finds pad thai; exact beats prefix beats inside', () => {
  assert.strictEqual(ids('חזה')[0], 'areto:chicken-breast');
  assert.ok(ids('פד').includes('areto:pad-thai'));
  assert.strictEqual(ids('חומוס')[0], 'areto:hummus');
  assert.strictEqual(ids('banana')[0], 'areto:banana');
  const r = search('ניצל').map((x) => x.nameHe);
  assert.ok(r.some((n) => /שניצל/.test(n)), 'a match inside a word is found too');
});

test('eight results at most; each keeps the fields the app reads and adds source and confidence', () => {
  const r = search('עוף');
  assert.ok(r.length === 8);
  for (const x of r) {
    for (const k of ['name', 'nameHe', 'nameEn', 'cal', 'p', 'c', 'f', 'fb', 'serving', 'source', 'confidence']) assert.ok(k in x, `${k} missing`);
    assert.ok(typeof x.cal === 'number' && typeof x.p === 'number');
  }
  assert.strictEqual(search('חזה עוף')[0].source, 'usda');
  assert.ok(['cross-checked', 'single-source', 'derived', 'label', 'unverified'].includes(search('חזה עוף')[0].confidence));
});

test('the catalog is searched too: a food that is not curated is found, Israeli records before foreign ones', () => {
  const r = search('בורקס תרד');
  assert.ok(r.length && r[0].id.startsWith('moh:'), JSON.stringify(r[0]));
  assert.ok(search('pho').some((x) => x.id === 'areto:pho'));
  assert.ok(search('quinoa').length === 8);
});

test('full and defective spelling, and a Hebrew prefix, find the same food', () => {
  assert.strictEqual(ids('עגבניה')[0], ids('עגבנייה')[0]);
  assert.strictEqual(ids('שוארמה')[0], ids('שווארמה')[0]);
  assert.strictEqual(ids('והחומוס')[0], 'areto:hummus');
  assert.deepStrictEqual(search(''), []);
});

test('speed: p95 under 30 ms per query over the whole database (after the catalog is loaded once)', () => {
  search('א'); // load
  const qs = ['ח', 'חז', 'חזה', 'חזה ע', 'חזה עוף', 'א', 'או', 'אור', 'אורז', 'ב', 'במ', 'במב', 'פיצה', 'שוקולד', 'ch', 'chi', 'chicken', 'rice', 'bread', 'יוגורט', 'קוטג', 'סל', 'סלט ירקות', 'גבינה צהובה', 'עוגת גבינה', 'pad', 'פד תאי', 'תות', 'קפה', 'bananas'];
  const times = [];
  for (let round = 0; round < 3; round++) for (const q of qs) { const t0 = process.hrtime.bigint(); search(q); times.push(Number(process.hrtime.bigint() - t0) / 1e6); }
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95)];
  console.log(`# search p95 ${p95.toFixed(1)} ms, median ${times[Math.floor(times.length / 2)].toFixed(1)} ms over ${times.length} queries`);
  assert.ok(p95 < 30, `p95 ${p95.toFixed(1)} ms`);
});

// ── the suggestion list while typing (strong: true) ──
const strong = (q, limit = 5) => searchFoods(q, { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit, strong: true });
// A food matches when ANY of its names has a word starting with the query (a curated food has several names: the
// one shown is the first, the match may be on another — "ביצה" finds the food shown as "ביצים").
// (names of the ten translated languages count too: the search covers every language, "banana" finds the plantain by its Portuguese name)
const namesOf = (r) => { const e = FOOD_DB.find((d) => d.id === r.id); return e ? [...e.keys, ...(e.more || [])] : [r.nameHe, r.nameEn].filter(Boolean); };
const startsAWord = (r, w) => namesOf(r).some((n) => n.split(/[\s,]+/).some((x) => x.toLowerCase().startsWith(w.toLowerCase())));

test('strong: at most the limit, and every suggestion has a name word that starts with what was typed', () => {
  for (const q of ['ביצה', 'עוף', 'אורז', 'banana', 'קפה']) {
    const r = strong(q);
    assert.ok(r.length > 0 && r.length <= 5, `${q}: ${r.length}`);
    for (const x of r) assert.ok(startsAWord(x, q), `${q} → ${x.nameHe} (${namesOf(x).join(' | ')})`);
  }
});

test('strong: a fragment that only appears inside another word suggests nothing ("ניצל" is not "שניצל")', () => {
  assert.deepStrictEqual(strong('ניצל'), []);
  assert.ok(search('ניצל').length > 0, 'the older list still finds it, for apps that were installed before');
});

test('strong: curated foods come before catalog records', () => {
  for (const q of ['ביצה', 'עוף', 'אורז', 'בננה']) {
    const r = strong(q, 8);
    const firstCatalog = r.findIndex((x) => !x.id.startsWith('areto:'));
    if (firstCatalog === -1) continue;
    assert.ok(r.slice(firstCatalog).every((x) => !x.id.startsWith('areto:')), `${q}: a curated food after a catalog record`);
  }
});

test('strong: the default list (no flag) is unchanged — still eight, with "inside a word" matches allowed', () => {
  assert.strictEqual(search('עוף').length, 8);
});

test('units: the household measures of the portions table travel with the result (egg: one piece; rice: a cup), else null', () => {
  const egg = strong('ביצה')[0];
  assert.deepStrictEqual(egg.units, { unit: 50 });
  assert.strictEqual(egg.serving, 50);
  const rice = strong('אורז').find((x) => x.id === 'areto:rice' || x.nameHe === 'אורז');
  assert.ok(rice && rice.units && rice.units.cup > 0);
  assert.strictEqual(strong('עוף')[0].units, null);
  for (const x of search('חזה')) assert.ok('units' in x, 'units key present on every result');
});

// ── the languages (task 2h, docs/food-i18n.md): `lang` chooses the name that comes back; the search covers every language ──
const inLang = (q, lang, limit = 5) => searchFoods(q, { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit, strong: true, lang });
const first = (q, lang) => (inLang(q, lang)[0] || {});

test('lang: the name comes back in the language of the app, English when the food has none', () => {
  assert.strictEqual(first('rice', 'he').name, 'אורז');
  assert.strictEqual(first('rice', 'es').name, 'arroz');
  assert.strictEqual(first('rice', 'fr').name, 'riz');
  assert.strictEqual(first('rice', 'zh').name, '米饭');
  assert.strictEqual(first('rice', 'ar').name, 'أرز');
  assert.strictEqual(first('rice', 'hi').name, 'चावल');
  assert.strictEqual(first('rice', 'ru').name, 'рис');
  assert.strictEqual(first('rice', 'bn').name, 'ভাত');
  assert.strictEqual(first('rice', 'ur').name, 'چاول');
  assert.strictEqual(first('rice', 'id').name, 'nasi');
  assert.strictEqual(first('rice', 'pt').name, 'arroz');
  assert.strictEqual(first('rice', 'en').name, 'rice');
  // an unknown tag is English; the English variants have their own spelling
  assert.strictEqual(first('rice', 'xx').name, 'rice');
  assert.strictEqual(first('eggplant', 'en-GB').name, 'aubergine');
  assert.strictEqual(first('eggplant', 'en-US').name, 'eggplant');
  // a catalog record (no names in the translated languages) comes back in English
  const cat = searchFoods('בורקס תרד', { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit: 3, lang: 'es' })[0];
  assert.ok(cat.id.startsWith('moh:') && /[a-z]/i.test(cat.name), JSON.stringify(cat.name));
  // the Hebrew and English names stay in the result for the apps that read them
  assert.ok(first('rice', 'es').nameHe && first('rice', 'es').nameEn);
});

test('lang: every language is searched whatever the app language is, and a strong query shows only strong matches', () => {
  assert.strictEqual(first('arroz', 'he').id, 'areto:rice');
  assert.strictEqual(first('arroz', 'he').name, 'אורז');
  assert.strictEqual(first('arroz', null).name, 'rice');
  for (const x of inLang('arroz', 'es', 8)) assert.ok(startsAWord(x, 'arroz'), `arroz → ${x.name}`);
  assert.deepStrictEqual(inLang('xyzzy', 'es'), []);
  for (const [q, lang, id] of [['poulet', 'fr', 'areto:chicken'], ['frango', 'pt', 'areto:chicken'], ['nasi', 'id', 'areto:rice'], ['рис', 'ru', 'areto:rice'],
    ['चावल', 'hi', 'areto:rice'], ['ভাত', 'bn', 'areto:rice'], ['چاول', 'ur', 'areto:rice'], ['أرز', 'ar', 'areto:rice'], ['米饭', 'zh', 'areto:rice']]) {
    assert.strictEqual(first(q, lang).id, id, `${q} (${lang})`);
  }
});

test('lang: Chinese is matched inside the name (no spaces between words)', () => {
  const r = inLang('胸肉', 'zh', 8).map((x) => x.id);
  assert.ok(r.includes('areto:chicken-breast') && r.includes('areto:turkey-breast'), r.join(', '));
  assert.strictEqual(first('鸡胸', 'zh').id, 'areto:chicken-breast');
  assert.strictEqual(first('鸡胸肉', 'zh').id, 'areto:chicken-breast');
  assert.deepStrictEqual(inLang('龘', 'zh'), []);
});

test('lang: an Arabic article or prefix, a Russian or Hindi or Bengali ending, and a Latin plural still find the food', () => {
  assert.strictEqual(first('الأرز', 'ar').id, 'areto:rice');
  assert.strictEqual(first('بالأرز', 'ar').id, 'areto:rice');
  assert.strictEqual(first('курицы', 'ru').id, 'areto:chicken');
  assert.strictEqual(first('केले', 'hi').id, 'areto:banana');
  assert.strictEqual(first('ডিমের', 'bn').id, 'areto:eggs');
  assert.strictEqual(first('tomates', 'es').id, 'areto:tomato');
  assert.strictEqual(first('huevos', 'es').id, 'areto:eggs');
});

test('lang: without `lang` nothing changes (the name follows the script of the query)', () => {
  assert.strictEqual(searchFoods('אורז', { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit: 3, strong: true })[0].name, 'אורז');
  assert.strictEqual(searchFoods('rice', { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit: 3, strong: true })[0].name, 'rice');
});
