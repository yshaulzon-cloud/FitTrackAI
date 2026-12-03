// Writes one compact searchable index of EVERY record of every downloaded source, for search-sources.js:
//   <FOOD_SOURCES_DIR>/_index/rows.json   (outside the repo; regenerate after a new download)
//   cd server && node scripts/food-import/index-sources.js
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./lib/sources');
const { LOADERS, usdaDerived } = require('./build');

const out = [];
for (const db of Object.keys(LOADERS)) {
  const t = Date.now();
  const rows = LOADERS[db]();
  for (const r of rows) {
    const v = r.per100g;
    out.push({
      db, id: r.recordId, name: r.name, he: r.nameHe, en: r.nameEn, group: r.group,
      v: [v.kcal, v.protein, v.carbs, v.fiber, v.fat, v.sugars, v.alcohol, v.water],
      basis: r.carbsBasis, kcalBasis: r.kcalBasis, derivedFrom: r.derivedFrom, edible: r.edible,
      usda: usdaDerived(r), portions: (r.portions || []).length, notes: (r.notes || []).length,
    });
  }
  console.log(`${db}: ${rows.length} rows (${Date.now() - t} ms)`);
}
const dir = path.join(ROOT, '_index');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'rows.json'), JSON.stringify(out));
console.log(`wrote ${out.length} rows to ${path.join(dir, 'rows.json')}`);
