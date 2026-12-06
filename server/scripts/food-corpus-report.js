// Prints how the engine reads the corpus (utils/foodText.corpus.json): passing count and every failing sentence.
//   cd server && node scripts/food-corpus-report.js            print
//   cd server && node scripts/food-corpus-report.js --md FILE  also write the list as markdown
const fs = require('fs');
const { estimator: foodEstimator } = require('../utils/calculations');
const { runCorpus, LANG_CORPORA } = require('../utils/foodTextCorpus');

const results = runCorpus(foodEstimator.parse);
const bad = results.filter((r) => r.problems.length);
console.log(`${results.length - bad.length} of ${results.length} pass; ${bad.length} fail (${bad.filter((r) => r.known).length} documented)`);
const byCat = {};
for (const r of results) { const b = byCat[r.c] || (byCat[r.c] = [0, 0]); b[0] += 1; if (!r.problems.length) b[1] += 1; }
console.log(Object.entries(byCat).map(([c, [n, ok]]) => `${c} ${ok}/${n}`).join(' · '));
for (const r of bad) console.log(`✗ [${r.c}] ${r.t.replace(/\n/g, ' / ')}  →  ${r.problems.join('; ')}${r.known ? `  (known: ${r.known})` : ''}`);
// the ten translated languages: one corpus each (utils/foodText.corpus.<lang>.json)
let langBad = 0;
for (const [lang, c] of Object.entries(LANG_CORPORA)) {
  const rs = runCorpus(foodEstimator.parse, c);
  const b = rs.filter((x) => x.problems.length);
  langBad += b.length;
  console.log(`${lang}: ${rs.length - b.length} of ${rs.length} pass`);
  for (const x of b) console.log(`  ✗ ${x.t}  →  ${x.problems.join('; ')}`);
}
if (langBad) process.exitCode = 1;
const i = process.argv.indexOf('--md');
if (i > 0) {
  const L = [`${results.length - bad.length} מתוך ${results.length} משפטים עוברים; ${bad.length} נכשלים.`, '', '| סוג | משפט | מה לא נכון |', '|---|---|---|'];
  for (const r of bad) L.push(`| ${r.c} | ${r.t.replace(/\n/g, ' / ').replace(/\|/g, '/')} | ${r.problems.join('; ').replace(/\|/g, '/')} |`);
  fs.writeFileSync(process.argv[i + 1], `${L.join('\n')}\n`);
}
