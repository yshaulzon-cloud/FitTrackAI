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
const { normalizeText } = require('./foodText');
const catalog = require('../data/foods/catalog');
const { FOODS } = require('../data/foods');

const SOURCE = { moh: 'moh', 'fdc-foundation': 'usda', 'fdc-sr': 'usda', fndds: 'usda', bls: 'bls', cofid: 'cofid', cnf: 'cnf', afcd: 'afcd', label: 'label' };
const PREFIXES = ['וה', 'וב', 'ול', 'ומ', 'וש', 'שה', 'שב', 'מה', 'לה', 'בה', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש'];
const norm = (s) => normalizeText(s).replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();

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
      names: e.keys.map(norm), group: 0, order: i,
      out: {
        name: null, nameHe: he, nameEn: en, cal: e.cal, p: e.p, c: e.c, f: e.f, fb: e.fb || 0, basis: 'per100g',
        serving: portion && portion.serving > 0 ? portion.serving : null,
        id: e.id, source: f && f.source ? SOURCE[f.source.db] || null : null, confidence: f ? f.confidence : null,
      },
    });
  });
  const recs = catalog.records();
  recs.forEach((r, i) => {
    const db = r.src[0];
    // a catalog row keeps only its record; the result object is built when it is shown (memory: 34k rows)
    rows.push({ names: [r.he, r.en].filter(Boolean).map(norm), group: db === 'moh' ? 1 : 2, order: i, rec: r });
  });
  return rows;
}

// tiers 2-4 need a word of the name that starts with the first word of the query, so only the rows indexed under
// its first two letters are scored; the whole list is scanned for "inside a word" (tier 1) only when fewer than
// `limit` better matches exist.
function prepare(rows) {
  const byPrefix = new Map();
  rows.forEach((row, ri) => {
    const keys = new Set();
    for (const n of row.names) for (const w of n.split(' ')) { if (w) { keys.add(w.slice(0, 1)); keys.add(w.slice(0, 2)); } }
    for (const k of keys) { if (!byPrefix.has(k)) byPrefix.set(k, []); byPrefix.get(k).push(ri); }
  });
  return { rows, byPrefix };
}

function outOf(r) {
  const db = r.src[0];
  const agrees = (r.also || []).some((a) => a[2] === 1 && a[3] === 1);
  return {
    name: null, nameHe: r.he || null, nameEn: r.en || null, cal: r.v[0], p: r.v[1], c: r.v[2], f: r.v[5], fb: r.v[3] || 0, basis: 'per100g',
    serving: null, id: r.id, source: SOURCE[db] || null,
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

function searchRows(index, q, limit) {
  const qWords = q.split(' ');
  const lead = qWords[0];
  const cand = index.byPrefix.get(lead.slice(0, Math.min(2, lead.length))) || [];
  const hits = [];
  const seen = new Set();
  for (const ri of cand) { const h = score(index.rows[ri], q, qWords, 2); if (h) { hits.push(h); seen.add(ri); } }
  if (hits.length < limit) {
    for (let ri = 0; ri < index.rows.length; ri++) {
      if (seen.has(ri)) continue;
      const row = index.rows[ri];
      if (row.names.some((n) => n.includes(q))) { const h = score(row, q, qWords, 1); if (h) hits.push(h); }
    }
  }
  hits.sort((a, b) => b.tier - a.tier || a.group - b.group || a.len - b.len || a.order - b.order);
  return hits.slice(0, limit);
}

// -> up to `limit` results, each { name, nameHe, nameEn, cal, p, c, f, fb, basis, serving, id, source, confidence }
function searchFoods(query, { foodDb, portionOf, limit = 8 } = {}) {
  const raw = String(query || '');
  let q = norm(raw);
  if (!q) return [];
  if (!INDEX) INDEX = prepare(build(foodDb, portionOf));
  let hits = searchRows(INDEX, q, limit);
  if (!hits.length && /[א-ת]/.test(q)) {
    for (const p of PREFIXES) {
      if (q.startsWith(p) && q.length - p.length >= 2) { const q2 = q.slice(p.length); hits = searchRows(INDEX, q2, limit); if (hits.length) { q = q2; break; } }
    }
  }
  const he = /[א-ת]/.test(raw);
  return hits.map(({ row }) => { const o = row.out || outOf(row.rec); return { ...o, name: (he ? o.nameHe : o.nameEn) || o.nameHe || o.nameEn }; });
}

module.exports = { searchFoods, _reset: () => { INDEX = null; } };
