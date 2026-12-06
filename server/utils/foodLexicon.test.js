// The word packs of the ten translated languages (data/lexicon/<lang>.js, task 2h) and what the free-text reader
// does with them. The reader is a union engine: every pack is always on (there is no language switch on
// /nutrition/log), so a pack word must never be a food name in ANY language, two packs must never give a word two
// meanings, and every pack must be complete. See docs/food-i18n.md.
const test = require('node:test');
const assert = require('node:assert');
const PACK = require('../data/lexicon');
const { NAME_LANGS } = require('../data/foods/langs');
const { FOOD_DB } = require('../data/foods');
const { normalizeText } = require('./foodText');
const { estimator } = require('./calculations');

const nz = (w) => normalizeText(w);
const LIST_FIELDS = ['verbs', 'time', 'places', 'connectors', 'fillers', 'commonWords', 'states', 'stopwords', 'of', 'with', 'negators',
  'notWords', 'negVerbs', 'negEnds', 'negPost', 'withPost', 'alt', 'negConnectors', 'descriptors', 'fried', 'heaped', 'sandwich', 'andHalf', 'weak'];

test('there is one pack for each of the ten languages, each marked as not yet reviewed by a native speaker', () => {
  assert.deepStrictEqual([...PACK.langs].sort(), [...NAME_LANGS].sort());
  for (const lang of NAME_LANGS) {
    assert.strictEqual(PACK.packs[lang].lang, lang);
    assert.strictEqual(PACK.packs[lang].reviewed, false, `${lang}: set reviewed to true only after a native speaker has read it`);
  }
});

test('every pack has a gram, a spoon, a cup and a piece word, sizes, amounts, numbers and eating verbs', () => {
  for (const lang of NAME_LANGS) {
    const p = PACK.packs[lang];
    for (const unit of ['g', 'tbsp', 'tsp', 'cup', 'slice', 'piece']) {
      assert.ok(p.units && p.units[unit] && String(p.units[unit]).trim(), `${lang}: no "${unit}" unit`);
    }
    assert.ok(String(p.verbs).trim().split(/\s+/).length >= 8, `${lang}: too few verbs`);
    for (const m of ['sizes', 'amounts']) assert.ok(p[m] && String(p[m]).trim(), `${lang}: no ${m}`);
    assert.ok(p.numbers && String(p.numbers).trim(), `${lang}: no number words`);
    // a language written with negation before the verb or the food has a way to say "without"/"not"
    assert.ok(['negators', 'notWords', 'negPost'].some((k) => p[k] && String(p[k]).trim()), `${lang}: no negation words`);
  }
});

test('no two packs give a word two different sizes, amounts or numbers', () => {
  assert.deepStrictEqual(PACK.conflicts(), []);
});

test('no word of a pack is also a food name in any language (the reader would take it for the food)', () => {
  const packWords = new Map();
  const add = (w, where) => {
    for (const x of nz(w).split(' ')) { if (!x || x === '|') continue; if (!packWords.has(x)) packWords.set(x, new Set()); packWords.get(x).add(where); }
  };
  for (const k of LIST_FIELDS) for (const w of PACK.lists[k] || []) add(w, k);
  for (const k of ['sizes', 'amounts', 'numbers']) for (const w of Object.keys(PACK.maps[k])) add(w, k);
  for (const [u, ws] of Object.entries(PACK.units)) for (const w of ws) if (!nz(w).includes(' ')) add(w, `unit:${u}`);
  for (const w of PACK.lists.andHalfPairs || []) add(w, 'andHalfPairs');

  const single = new Map(); // a name of one word -> the foods it names
  const firstOf = new Map(); // the first word of a longer name
  for (const e of FOOD_DB) {
    for (const key of [...e.keys, ...(e.more || [])]) {
      const t = nz(key).split(' ').filter((x) => x && x !== '|');
      if (t.length === 1) { if (!single.has(t[0])) single.set(t[0], []); single.get(t[0]).push(`${e.id}: ${key}`); }
      else if (t.length > 1) { if (!firstOf.has(t[0])) firstOf.set(t[0], []); firstOf.get(t[0]).push(`${e.id}: ${key}`); }
    }
  }
  const STARTS_NOTHING = new Set(['stopwords', 'with', 'of', 'alt', 'negConnectors', 'negators', 'notWords']);
  const found = [];
  for (const [w, where] of packWords) {
    if (single.has(w)) found.push(`"${w}" [${[...where].join(', ')}] is the name ${single.get(w).slice(0, 2).join(' | ')}`);
    if (firstOf.has(w) && [...where].some((x) => STARTS_NOTHING.has(x))) found.push(`"${w}" [${[...where].join(', ')}] starts the name ${firstOf.get(w)[0]}`);
  }
  assert.deepStrictEqual(found, []);
});

test('every idiom of a pack is a saying that is removed before the foods are looked up', () => {
  for (const lang of NAME_LANGS) {
    for (const idiom of PACK.packs[lang].idioms || []) {
      assert.strictEqual(estimator.parse(`${idiom}`).foods.length, 0, `${lang}: "${idiom}" is read as a food`);
    }
  }
});

// What the packs let the reader do, one case per script rule (the corpora cover the whole sentence range).
const ids = (text) => estimator.parse(text).foods.map((f) => f.entry.id.replace('areto:', ''));
const gramsOf = (text, id) => (estimator.parse(text).foods.find((f) => f.entry.id === `areto:${id}`) || {}).grams;

test('Arabic: the article and the one-letter prefixes are cut ("and the rice", "with the milk")', () => {
  assert.deepStrictEqual(ids('والأرز'), ['rice']);
  assert.deepStrictEqual(ids('بالأرز'), ['rice']);
  assert.ok(gramsOf('شاي بالحليب', 'milk') < 60, 'milk glued to "with" in a tea is a dash');
  // the plural ending of an Urdu word is not cut from an Arabic word: "ليمون" is a lemon, not a lime
  assert.deepStrictEqual(ids('بالليمون'), ['lemon']);
});

test('Chinese: no spaces, the text is cut with the food names and the measure words, numerals become digits', () => {
  assert.strictEqual(gramsOf('鸡胸肉200克', 'chicken-breast'), 200);
  assert.strictEqual(gramsOf('两个鸡蛋', 'eggs'), 100);
  assert.deepStrictEqual(ids('我今天吃了米饭和鸡肉').sort(), ['chicken', 'rice']);
  assert.strictEqual(gramsOf('一杯半牛奶', 'milk'), 366);
});

test('Russian: the case endings are cut ("с курицей и рисом")', () => {
  assert.deepStrictEqual(ids('с курицей и рисом').sort(), ['chicken', 'rice']);
});

test('Hindi, Urdu and Bengali: the negation stands after the food, and "not much" is a small amount', () => {
  assert.deepStrictEqual(ids('मैंने ब्रेड नहीं खाई'), []);
  assert.deepStrictEqual(ids('চিনি ছাড়া কফি'), ['black-coffee']);
  assert.deepStrictEqual(ids('بغیر چینی کی کافی'), ['black-coffee']);
  assert.ok(gramsOf('ज़्यादा चावल नहीं', 'rice') < 120, 'not much rice is a small amount');
});

test('Spanish, French, Portuguese and Indonesian: "and a half" and the negation words', () => {
  assert.strictEqual(gramsOf('un vaso y medio de leche', 'milk'), 366);
  assert.strictEqual(gramsOf('une tasse et demie de lait', 'milk'), 366);
  assert.deepStrictEqual(ids('café sin azúcar'), ['black-coffee']);
  assert.deepStrictEqual(ids('café sans sucre'), ['black-coffee']);
  assert.deepStrictEqual(ids('kopi tanpa gula'), ['black-coffee']);
});

test('a number word of one language is never the start of a food (Urdu "تین" is three, not a fig)', () => {
  assert.deepStrictEqual(ids('تین سلائس ڈبل روٹی'), ['bread']);
  assert.strictEqual(gramsOf('تین سلائس ڈبل روٹی', 'bread'), 90);
});
