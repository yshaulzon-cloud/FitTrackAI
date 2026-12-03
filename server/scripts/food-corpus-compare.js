// Before / after for the free-text corpus (task 17): the calories each corpus sentence gets from the engine before
// the rebuild (commit fce0525: the old utils/foodText.js, data/portions.js and the inline FOOD_DB) and now.
//   cd server && node scripts/food-corpus-compare.js <folder with the old files> [--md FILE]
// The folder holds foodText.js, portions.js and fooddb.js (module.exports = the old FOOD_DB array), taken from git:
//   git show fce0525:server/utils/foodText.js, ...:server/data/portions.js, and the FOOD_DB array of calculations.js.
const fs = require('fs');
const path = require('path');
const { estimator } = require('../utils/calculations');
const { corpus } = require('../utils/foodTextCorpus');

const dir = path.resolve(process.argv[2]);
const old = require(path.join(dir, 'foodText.js')).createEstimator(require(path.join(dir, 'fooddb.js')), require(path.join(dir, 'portions.js')));
const kcal = (est) => (est ? est.calories : null);
const rows = corpus.sentences.map((s) => ({ t: s.t.replace(/\n/g, ' / '), c: s.c, before: kcal(old.estimate(s.t)), after: kcal(estimator.estimate(s.t)) }));
const changed = rows.filter((r) => r.before !== r.after);
console.log(`${rows.length} sentences; calories changed in ${changed.length}; found nothing before ${rows.filter((r) => r.before === null).length}, now ${rows.filter((r) => r.after === null).length}`);
const i = process.argv.indexOf('--md');
if (i > 0) {
  const L = ['# קורפוס הטקסט החופשי: קלוריות לפני ואחרי (משימה 17)', '',
    'נוצר ב-`node scripts/food-corpus-compare.js`. "לפני" = המנוע והמאגר של commit fce0525 (לפני הבנייה מחדש); "אחרי" = המצב הנוכחי. ריק = לא נמצא מאכל.', '',
    `${rows.length} משפטים; הקלוריות השתנו ב-${changed.length}. לא נמצא מאכל: לפני ${rows.filter((r) => r.before === null).length}, אחרי ${rows.filter((r) => r.after === null).length}.`, '',
    '| סוג | משפט | לפני | אחרי |', '|---|---|---|---|'];
  for (const r of rows) L.push(`| ${r.c} | ${r.t.replace(/\|/g, '/')} | ${r.before ?? ''} | ${r.after ?? ''} |`);
  fs.writeFileSync(process.argv[i + 1], `${L.join('\n')}\n`);
}
