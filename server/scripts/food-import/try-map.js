// Tests mapping proposals against the real build rules BEFORE they are merged into curated.json.
//   node scripts/food-import/try-map.js <proposals.json> [--only id1,id2] [--quiet]
// Applies the proposals to a copy of data/foods/curated.json (nothing is written), builds that copy
// in memory with the source files, and prints, per proposed food:
//   old legacy values -> new values (kcal/protein/carbs/fat/fibre), the source record, confidence,
//   each check (pass / failing nutrients / independent), and every build problem for that food
//   (conflict without a decision, not independent, Atwater without a note, as-purchased record, ...).
// Exit code 0 = every proposed food builds cleanly; 1 = at least one problem.
const fs = require('fs');
const path = require('path');
const { applyProposals } = require('./proposals');
const { build, DB_LABEL } = require('./build');

const args = process.argv.slice(2);
const file = args[0];
if (!file) { console.error('usage: try-map.js <proposals.json> [--only id1,id2] [--quiet]'); process.exit(1); }
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const quiet = args.includes('--quiet');
let proposals = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
if (only) proposals = proposals.filter((p) => only.includes(p.id));
const curated = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'foods', 'curated.json'), 'utf8'));
const { curated: merged, problems } = applyProposals(curated, proposals);
const ids = new Set(proposals.map((p) => p.id));
// Build only the proposed foods (plus nothing else), so the run is fast and the output focused.
const subset = { ...merged, foods: merged.foods.filter((f) => ids.has(f.id)) };
let result;
try { result = build({ curated: subset }); } catch (e) { console.error(`BUILD ERROR: ${e.message}`); process.exit(1); }
const v5 = (o) => (o ? [o.kcal, o.protein, o.carbs, o.fat, o.fiber].map((x) => (x === null || x === undefined ? '—' : x)).join('/') : '—');
let bad = problems.length;
for (const p of problems) console.log(`✖ ${p.id}: proposal invalid: ${p.message}`);
for (const f of result.foods) {
  const errs = result.errors.filter((e) => e.id === f.id);
  bad += errs.length ? 1 : 0;
  if (quiet && !errs.length) continue;
  const before = curated.foods.find((x) => x.id === f.id);
  const prev = before && before.legacy;
  console.log(`${errs.length ? '✖' : '✔'} ${f.id} ${f.names.he[0] || ''} / ${f.names.en[0] || ''}  [${f.confidence}]`);
  console.log(`   ${v5(prev)}  ->  ${v5(f.per100g)}   ${f.source ? `${DB_LABEL[f.source.db] || f.source.db} ${f.source.recordId} "${f.source.name}"` : '(no source)'}`);
  for (const c of f.checks) console.log(`   check ${c.db}:${c.recordId} "${c.name}" ${v5(c)}  ${c.pass ? 'pass' : `FAIL`}${c.independent === false ? ' NOT-INDEPENDENT' : ''}${c.decision ? ` (decision: ${c.decision})` : ''}  diff% ${JSON.stringify(c.diffPct)}`);
  for (const e of errs) console.log(`   ! [${e.rule}] ${e.message}`);
}
const missing = [...ids].filter((id) => !result.foods.some((f) => f.id === id));
for (const id of missing) console.log(`✖ ${id}: not built (invalid proposal or unknown id)`);
console.log(`\n${result.foods.length} built, ${bad + missing.length} with problems; confidence: ${['cross-checked', 'single-source', 'derived', 'label', 'unverified'].map((c) => `${c} ${result.foods.filter((f) => f.confidence === c).length}`).join(', ')}`);
process.exit(bad + missing.length ? 1 : 0);
