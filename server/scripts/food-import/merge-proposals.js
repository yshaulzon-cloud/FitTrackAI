// Merges mapping proposals (task 5; format in proposals.js) into server/data/foods/curated.json.
//   cd server && node scripts/food-import/merge-proposals.js <proposals1.json> [<proposals2.json> ...] [--dry]
// Refuses (writes nothing) when any proposal is invalid, names an unknown id, or two files propose the same id.
// After merging, run the build: node scripts/food-import/build.js
const fs = require('fs');
const path = require('path');
const { applyProposals } = require('./proposals');

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const files = args.filter((a) => !a.startsWith('--'));
if (!files.length) { console.error('usage: merge-proposals.js <proposals.json>... [--dry]'); process.exit(1); }
const CURATED = path.join(__dirname, '..', '..', 'data', 'foods', 'curated.json');
const curated = JSON.parse(fs.readFileSync(CURATED, 'utf8'));
const all = [];
for (const f of files) {
  const list = JSON.parse(fs.readFileSync(path.resolve(f), 'utf8'));
  if (!Array.isArray(list)) throw new Error(`${f}: not a JSON array`);
  all.push(...list);
  console.log(`${path.basename(f)}: ${list.length} proposals`);
}
const { curated: merged, problems } = applyProposals(curated, all);
if (problems.length) {
  console.error(`REFUSED: ${problems.length} invalid proposal(s)`);
  for (const p of problems) console.error(`  ${p.id}: ${p.message}`);
  process.exit(1);
}
const mapped = all.filter((p) => p.action === 'map').length;
console.log(`${all.length} proposals: ${mapped} map, ${all.length - mapped} unverified; foods still legacy: ${merged.foods.filter((f) => f.legacy).length}`);
if (!dry) { fs.writeFileSync(CURATED, `${JSON.stringify(merged, null, 1)}\n`); console.log(`wrote ${CURATED}`); }
