// Cross-language search of the catalog through the word glossary (utils/catalogWords.js, docs/food-i18n.md §11).
// Run: cd server && node --test utils/catalogWords.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { FOOD_DB, estimator } = require('./calculations');
const { searchFoods } = require('./foodSearch');
const { englishQueries, stem, LANGS } = require('./catalogWords');

const DIR = path.join(__dirname, '..', 'data', 'foods', 'catalog-words');
const read = (l) => JSON.parse(fs.readFileSync(path.join(DIR, `${l}.json`), 'utf8'));
const search = (q, lang = null, extra = {}) => searchFoods(q, { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit: 8, lang, ...extra });

const SCRIPT = {
  es: /^[\p{Script=Latin}0-9 '-]+$/u, fr: /^[\p{Script=Latin}0-9 '-]+$/u, pt: /^[\p{Script=Latin}0-9 '-]+$/u, id: /^[\p{Script=Latin}0-9 '-]+$/u,
  ru: /^[\p{Script=Cyrillic} -]+$/u, ar: /^[\p{Script=Arabic}‌ ]+$/u, ur: /^[\p{Script=Arabic}‌ ]+$/u, zh: /^\p{Script=Han}+$/u,
  hi: /^[\p{Script=Devanagari} ]+$/u, bn: /^[\p{Script=Bengali} -]+$/u,
};

test('glossary files: the same 383 English words in all ten languages, each with at least one translation in its own script', () => {
  const base = Object.keys(read('es').words);
  assert.ok(base.length >= 383);
  assert.deepStrictEqual(LANGS.slice().sort(), ['ar', 'bn', 'es', 'fr', 'hi', 'id', 'pt', 'ru', 'ur', 'zh']);
  for (const l of LANGS) {
    const g = read(l);
    assert.strictEqual(g.lang, l);
    assert.strictEqual(g.translation.reviewed, false, `${l}: not reviewed by a native speaker yet`);
    assert.deepStrictEqual(Object.keys(g.words), base, `${l}: other keys`);
    for (const [en, list] of Object.entries(g.words)) {
      assert.ok(Array.isArray(list) && list.length >= 1, `${l}.${en}: empty`);
      assert.strictEqual(new Set(list).size, list.length, `${l}.${en}: duplicate`);
      for (const t of list) {
        assert.ok(SCRIPT[l].test(t), `${l}.${en}: "${t}" is not written in the language's script`);
        assert.ok(!/[א-ת]/.test(t), `${l}.${en}: Hebrew`);
      }
    }
  }
});

test('every English word of the glossary really occurs in catalog names (no dead words)', () => {
  const catalog = require('../data/foods/catalog');
  const names = catalog.records().map((r) => ` ${(r.en || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')}`);
  for (const w of Object.keys(read('es').words)) {
    const p = ` ${stem(w)}`;
    assert.ok(names.filter((n) => n.includes(p)).length >= 5, `"${w}" is in fewer than 5 catalog names`);
  }
});

test('stem: the words of the catalog names are cut so that roast/roasted/roasting all match', () => {
  assert.strictEqual(stem('roasted'), 'roast');
  assert.strictEqual(stem('boiled'), 'boil');
  assert.strictEqual(stem('vegetables'), 'vegetable');
  assert.strictEqual(stem('fried'), 'fried');
  assert.strictEqual(stem('canned'), 'canned');
  assert.strictEqual(stem('boneless'), 'boneless');
  assert.strictEqual(stem('peas'), 'peas');
});

test('a query is read word by word in each language: connectors dropped, gender, plural, article and case endings handled', () => {
  const has = (q, expected, lang) => assert.ok(englishQueries(q, lang).includes(expected), `${q}: ${JSON.stringify(englishQueries(q, lang))} lacks "${expected}"`);
  has('pechuga de pollo asada', 'breast chicken roast', 'es');
  has('carne de res molida', 'beef ground', 'es');
  has('frijoles negros', 'bean black', 'es');
  has('tomates', 'tomato');
  has('poitrine de poulet grillée', 'breast chicken gril', 'fr');
  has('pomme de terre bouillie', 'potato boil');
  has('frango grelhado', 'chicken gril');
  has('ikan goreng', 'fish fried');
  has('куриная грудка', 'chicken breast');
  has('говяжий фарш', 'beef mince');
  has('جبن قريش', 'cottage');
  has('اللحم البقري', 'beef');
  has('دجاج مشوية', 'chicken roast');
  has('鸡腿', 'chicken leg');
  has('鸡蛋', 'egg');
  has('牛油果', 'avocado');
  has('तली हुई मछली', 'fried fish');
  has('पनीर', 'cheese');
  has('ডিম', 'egg');
  has('গরুর মাংস', 'beef');
  has('ڈبل روٹی', 'bread');
  has('تلی ہوئی مچھلی', 'fried fish');
});

test('the language of the app is tried first for a word the languages share', () => {
  assert.strictEqual(englishQueries('sal', 'es')[0], 'salt');
  assert.strictEqual(englishQueries('sal', 'pt')[0], 'salt');
  // "bean": es "frijoles", id "kacang": the same query may mean different things per language; both are offered, app language first
  assert.ok(englishQueries('kacang', 'id').includes('bean'));
});

test('no half translations: a word the glossary does not know, "without", Hebrew, English, digits all give nothing', () => {
  assert.deepStrictEqual(englishQueries('pollo xyzzy'), []);
  assert.deepStrictEqual(englishQueries('pollo sin arroz'), []); // "without rice" must not become "chicken rice"
  assert.ok(englishQueries('sin azucar').includes('unsweeten')); // ...but a glossary phrase ("sin azúcar" = unsweetened) is read whole
  assert.deepStrictEqual(englishQueries('不加糖'), []);
  assert.deepStrictEqual(englishQueries('בלי סוכר'), []);
  assert.deepStrictEqual(englishQueries('chicken breast'), []);
  assert.deepStrictEqual(englishQueries('pollo 100'), []);
  assert.deepStrictEqual(englishQueries(''), []);
  assert.deepStrictEqual(englishQueries('   '), []);
  assert.deepStrictEqual(englishQueries('的'), []); // only a connector
});

test('at most six queries, no query equal to the typed one, a word with several meanings gives several queries', () => {
  for (const q of ['pechuga de pollo asada', 'poitrine de poulet grillée', '烤鸡胸肉', 'سمك مشوية']) {
    const r = englishQueries(q);
    assert.ok(r.length >= 1 && r.length <= 6, q);
    assert.ok(!r.includes(q));
    assert.strictEqual(new Set(r).size, r.length);
  }
  assert.ok(englishQueries('ayam panggang').length >= 2);
});

test('search: catalog records are found in other languages and still shown by their English name', () => {
  const r = search('pechuga de pollo asada', 'es');
  assert.ok(r.length >= 6);
  assert.ok(r.every((x) => x.name && !/[א-ת]/.test(x.name)));
  assert.ok(r.some((x) => /^Chicken, breast.*roast/i.test(x.name)), r.map((x) => x.name).join(' | '));
  assert.ok(r.some((x) => /chicken breast|chicken, breast/i.test(x.nameEn || '')));
  const ru = search('куриная грудка', 'ru');
  assert.ok(ru.some((x) => /^Chicken, breast/i.test(x.name)), ru.map((x) => x.name).join(' | '));
  const zh = search('烤鸡胸肉', 'zh');
  assert.ok(zh.length >= 6 && zh.every((x) => /chicken/i.test(x.nameEn || x.name)), zh.map((x) => x.name).join(' | '));
  const fr = search('saumon fumé', 'fr');
  assert.ok(fr.some((x) => /smoked/i.test(x.nameEn || '') && /salmon/i.test(x.nameEn || '')));
  const ar = search('جبن قريش', 'ar');
  assert.ok(ar.some((x) => /cottage cheese/i.test(x.nameEn || '')), ar.map((x) => x.name).join(' | '));
  const bn = search('ডিম সেদ্ধ', 'bn');
  assert.ok(bn.some((x) => /egg/i.test(x.nameEn || '') && /boil/i.test(x.nameEn || '')));
});

test('search: works without lang too (all languages are tried), and the curated foods come first when they match', () => {
  const r = search('jugo de naranja');
  assert.ok(r.length >= 4);
  assert.ok(r.some((x) => /orange/i.test(x.nameEn || '') && /juice/i.test(x.nameEn || '')));
  // the curated Chinese-named food stays on top of the glossary hits
  assert.strictEqual(search('鸡胸肉', 'zh', { strong: true })[0].id, 'areto:chicken-breast');
});

test('search: a full list or an English / Hebrew query is not changed by the glossary', () => {
  const en = search('chicken breast').map((x) => x.id);
  assert.strictEqual(en.length, 8);
  assert.deepStrictEqual(search('chicken breast', 'es').map((x) => x.id), en);
  assert.ok(search('חזה עוף').length > 0);
  assert.deepStrictEqual(search('qqqzzzxx'), []);
});

// ── stage 1: names of the 249 catalog records the coverage list resolves to (data/foods/catalogNames.js) ──
const catalogNames = require('../data/foods/catalogNames');
const { NAME_LANGS } = require('../data/foods/langs');

test('catalog names: 249 records, the same ids in all ten languages, every id is a catalog record the coverage list resolves to', () => {
  const catalog = require('../data/foods/catalog');
  const { resolveName } = require('../data/foods/resolve');
  const { read } = require('../scripts/food-import/coverage');
  const ids = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'foods', 'catalog-names', 'es.json'), 'utf8')).names);
  assert.strictEqual(ids.length, 249);
  const resolved = new Set();
  for (const n of read()) { const r = resolveName(n); if (r && r.kind !== 'curated') resolved.add(r.id); }
  for (const lang of NAME_LANGS) {
    const g = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'foods', 'catalog-names', `${lang}.json`), 'utf8'));
    assert.strictEqual(g.lang, lang);
    assert.strictEqual(g.translation.reviewed, false);
    assert.deepStrictEqual(Object.keys(g.names), ids, `${lang}: other ids`);
    for (const [id, name] of Object.entries(g.names)) {
      assert.ok(name && name.length >= 2 && name.length <= 120, `${lang}.${id}: length`);
      assert.ok(!/[א-ת]/.test(name), `${lang}.${id}: Hebrew`);
      assert.ok(!/\bNFS\b|FFQ/.test(name), `${lang}.${id}: source noise`);
      if (['es', 'fr', 'pt', 'id'].includes(lang)) assert.ok(/[A-Za-z]/.test(name), `${lang}.${id}: not Latin`);
      else assert.ok(!/[A-Za-z]/.test(name) && /\p{L}/u.test(name), `${lang}.${id}: Latin letters in a non-Latin language`);
    }
  }
  for (const id of ids) { assert.ok(catalog.byId(id), `${id}: not a catalog record`); assert.ok(resolved.has(id), `${id}: the coverage list does not resolve to it`); }
  assert.strictEqual(catalogNames.count(), 249);
  assert.deepStrictEqual(catalogNames.byId('fdc-sr:172177'), {
    zh: '布里奶酪', hi: 'ब्री पनीर', es: 'Queso brie', fr: 'Fromage brie', ar: 'جبنة بري', bn: 'ব্রি পনির', pt: 'Queijo brie', ru: 'Сыр бри', ur: 'بری پنیر', id: 'Keju brie',
  });
  assert.strictEqual(catalogNames.byId('moh:1'), null);
});

test('search: a catalog record of stage 1 is found by its name in any language and shown in the language of the app', () => {
  const brie = (q, lang) => search(q, lang).find((x) => x.id === 'fdc-sr:172177');
  assert.strictEqual(brie('Queso brie', 'es').name, 'Queso brie');
  assert.strictEqual(brie('Сыр бри', 'ru').name, 'Сыр бри');
  assert.strictEqual(brie('布里奶酪', 'zh').name, '布里奶酪');
  assert.strictEqual(brie('ব্রি পনির', 'bn').name, 'ব্রি পনির');
  // found in one language, shown in the language of the app
  assert.strictEqual(brie('fromage brie', 'es').name, 'Queso brie');
  assert.strictEqual(brie('fromage brie', 'he').name, brie('fromage brie', 'he').nameHe);
  assert.strictEqual(brie('Queso brie').name, 'Cheese, brie');
  assert.strictEqual(brie('Queso brie', 'en-GB').name, 'Cheese, brie');
  // a record without a stage-1 name keeps its English name in every language
  const plain = search('Wine vinegar', 'es').find((x) => x.id === 'bls:R121000');
  assert.ok(plain);
  const turkish = search('café turco', 'es').find((x) => x.id === 'fndds:2710377');
  assert.ok(turkish && turkish.name === 'Café turco', JSON.stringify(turkish && turkish.name));
});
