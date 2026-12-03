// Search every downloaded source at once (needs _index/rows.json from index-sources.js).
//   node scripts/food-import/search-sources.js "<regex>" [--db moh,fdc-sr] [--limit 60] [--and "<regex2>"] [--not "<regex3>"] [--full]
// The regex is case-insensitive and matched against the record name and its Hebrew / English names.
// Output per row: db:id | kcal/protein/carbs(total)/fibre/fat | name | flags
//   flags: usda = values declared as taken from USDA (not independent of USDA); basis=available (converted);
//          edible=x (moh: values per 100 g AS PURCHASED); makor / foodCode / origin codes; portions count.
// --full prints the full record (all published nutrients, notes, portions) by re-loading that source.
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./lib/sources');

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const pattern = args[0];
if (!pattern) { console.error('usage: search-sources.js "<regex>" [--db a,b] [--limit n] [--and re] [--not re] [--full]'); process.exit(1); }
const re = new RegExp(pattern, 'i');
const and = opt('--and') ? new RegExp(opt('--and'), 'i') : null;
const not = opt('--not') ? new RegExp(opt('--not'), 'i') : null;
const dbs = opt('--db') ? opt('--db').split(',') : null;
const limit = Number(opt('--limit') || 60);
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, '_index', 'rows.json'), 'utf8'));
const text = (r) => [r.name, r.he, r.en].filter(Boolean).join(' | ');
const hits = rows.filter((r) => (!dbs || dbs.includes(r.db)) && re.test(text(r)) && (!and || and.test(text(r))) && (!not || !not.test(text(r))));
const f = (x) => (x === null || x === undefined ? '—' : Math.round(x * 100) / 100);
for (const r of hits.slice(0, limit)) {
  const flags = [r.usda ? 'usda' : null, r.basis === 'available' ? 'basis=available' : null, r.edible !== null && r.edible !== undefined && r.db === 'moh' ? `edible=${f(r.edible)} AS-PURCHASED` : null,
    r.derivedFrom ? String(r.derivedFrom).slice(0, 60) : null, r.portions ? `portions=${r.portions}` : null].filter(Boolean).join(' · ');
  console.log(`${r.db}:${r.id} | ${f(r.v[0])}/${f(r.v[1])}/${f(r.v[2])}/${f(r.v[3])}/${f(r.v[4])} | ${text(r)} | ${flags}`);
}
console.log(`(${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length > limit ? `, first ${limit} shown` : ''})`);
if (args.includes('--full') && hits.length) {
  const { LOADERS } = require('./build');
  const byDb = {};
  for (const h of hits.slice(0, Math.min(limit, 10))) (byDb[h.db] = byDb[h.db] || []).push(h.id);
  for (const [db, ids] of Object.entries(byDb)) {
    const all = LOADERS[db]();
    for (const id of ids) console.log(JSON.stringify(all.find((r) => r.recordId === id), null, 1));
  }
}
