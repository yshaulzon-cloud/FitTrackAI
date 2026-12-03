// Name -> food, by exact name (task 6). The one place that says which food a written name means.
//
// Order (the fixed rule that picks among foods that share a name, docs/food-sources.md §12):
//   1. curated foods (foods.json): the first food in file order that carries the name. The file order puts the
//      specific food before the generic one, and the curated version is the common Israeli one (a curated food
//      "גבינה לבנה" is the Israeli 5% white cheese, not a USDA "cheese, white").
//   2. aliases.json: a name we mapped by hand to one catalog record.
//   3. the catalog (catalog.json.gz): a record whose Hebrew or English name equals the name. When several records
//      carry it, the Israeli one wins (Ministry of Health), then the record that is not "as purchased", then the
//      source order moh > Foundation > SR Legacy > FNDDS > CNF > AFCD > CoFID > BLS, then the smaller record id.
// Names are compared after catalog.norm (case, punctuation, quotes, niqqud ignored). No fuzzy matching here:
// partial or composite phrases belong to the free-text engine (utils/foodText.js) and to search.
const path = require('path');
const fs = require('fs');
const { FOODS } = require('./index');
const catalog = require('./catalog');

const ALIASES = JSON.parse(fs.readFileSync(path.join(__dirname, 'aliases.json'), 'utf8')).aliases;
const ORDER = ['moh', 'fdc-foundation', 'fdc-sr', 'fndds', 'cnf', 'afcd', 'cofid', 'bls'];

let curatedIndex = null;
const curated = () => {
  if (!curatedIndex) {
    curatedIndex = new Map();
    for (const f of FOODS) for (const n of [...f.names.he, ...f.names.en]) { const k = catalog.norm(n); if (k && !curatedIndex.has(k)) curatedIndex.set(k, f); }
  }
  return curatedIndex;
};
let aliasIndex = null;
const aliases = () => {
  if (!aliasIndex) aliasIndex = new Map(Object.entries(ALIASES).map(([k, v]) => [catalog.norm(k), v]));
  return aliasIndex;
};

// The record the rule prefers among records that share a name.
const pick = (records) => [...records].sort((a, b) => (a.src[0] === 'moh' ? 0 : 1) - (b.src[0] === 'moh' ? 0 : 1)
  || (a.purchased ? 1 : 0) - (b.purchased ? 1 : 0)
  || ORDER.indexOf(a.src[0]) - ORDER.indexOf(b.src[0])
  || (a.src[1] < b.src[1] ? -1 : a.src[1] > b.src[1] ? 1 : 0))[0];

// -> { kind: 'curated' | 'alias' | 'catalog', id, food? , record? } or null
function resolveName(name) {
  const k = catalog.norm(name);
  if (!k) return null;
  const f = curated().get(k);
  if (f) return { kind: 'curated', id: f.id, food: f };
  const a = aliases().get(k);
  if (a) { const record = catalog.byId(a); return record ? { kind: 'alias', id: a, record } : null; }
  const hits = catalog.findByName(name);
  if (hits.length) { const record = pick(hits); return { kind: 'catalog', id: record.id, record }; }
  return null;
}

module.exports = { resolveName, pick, ALIASES, ORDER };
