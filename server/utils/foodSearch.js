// Search-as-you-type over the whole food database (task 14): the curated foods (foods.json) and the catalog
// (catalog.json.gz, every other complete record of the approved sources).
//
// Ranking, best first:
//   tier   4  a name equals the query                        ("חזה עוף")
//          3  a name starts with the query                   ("חזה" → "חזה עוף")
//          2  a word of the name starts with the query, or every word of a multi-word query starts a word
//          1  the query appears inside a name                ("ניצל" → "שניצל")
//   then   curated foods (the common ones, named and checked by hand) before catalog records; in the catalog the
//          Israeli database (Ministry of Health) first; then the shorter name; then file order.
// Names are compared after foodText.normalizeText (case, quotes, niqqud, full/defective spelling: יי→י, וו→ו);
// a query with a Hebrew prefix that finds nothing is tried again without it ("והחומוס" → "חומוס").
// The catalog is loaded on the first search (about 1 s and 30 MB once), never at start-up.
//
// `strong: true` (the app's suggestion list while typing): only tiers 2-4 — never "inside another word" — and the
// curated foods first, then by tier. With nothing that matches well the list is empty, not padded with noise.
// Without it the behaviour is the older one above, which apps already installed still rely on.
//
// Languages (task 2h, docs/food-i18n.md): a curated food is searched by its names in ALL twelve languages (Hebrew,
// English and the ten translated ones), whatever the app language is: someone typing "arroz" in a Hebrew app still
// finds the rice. `lang` (the UI language tag, validated by the route, never stored) only chooses the NAME that comes
// back: the food's name in that language, English when it has none. Without `lang` the name follows the script of
// the query, as before. The catalog records carry Hebrew and English names only (translating them all is a separate,
// not yet approved step), so in another language they are found through a word glossary (below) and shown in English;
// the 249 records the coverage list resolves to (stage 1) also have a name in each language (data/foods/catalogNames.js).
// Chinese has no spaces, so a Han query is matched as a substring of a name ("胸肉" finds "鸡胸肉", tier 2); the
// other scripts are matched by word start. A query that finds nothing is tried again without the article or prefix
// of Arabic ("بالأرز"), the case ending of Russian, Hindi and Bengali, and the plural of the Latin-script languages
// (utils/textMorph.js, the same rules the free-text reader uses).
// Finding catalog records in the ten languages: when the list still has room, the query is read word by word against
// a glossary of the 383 English words the catalog names are made of (data/foods/catalog-words/<lang>.json, utils/
// catalogWords.js) and searched in English. "pechuga de pollo asada", "куриная грудка", "烤鸡胸肉" find the English
// "Chicken, breast ..." records; they are still shown by their English name (docs/food-i18n.md §11).
const { normalizeText } = require('./foodText');
const catalog = require('../data/foods/catalog');
const { FOODS } = require('../data/foods');
const { displayName } = require('../data/foods/displayName');
const { resolveLang } = require('../data/foods/langs');
const catalogNames = require('../data/foods/catalogNames');
const { formsOf, scriptOf, RE: SCRIPT_RE } = require('./textMorph');
const { englishQueries } = require('./catalogWords');

const SOURCE = { moh: 'moh', 'fdc-foundation': 'usda', 'fdc-sr': 'usda', fndds: 'usda', bls: 'bls', cofid: 'cofid', cnf: 'cnf', afcd: 'afcd', label: 'label' };
const PREFIXES = ['וה', 'וב', 'ול', 'ומ', 'וש', 'שה', 'שב', 'מה', 'לה', 'בה', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש'];
const norm = (s) => normalizeText(s).replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();

// The household measures the portions table knows for a food, in grams: { unit, slice, tbsp, tsp, cup } with only the
// ones that exist, or null. The app offers them as "1 unit / 1 tbsp / 1 cup" next to plain grams.
const UNIT_KEYS = ['unit', 'slice', 'tbsp', 'tsp', 'cup'];
function unitsOf(portion) {
  if (!portion) return null;
  const out = {};
  for (const k of UNIT_KEYS) if (portion[k] > 0) out[k] = portion[k];
  return Object.keys(out).length ? out : null;
}

let INDEX = null;
// One row per food: { names: [normalised], label: { he, en }, rank, food } where rank orders the groups.
function build(foodDb, portionOf) {
  const rows = [];
  const curatedById = new Map(FOODS.map((f) => [f.id, f]));
  foodDb.forEach((e, i) => {
    const f = curatedById.get(e.id);
    const he = e.keys.find((k) => /[א-ת]/.test(k)) || null;
    const en = e.keys.find((k) => !/[א-ת]/.test(k)) || null;
    const portion = portionOf ? portionOf(e) : null;
    rows.push({
      // every language's names are searched (e.more: the ten translated languages), `food` gives the name to show
      names: [...e.keys, ...(e.more || [])].map(norm), group: 0, order: i, food: f || null,
      out: {
        name: null, nameHe: he, nameEn: en, cal: e.cal, p: e.p, c: e.c, f: e.f, fb: e.fb || 0, basis: 'per100g',
        serving: portion && portion.serving > 0 ? portion.serving : null,
        units: unitsOf(portion),
        id: e.id, source: f && f.source ? SOURCE[f.source.db] || null : null, confidence: f ? f.confidence : null,
      },
    });
  });
  const recs = catalog.records();
  recs.forEach((r, i) => {
    const db = r.src[0];
    // the records the coverage list resolves to also carry a name in each of the ten languages (data/foods/catalogNames.js)
    const local = catalogNames.byId(r.id);
    // a catalog row keeps only its record; the result object is built when it is shown (memory: 34k rows)
    rows.push({ names: [r.he, r.en, ...(local ? Object.values(local) : [])].filter(Boolean).map(norm), group: db === 'moh' ? 1 : 2, order: i, rec: r, local });
  });
  return rows;
}

// tiers 2-4 need a word of the name that starts with the first word of the query, so only the rows indexed under
// its first two letters are scored; the whole list is scanned for "inside a word" (tier 1) only when fewer than
// `limit` better matches exist.
function prepare(rows) {
  const byPrefix = new Map();
  const hanRows = []; // rows with a Chinese name: a Chinese query is a substring of a name, not a word start
  rows.forEach((row, ri) => {
    const keys = new Set();
    for (const n of row.names) for (const w of n.split(' ')) { if (w) { keys.add(w.slice(0, 1)); keys.add(w.slice(0, 2)); } }
    for (const k of keys) { if (!byPrefix.has(k)) byPrefix.set(k, []); byPrefix.get(k).push(ri); }
    if (row.names.some((n) => SCRIPT_RE.han.test(n))) hanRows.push(ri);
  });
  return { rows, byPrefix, hanRows };
}

function outOf(r) {
  const db = r.src[0];
  const agrees = (r.also || []).some((a) => a[2] === 1 && a[3] === 1);
  return {
    name: null, nameHe: r.he || null, nameEn: r.en || null, cal: r.v[0], p: r.v[1], c: r.v[2], f: r.v[5], fb: r.v[3] || 0, basis: 'per100g',
    serving: null, units: null, id: r.id, source: SOURCE[db] || null,
    confidence: r.derived ? 'derived' : agrees ? 'cross-checked' : 'single-source',
    ...(r.nameSource === 'translated' ? { nameTranslated: true } : {}),
  };
}

// "a word of the name starts with w" without splitting the name: it starts with w, or w follows a space
const wordStart = (name, w) => name.startsWith(w) || name.includes(` ${w}`);
function tierOf(q, qWords, name) {
  if (name === q) return 4;
  if (name.startsWith(q)) return 3;
  if (wordStart(name, q)) return 2;
  if (qWords.length > 1 && qWords.every((qw) => wordStart(name, qw))) return 2;
  if (name.includes(q)) return 1;
  return 0;
}

function score(row, q, qWords, minTier) {
  let tier = 0; let len = Infinity;
  for (let k = 0; k < row.names.length; k++) {
    const n = row.names[k];
    const t = tierOf(q, qWords, n);
    if (t > tier || (t === tier && t > 0 && n.length < len)) { tier = t; len = n.length; }
  }
  return tier >= minTier ? { tier, group: row.group, len, order: row.order, row } : null;
}

// Chinese: no spaces between words, so "the query is inside the name" is a good match (tier 2), at the start 3, equal 4
function tierOfHan(q, name) {
  if (name === q) return 4;
  if (name.startsWith(q)) return 3;
  return name.includes(q) ? 2 : 0;
}

function searchRows(index, q, limit, strong) {
  const qWords = q.split(' ');
  const lead = qWords[0];
  const hits = [];
  const seen = new Set();
  if (SCRIPT_RE.han.test(q)) {
    for (const ri of index.hanRows) {
      const row = index.rows[ri];
      let tier = 0; let len = Infinity;
      for (const n of row.names) { const t = tierOfHan(q, n); if (t > tier || (t === tier && t > 0 && n.length < len)) { tier = t; len = n.length; } }
      if (tier >= 2) { hits.push({ tier, group: row.group, len, order: row.order, row }); seen.add(ri); }
    }
  }
  const cand = index.byPrefix.get(lead.slice(0, Math.min(2, lead.length))) || [];
  for (const ri of cand) { if (seen.has(ri)) continue; const h = score(index.rows[ri], q, qWords, 2); if (h) { hits.push(h); seen.add(ri); } }
  if (!strong && hits.length < limit) {
    for (let ri = 0; ri < index.rows.length; ri++) {
      if (seen.has(ri)) continue;
      const row = index.rows[ri];
      if (row.names.some((n) => n.includes(q))) { const h = score(row, q, qWords, 1); if (h) hits.push(h); }
    }
  }
  return sortHits(hits, strong).slice(0, limit);
}

function sortHits(hits, strong) {
  if (strong) {
    // curated first (named and checked by hand), whatever the tier; then the usual order
    const curated = (h) => (h.group === 0 ? 0 : 1);
    return hits.sort((a, b) => curated(a) - curated(b) || b.tier - a.tier || a.group - b.group || a.len - b.len || a.order - b.order);
  }
  return hits.sort((a, b) => b.tier - a.tier || a.group - b.group || a.len - b.len || a.order - b.order);
}

// the same food found by two spellings of the query keeps its better tier
function mergeHits(a, b, strong) {
  const best = new Map();
  for (const h of [...a, ...b]) { const old = best.get(h.row); if (!old || h.tier > old.tier) best.set(h.row, h); }
  return sortHits([...best.values()], strong);
}

// scripts whose words carry an article, a prefix, a case ending or a plural: a typed "الأرز", "केले" or "tomates" also
// finds the food named "أرز" / "केला" / "tomate", even when other names contain the typed form ("خل الأرز")
const INFLECTED = new Set(['arabic', 'cyrillic', 'devanagari', 'bengali', 'latin']);

// The query written another way, for a query that found nothing: the word without its article, prefix, case ending
// or plural, in the languages that have them (utils/textMorph.js). The first word is tried alone, then every word.
function otherSpellings(q) {
  const words = q.split(' ');
  const out = [];
  // forms of a word: the rules of the free-text reader, and for the Latin script the plain plural ("tomates" -> "tomate")
  const forms = (w) => {
    const f = formsOf(w);
    if (scriptOf(w) === 'latin' && w.length >= 4) { if (w.endsWith('es')) f.push(w.slice(0, -2)); if (w.endsWith('s')) f.push(w.slice(0, -1)); }
    return f;
  };
  for (const f of forms(words[0])) out.push([f, ...words.slice(1)].join(' '));
  if (words.length > 1) out.push(words.map((w) => forms(w)[0] || w).join(' '));
  return out.filter((x) => x && x !== q);
}

// -> up to `limit` results, each { name, nameHe, nameEn, cal, p, c, f, fb, basis, serving, units, id, source, confidence }
//    `lang`: the UI language tag (see data/foods/langs.js resolveLang); the result's `name` is in that language
function searchFoods(query, { foodDb, portionOf, limit = 8, strong = false, lang = null } = {}) {
  const raw = String(query || '');
  let q = norm(raw);
  if (!q) return [];
  if (!INDEX) INDEX = prepare(build(foodDb, portionOf));
  let hits = searchRows(INDEX, q, limit, strong);
  if (!hits.length && /[א-ת]/.test(q)) {
    for (const p of PREFIXES) {
      if (q.startsWith(p) && q.length - p.length >= 2) { const q2 = q.slice(p.length); hits = searchRows(INDEX, q2, limit, strong); if (hits.length) { q = q2; break; } }
    }
  }
  if (!/[א-ת]/.test(q) && (!hits.length || INFLECTED.has(scriptOf(q.split(' ')[0])))) {
    for (const q2 of otherSpellings(q)) hits = mergeHits(hits, searchRows(INDEX, q2, limit, strong), strong);
    hits = hits.slice(0, limit);
  }
  // the catalog is named in Hebrew and English only: a query in one of the ten other languages that still has room in
  // the list is also read word by word against the glossary (utils/catalogWords.js) and searched in English
  if (hits.length < limit && !/[א-ת]/.test(q)) {
    for (const q2 of englishQueries(q, lang)) hits = mergeHits(hits, searchRows(INDEX, q2, limit, strong), strong);
    hits = hits.slice(0, limit);
  }
  const he = /[א-ת]/.test(raw);
  return hits.map(({ row }) => {
    const o = row.out || outOf(row.rec);
    let name;
    if (lang) {
      // the name in the language of the app: a curated food has one in each language (English when it has none yet),
      // a catalog record Hebrew and English, and in the ten languages only the 249 records of stage 1 (catalogNames.js)
      const base = resolveLang(lang).base;
      name = row.food ? displayName(row.food, lang)
        : (row.local && row.local[base]) || (base === 'he' ? o.nameHe || o.nameEn : o.nameEn || o.nameHe);
    } else name = he ? o.nameHe : o.nameEn;
    return { ...o, name: name || o.nameHe || o.nameEn };
  });
}

module.exports = { searchFoods, _reset: () => { INDEX = null; } };
