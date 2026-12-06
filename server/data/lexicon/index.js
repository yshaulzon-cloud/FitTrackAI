'use strict';
// The words of the free-text reader (utils/foodText.js) for the ten translated languages, merged.
// One pack per language (data/lexicon/<lang>.js); Hebrew and English stay in data/foodLexicon.js and in the
// tables of utils/foodText.js. The reader is a UNION engine: a sentence may be in any language (or mix them),
// there is no language switch on /nutrition/log, so every pack is always on. The price is that no word of a
// pack may also be a food name in ANY language (utils/foodLexicon.test.js enforces it), and that two packs
// must not give the same word two meanings (`conflicts()`).
//
// A pack is written by hand (translated at development time by Claude, no translation service in the app,
// `reviewed: false` until a native speaker has read it, docs/food-i18n.md). Fields, all optional:
//   lists    verbs time places connectors fillers commonWords states   non-food words the reader must not take
//                                                                     for foods, nor report as "not understood"
//            stopwords   words that never start a food ("with", "and", "the")
//            of          words between a measure and its food ("una taza DE leche")
//            with        "with" (milk in a coffee, "café CON leche")
//            negators    "without" before the food (sin azúcar)         notWords   "not" before a verb (no comí)
//            negVerbs    the verbs that follow "not"                     negEnds    words that end a negation (pero, solo)
//            negPost     negation AFTER the food (Hindi नहीं, Bengali ছাড়া)
//            withPost    "with" AFTER the food (Bengali "দুধ দিয়ে চা" = tea with milk)
//            alt         "or"/"nor": keeps a negation going              negConnectors  "and"/"or"/"nor"
//            descriptors fried heaped sandwich andHalf (glued "and a half") andHalfPairs ("y medio") weak ("a", "un")
//            idioms      sayings that name a food without being about eating it
//   maps     sizes {word: small|medium|large|huge|double}   amounts {word: little|lot|few}
//            numbers {word: value}   numberPairs {"two words": value}
//   units    {g, kg, ml, l, tbsp, tsp, cup, slice, cube, handful, scoop, plate, bowl, serving, can, bottle, bag,
//             pack, bite, sip, piece: [words]}; a unit of several words ("cuillère à soupe") is read as one
const { NAME_LANGS } = require('../foods/langs');

const LISTS = ['verbs', 'time', 'places', 'connectors', 'fillers', 'commonWords', 'states', 'stopwords', 'of', 'with', 'negators',
  'notWords', 'negVerbs', 'negEnds', 'negPost', 'withPost', 'alt', 'negConnectors', 'descriptors', 'fried', 'heaped', 'sandwich', 'andHalf',
  'andHalfPairs', 'weak', 'idioms'];
const MAPS = ['sizes', 'amounts', 'numbers', 'numberPairs'];
const UNIT_KINDS = ['g', 'kg', 'ml', 'l', 'tbsp', 'tsp', 'cup', 'slice', 'cube', 'handful', 'scoop', 'plate', 'bowl', 'serving', 'can',
  'bottle', 'bag', 'pack', 'bite', 'sip', 'piece'];

// "a b  c" -> ['a', 'b', 'c']; a phrase of several words is kept together with "_" in the source: "sendok_makan"
const words = (s) => String(s).split(/\s+/).filter(Boolean).map((w) => w.replace(/_/g, ' '));

// a map is an object, or a string "word:value word:value" ("1/3" is a fraction; "_" inside a word is a space)
function mapEntries(m, kind) {
  if (!m) return [];
  if (typeof m !== 'string') return Object.entries(m);
  const numeric = kind === 'numbers' || kind === 'numberPairs';
  return m.split(/\s+/).filter(Boolean).map((s) => {
    const i = s.lastIndexOf(':');
    let v = s.slice(i + 1);
    if (numeric) { const [a, b] = v.split('/').map(Number); v = b ? a / b : a; }
    return [s.slice(0, i).replace(/_/g, ' '), v];
  });
}

const packs = {};
for (const lang of NAME_LANGS) {
  try { packs[lang] = require(`./${lang}`); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}

const merged = { langs: Object.keys(packs), packs, lists: {}, maps: {}, units: {} };
for (const k of LISTS) merged.lists[k] = [];
for (const k of MAPS) merged.maps[k] = {};
for (const k of UNIT_KINDS) merged.units[k] = [];
const seen = { maps: {}, conflicts: [] };
for (const [lang, p] of Object.entries(packs)) {
  for (const k of LISTS) if (p[k]) merged.lists[k].push(...(Array.isArray(p[k]) ? p[k] : words(p[k])));
  for (const k of MAPS) {
    for (const [w, v] of mapEntries(p[k], k)) {
      const id = `${k}:${w}`;
      if (seen.maps[id] !== undefined && seen.maps[id].v !== v) seen.conflicts.push({ key: id, a: seen.maps[id], b: { lang, v } });
      seen.maps[id] = { lang, v };
      merged.maps[k][w] = v;
    }
  }
  for (const k of UNIT_KINDS) if (p.units && p.units[k]) merged.units[k].push(...(Array.isArray(p.units[k]) ? p.units[k] : words(p.units[k])));
}

// two packs giving one word two values (a size, an amount or a number); the engine takes the last one, a test refuses it
const conflicts = () => seen.conflicts;

module.exports = { ...merged, conflicts, LISTS, MAPS, UNIT_KINDS, words };
