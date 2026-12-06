'use strict';
// Cross-language search of the catalog (task 2h, docs/food-i18n.md §11).
//
// The 33.8k catalog records carry Hebrew and English names only; translating them is a separate step that was not
// approved. What IS done instead: a glossary of the 383 English words those names are made of ("chicken", "roasted",
// "breast", "skimmed" ...) in each of the ten languages (data/foods/catalog-words/<lang>.json, written at development
// time, `reviewed: false`, no translation service). A query typed in another language ("pechuga de pollo asado",
// "烤鸡胸肉", "جبن قريش") is read word by word against that glossary and turned into one or a few ENGLISH queries,
// which the search then runs over the catalog like any other query. The records are still shown by their English
// name; only finding them works in the user's language.
//
// Rules, kept simple so that a wrong word costs a missing suggestion and never a wrong number:
//   - every word of the query must be a glossary word (or a connector: "de", "con", "的", "и" ...), else nothing is
//     translated: half a translation would find the wrong food;
//   - the longest phrase wins ("pomme de terre", "جوز الهند", "牛油果"), then the single word, then its other forms
//     (article, plural, case ending: utils/textMorph.js);
//   - a word that means "without" ("sin", "sans", "без", "不加" ...) stops the translation: dropping it would turn
//     "sin azúcar" into "sugar";
//   - a word with several meanings gives several queries (at most `max`), the same word in two languages is
//     translated by the language of the app first.
const fs = require('fs');
const path = require('path');
const { normalizeText } = require('./foodText');
const { formsOf, scriptOf, russianStem, RE } = require('./textMorph');
const lexicon = require('../data/lexicon');

const DIR = path.join(__dirname, '..', 'data', 'foods', 'catalog-words');
const LANGS = ['es', 'fr', 'pt', 'id', 'ru', 'ar', 'zh', 'hi', 'ur', 'bn'];
const BY_SCRIPT = { latin: ['es', 'fr', 'pt', 'id'], cyrillic: ['ru'], arabic: ['ar', 'ur'], han: ['zh'], devanagari: ['hi'], bengali: ['bn'] };

const norm = (s) => normalizeText(s).replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
const listOf = (x) => (!x ? [] : Array.isArray(x) ? x : lexicon.words(x));

const cache = new Map();
// -> { han, map: Map<name, [english...]>, maxWords, maxChars, skip, neg, maxSkip } or null when the language has no file
function load(lang) {
  if (cache.has(lang)) return cache.get(lang);
  let g = null;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(DIR, `${lang}.json`), 'utf8'));
    const map = new Map();
    let maxWords = 1; let maxChars = 1;
    for (const [en, list] of Object.entries(raw.words)) {
      for (const t of list) {
        const k = norm(t);
        if (!k) continue;
        if (!map.has(k)) map.set(k, []);
        if (!map.get(k).includes(en)) map.get(k).push(en);
        maxWords = Math.max(maxWords, k.split(' ').length);
        maxChars = Math.max(maxChars, k.length);
      }
    }
    // Russian: "куриная", "куриное" and "куриный" are one word in the glossary ("куриный"): index the stem of single words too
    let stems = null;
    if (lang === 'ru') {
      stems = new Map();
      for (const [k, e] of map) { if (k.includes(' ') || k.length < 4) continue; const s = russianStem(k); if (s !== k && !map.has(s) && !stems.has(s)) stems.set(s, e); }
    }
    const pack = lexicon.packs[lang] || {};
    // connectors the query may contain ("with", "of", "and", "the") and negations that must stop the translation
    const skip = new Set([...listOf(pack.stopwords), ...listOf(pack.of), ...listOf(pack.with), ...listOf(pack.withPost)].map(norm).filter(Boolean));
    const neg = new Set([...listOf(pack.negators), ...listOf(pack.notWords), ...listOf(pack.negPost)].map(norm).filter(Boolean));
    // "sin", "sans" ... are stopwords of the free-text reader too, but here they mean "without": the translation stops
    for (const w of neg) skip.delete(w);
    const maxSkip = Math.max(1, ...[...skip, ...neg].map((w) => w.length));
    g = { lang, han: lang === 'zh', map, stems, maxWords, maxChars, skip, neg, maxSkip };
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  cache.set(lang, g);
  return g;
}

// the other written forms of a word (article, plural, gender, case ending), the typed form first
function variants(w) {
  const out = [w];
  const add = (x) => { if (x && !out.includes(x)) out.push(x); };
  for (const f of formsOf(w)) add(f);
  const script = scriptOf(w);
  if (script === 'latin') {
    if (w.length >= 4) { if (w.endsWith('es')) add(w.slice(0, -2)); if (w.endsWith('s')) add(w.slice(0, -1)); }
    // the adjective agrees with the food: es/pt "asada" -> "asado", fr "grillée"/"cuite" -> "grillé"/"cuit" (accents are folded away)
    for (const b of [...out]) {
      if (b.length < 5) continue;
      if (b.endsWith('a')) add(`${b.slice(0, -1)}o`);
      if (b.endsWith('ee')) add(b.slice(0, -1)); else if (b.endsWith('e')) add(b.slice(0, -1));
    }
  }
  // Arabic feminine ending (the text is folded: ة -> ه): "مشويه" -> "مشوي"
  if (script === 'arabic') for (const b of [...out]) if (b.endsWith('ه') && b.length >= 4) add(b.slice(0, -1));
  return out;
}

// the glossary entry of one written form: the exact word, then (Russian) a word with the same stem
const entryOf = (g, v) => g.map.get(v) || (g.stems && g.stems.get(v)) || null;

// a phrase of 1..n words -> the glossary entry (list of English words) or null
function lookup(tokens, g) {
  if (tokens.length === 1) {
    for (const v of variants(tokens[0])) { const e = entryOf(g, v); if (e) return e; }
    return null;
  }
  const exact = g.map.get(tokens.join(' '));
  if (exact) return exact;
  // each word may carry its own article or plural ("اللحم البقري"): try the combinations, a few at most
  let combos = [[]];
  for (const t of tokens) {
    const next = [];
    for (const c of combos) for (const v of variants(t).slice(0, 3)) next.push([...c, v]);
    combos = next.slice(0, 12);
  }
  for (const c of combos) { const e = g.map.get(c.join(' ')); if (e) return e; }
  return null;
}

// -> an array of groups (each a list of English words that the written word may mean), or null when some word is unknown
function segment(q, g) {
  const groups = [];
  if (g.han) {
    const s = q.replace(/ /g, '');
    let i = 0;
    while (i < s.length) {
      let hit = null;
      for (let n = Math.min(g.maxChars, s.length - i); n >= 1; n--) { const e = g.map.get(s.slice(i, i + n)); if (e) { hit = [e, n]; break; } }
      if (hit) { groups.push(hit[0]); i += hit[1]; continue; }
      let skipped = 0;
      for (let n = Math.min(g.maxSkip, s.length - i); n >= 1 && !skipped; n--) {
        const seg = s.slice(i, i + n);
        if (g.neg.has(seg)) return null;
        if (g.skip.has(seg)) skipped = n;
      }
      if (!skipped) return null;
      i += skipped;
    }
    return groups;
  }
  const tokens = q.split(' ');
  let i = 0;
  while (i < tokens.length) {
    let entry = null; let used = 0;
    for (let n = Math.min(g.maxWords, tokens.length - i); n >= 1 && !entry; n--) { entry = lookup(tokens.slice(i, i + n), g); used = n; }
    if (entry) { groups.push(entry); i += used; continue; }
    if (g.neg.has(tokens[i])) return null;
    if (g.skip.has(tokens[i])) { i += 1; continue; }
    return null;
  }
  return groups;
}

// the catalog names say "roasted", "roast", "roasting": a query word is cut to a stem that all of them start with
// ("roasted" -> "roast", "vegetables" -> "vegetable", "fried" stays: cutting it would match "fries" and "frittata")
function stem(w) {
  if (w.length < 5) return w;
  let s = w;
  if (/ied$/.test(s) || /ss$/.test(s)) return w;
  if (/ed$/.test(s)) { s = s.slice(0, -2); if (/(.)\1$/.test(s)) s = s.slice(0, -1); } else if (/s$/.test(s)) s = s.slice(0, -1);
  return s.length >= 4 ? s : w;
}

// the cartesian product of the groups, at most `max` combinations, the first meaning of every word first
function* product(groups, max) {
  let count = 0;
  const idx = groups.map(() => 0);
  while (count < max) {
    yield groups.map((g, k) => g[idx[k]]);
    count++;
    let k = groups.length - 1;
    while (k >= 0) { idx[k]++; if (idx[k] < groups[k].length) break; idx[k] = 0; k--; }
    if (k < 0) return;
  }
}

function scriptOfQuery(q) {
  if (RE.han.test(q)) return 'han';
  return scriptOf(q.split(' ')[0]);
}

// -> English queries (stemmed words joined by a space) for a query written in one of the ten languages, [] when it is
//    not one, has a word the glossary does not know, or says "without". `lang`: the language tag of the app, tried first.
function englishQueries(query, lang = null, max = 6) {
  const q = norm(query);
  if (!q || /[א-ת]/.test(q)) return [];
  const script = scriptOfQuery(q);
  const langs = BY_SCRIPT[script];
  if (!langs) return [];
  const first = lang ? String(lang).split('-')[0].toLowerCase() : null;
  const order = first && langs.includes(first) ? [first, ...langs.filter((l) => l !== first)] : langs;
  const out = [];
  for (const l of order) {
    const g = load(l);
    if (!g) continue;
    const groups = segment(q, g);
    if (!groups || !groups.length) continue;
    for (const combo of product(groups, max)) {
      const words = [...new Set(combo.map(stem))];
      const s = words.join(' ');
      if (s && s !== q && !out.includes(s)) out.push(s);
      if (out.length >= max) return out;
    }
  }
  return out;
}

module.exports = { englishQueries, stem, LANGS, load, _reset: () => cache.clear() };
