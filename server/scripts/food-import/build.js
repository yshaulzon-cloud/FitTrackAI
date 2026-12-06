// Builds server/data/foods/foods.json and docs/food-db-report.md from
//   server/data/foods/curated.json   (hand-maintained: our names, which official record each food is
//                                     copied from, which independent records it is checked against)
//   the official source files         (C:/areto-tools/food-sources, see docs/food-sources.md; read through
//                                     the loaders in this folder; override the root with FOOD_SOURCES_DIR)
//
//   cd server && node scripts/food-import/build.js          write both files
//   cd server && node scripts/food-import/build.js --check  exit 1 if they are not what the build produces
//
// Rules ("no value without a source", docs/food-sources.md §10):
// - A food with a `primary` record gets its per-100 g values COPIED from that record, rounded to one decimal.
//   Never an average, never a guess. Carbohydrate is total incl. fibre (the loaders apply the conversion).
// - `checks` are independent records (mapped by hand, never matched automatically). Pass = kcal within 10%
//   and each macro within max(2 g, 20%). A failing check is a conflict and stops the build until the food
//   carries a written `decisions` entry for that record.
// - A food without a primary is allowed only as a LEGACY entry (values from before the rebuild), marked
//   unverified, with a reason; it is listed in the report.
// - Integrity rules: data/foods/integrity.js. Any unwaived failure stops the build; nothing is written.
// - Same input -> same bytes: no timestamps, fixed key order, foods in curated order, one food per line.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { evaluate, compare, CHECK, LIMITS } = require('../../data/foods/integrity');
const { NAME_LANGS } = require('../../data/foods/langs');
const { nameKey } = require('../../utils/textFold');
const { excerpt } = require('./source-excerpt');

const SERVER = path.join(__dirname, '..', '..');
const CURATED = path.join(SERVER, 'data', 'foods', 'curated.json');
const NAMES_DIR = path.join(SERVER, 'data', 'foods', 'names');
const OUT_FOODS = path.join(SERVER, 'data', 'foods', 'foods.json');
const OUT_REPORT = path.join(SERVER, '..', 'docs', 'food-db-report.md');
const OUT_RECORDS = path.join(SERVER, 'data', 'foods', 'source-records.json');
const OUT_CATALOG = path.join(SERVER, 'data', 'foods', 'catalog.json.gz');

const LOADERS = {
  moh: () => require('./load-moh').load(),
  'fdc-foundation': () => require('./load-usda').loadFoundation(),
  'fdc-sr': () => require('./load-usda').loadSrLegacy(),
  fndds: () => require('./load-usda').loadFndds(),
  bls: () => require('./load-bls').load(),
  cofid: () => require('./load-cofid').load(),
  cnf: () => require('./load-cnf').load(),
  afcd: () => require('./load-afcd').load(),
};
const DB_LABEL = {
  moh: 'משרד הבריאות', 'fdc-foundation': 'USDA Foundation', 'fdc-sr': 'USDA SR Legacy', fndds: 'USDA FNDDS',
  bls: 'BLS 4.0', cofid: 'CoFID 2021', cnf: 'CNF 2026', afcd: 'AFCD R3', label: 'תווית יצרן',
};
const FAMILY = { moh: 'moh', 'fdc-foundation': 'usda', 'fdc-sr': 'usda', fndds: 'usda', bls: 'bls', cofid: 'cofid', cnf: 'cnf', afcd: 'afcd', label: 'label' };

// Is this record's energy/macro data declared as taken from USDA? (Such a record is not an independent check of USDA.)
function usdaDerived(row) {
  switch (row.db) {
    case 'moh': return /^makor:(1|6)\b/.test(row.derivedFrom || '');
    case 'cnf': return require('./load-cnf').isUsdaDerived(row);
    case 'afcd': return require('./load-afcd').isUsdaDerived(row);
    case 'bls': case 'cofid': return /USDA|FoodData Central|Agriculture Handbook/i.test(row.derivedFrom || '');
    default: return false;
  }
}
const families = (row) => new Set([FAMILY[row.db], ...(usdaDerived(row) ? ['usda'] : [])]);

const round1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
// FNDDS publishes the weight of "one serving when the text names no amount" under this unit name.
const DEFAULT_UNIT = 'Quantity not specified';
const PER100 = ['kcal', 'protein', 'carbs', 'fiber', 'sugars', 'fat', 'satFat', 'sodium', 'alcohol'];

// Names in the ten translated languages and the English variants (docs/food-i18n.md): one file per
// language in data/foods/names/, hand-maintained like curated.json (translated at development time, never by a
// service in the app). Shape: { lang, translation: {kind, by, date, reviewed, from}, names: { <food id>: [names] | "=" | "-" } }
// where "=" means the English name is the name in that language and "-" that the food has no name there.
// en-variants.json: { variants, translation, aliases: { <id>: [extra English names] }, display: { <variant>: { <id>: name } } }.
function loadNameFiles() {
  const out = { langs: {}, enVariants: null };
  for (const lang of NAME_LANGS) {
    const p = path.join(NAMES_DIR, `${lang}.json`);
    if (fs.existsSync(p)) out.langs[lang] = JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  const pv = path.join(NAMES_DIR, 'en-variants.json');
  if (fs.existsSync(pv)) out.enVariants = JSON.parse(fs.readFileSync(pv, 'utf8'));
  return out;
}
const uniq = (list) => [...new Set(list)];

// `curated` and `names` may be passed in (tests); by default the committed files are read.
function build({ curated: given, names: namesGiven } = {}) {
  const curatedText = given ? JSON.stringify(given) : fs.readFileSync(CURATED, 'utf8');
  const curated = JSON.parse(curatedText);
  const nameFiles = namesGiven || loadNameFiles();
  const needed = new Set();
  for (const f of curated.foods) {
    if (f.primary && f.primary.db !== 'label') needed.add(f.primary.db);
    for (const c of f.checks || []) needed.add(c.db);
  }
  const index = {};
  const versions = {};
  for (const db of [...needed].sort()) {
    if (!LOADERS[db]) throw new Error(`curated.json names unknown db "${db}"`);
    const rows = LOADERS[db]();
    index[db] = new Map(rows.map((r) => [r.recordId, r]));
    versions[db] = rows.length ? rows[0].version : null;
  }
  const lookup = (db, recordId, foodId) => {
    const r = index[db] && index[db].get(String(recordId));
    if (!r) throw new Error(`${foodId}: no ${db} record "${recordId}" in the source files`);
    return r;
  };

  const problems = [];
  const curatedIds = new Set(curated.foods.map((f) => f.id));
  for (const lang of NAME_LANGS) {
    const file = nameFiles.langs[lang];
    if (!file) { problems.push({ id: '-', rule: 'names', message: `data/foods/names/${lang}.json is missing` }); continue; }
    if (file.lang !== lang) problems.push({ id: '-', rule: 'names', message: `names/${lang}.json says lang "${file.lang}"` });
    if (!file.translation || !file.translation.kind || !file.translation.by || !file.translation.date) problems.push({ id: '-', rule: 'names', message: `names/${lang}.json has no translation record (kind, by, date)` });
    for (const id of Object.keys(file.names || {})) if (!curatedIds.has(id)) problems.push({ id, rule: 'names', message: `names/${lang}.json names a food that is not in curated.json` });
  }
  const ev = nameFiles.enVariants;
  if (!ev) problems.push({ id: '-', rule: 'names', message: 'data/foods/names/en-variants.json is missing' });
  else {
    for (const id of Object.keys(ev.aliases || {})) if (!curatedIds.has(id)) problems.push({ id, rule: 'names', message: 'en-variants.json aliases a food that is not in curated.json' });
    for (const [variant, map] of Object.entries(ev.display || {})) for (const id of Object.keys(map)) if (!curatedIds.has(id)) problems.push({ id, rule: 'names', message: `en-variants.json display ${variant} names a food that is not in curated.json` });
  }
  const foods = curated.foods.map((cf) => {
    let per100g; let source = null; let primaryRow = null; let confidence;
    if (cf.primary && cf.primary.db === 'label') {
      const l = cf.primary;
      if (!l.date || !l.per100g || !l.recordId || !l.name) problems.push({ id: cf.id, rule: 'label', message: 'a label primary needs recordId, name, date and per100g' });
      per100g = Object.fromEntries(PER100.map((k) => [k, round1(l.per100g ? l.per100g[k] ?? null : null)]));
      source = { db: 'label', recordId: l.recordId, version: l.date, name: l.name, ...(l.url ? { url: l.url } : {}) };
      confidence = 'label';
    } else if (cf.primary) {
      primaryRow = lookup(cf.primary.db, cf.primary.recordId, cf.id);
      if (primaryRow.db === 'moh' && primaryRow.edible !== null && !cf.primary.allowAsPurchased) {
        problems.push({ id: cf.id, rule: 'asPurchased', message: `moh ${primaryRow.recordId} is per 100 g as purchased (edible ${primaryRow.edible}); pick the edible record or set allowAsPurchased` });
      }
      per100g = Object.fromEntries(PER100.map((k) => [k, round1(primaryRow.per100g[k])]));
      source = { db: primaryRow.db, recordId: primaryRow.recordId, version: primaryRow.version, name: primaryRow.name };
      const derived = primaryRow.db === 'fndds' || (primaryRow.db === 'moh' && /^makor:4\b/.test(primaryRow.derivedFrom || ''));
      confidence = derived ? 'derived' : 'single-source';
    } else if (cf.legacy) {
      const l = cf.legacy;
      per100g = { kcal: l.kcal, protein: l.protein, carbs: l.carbs, fiber: l.fiber, sugars: null, fat: l.fat, satFat: null, sodium: null, alcohol: null };
      confidence = 'unverified';
    } else {
      problems.push({ id: cf.id, rule: 'source', message: 'no primary record and no legacy values' });
      per100g = Object.fromEntries(PER100.map((k) => [k, null]));
      confidence = 'unverified';
    }

    const checks = (cf.checks || []).map((c) => {
      const r = lookup(c.db, c.recordId, cf.id);
      const cmp = compare(per100g, r.per100g);
      const independent = primaryRow ? ![...families(r)].some((x) => families(primaryRow).has(x)) : null;
      const decision = (cf.decisions || []).find((d) => d.db === c.db && String(d.recordId) === String(c.recordId));
      if (!cmp.pass && !decision) problems.push({ id: cf.id, rule: 'conflict', message: `${c.db} ${c.recordId} differs (${cmp.fails.join(', ')}): record a decision in curated.json` });
      if (primaryRow && independent === false) problems.push({ id: cf.id, rule: 'notIndependent', message: `${c.db} ${c.recordId} is not independent of ${primaryRow.db} ${primaryRow.recordId}` });
      return {
        db: r.db, recordId: r.recordId, version: r.version, name: r.name,
        kcal: round1(r.per100g.kcal), protein: round1(r.per100g.protein), carbs: round1(r.per100g.carbs), fat: round1(r.per100g.fat), fiber: round1(r.per100g.fiber),
        diffPct: cmp.diffPct, pass: cmp.pass, independent, ...(decision ? { decision: decision.text } : {}),
      };
    });
    if (confidence === 'single-source' && checks.some((c) => c.pass && c.independent)) confidence = 'cross-checked';

    // Household measures (task 7): exactly the measures the primary record's source publishes, with their source;
    // a measure we had to assume is added by hand in curated.json and carries basis 'assumed' (shown as an estimate).
    const published = primaryRow ? (primaryRow.portions || []) : [];
    const measures = published.filter((p) => p.unit !== DEFAULT_UNIT).map((p) => ({ unit: p.unit, grams: p.grams, source: p.source }));
    const dflt = published.find((p) => p.unit === DEFAULT_UNIT);
    // names: Hebrew, English (+ the spelling variants as extra aliases), then the ten languages
    const names = { he: cf.names.he || [], en: uniq([...(cf.names.en || []), ...((ev && ev.aliases && ev.aliases[cf.id]) || [])]) };
    const nameSources = {};
    for (const lang of NAME_LANGS) {
      const v = nameFiles.langs[lang] && nameFiles.langs[lang].names ? nameFiles.langs[lang].names[cf.id] : undefined;
      names[lang] = [];
      // a spelling that folds to the same key as an earlier one ("بيتا-ألانين" / "بيتا ألانين") adds nothing: dropped
      if (Array.isArray(v) && v.length) { const seen = new Set(); names[lang] = v.filter((x) => { const k = nameKey(x); if (seen.has(k)) return false; seen.add(k); return true; }); nameSources[lang] = 'translated'; }
      else if (v === '=') nameSources[lang] = 'same-as-en';
      else if (v === '-') nameSources[lang] = 'absent';
    }
    // the name shown in an English variant when it is not the first English name
    const enDisplay = {};
    if (ev && ev.display) for (const variant of ['en-US', 'en-GB', 'en-AU']) {
      const shown = ev.display[variant] && ev.display[variant][cf.id];
      if (shown && shown !== names.en[0]) enDisplay[variant] = shown;
    }
    const out = {
      id: cf.id,
      names,
      ...(cf.tail ? {} : { nameSources }),
      ...(Object.keys(enDisplay).length ? { enDisplay } : {}),
      category: cf.category ?? null,
      subcategory: cf.subcategory ?? null,
      state: cf.state ?? null,
      per100g,
      source,
      checks,
      confidence,
      portions: [...measures, ...(cf.portions || [])],
    };
    if (dflt) out.defaultPortion = { grams: dflt.grams, source: dflt.source };
    if (cf.primaryReason) out.primaryReason = cf.primaryReason;
    if (cf.legacy) out.legacy = true;
    if (cf.tail) out.tail = true;
    if (cf.unverifiedReason) out.unverifiedReason = cf.unverifiedReason;
    if (cf.atwaterNote) out.atwaterNote = cf.atwaterNote;
    if (cf.sugarsNote) out.sugarsNote = cf.sugarsNote;
    if (cf.note) out.note = cf.note;
    if (cf.waivers && cf.waivers.length) out.waivers = cf.waivers;
    return out;
  });

  const { errors, waived } = evaluate(foods);
  const all = [...problems, ...errors];
  // Values a food had before it was mapped to an official record (curated `previous`): for the change report only.
  const previous = new Map(curated.foods.filter((f) => f.previous).map((f) => [f.id, f.previous]));
  const sourceRecords = excerpt(foods, (db, id) => index[db].get(String(id)));
  const nameTranslation = { en: ev ? ev.translation : null };
  for (const lang of NAME_LANGS) nameTranslation[lang] = nameFiles.langs[lang] ? nameFiles.langs[lang].translation : null;
  const namesSha = crypto.createHash('sha256').update(JSON.stringify([nameFiles.langs, nameFiles.enVariants])).digest('hex');
  return { foods, versions, index, errors: all, waived, previous, sourceRecords, nameTranslation, namesSha, curatedSha: crypto.createHash('sha256').update(curatedText).digest('hex') };
}

// The catalog (task 6, docs/food-sources.md §12): every complete source record that no curated food carries.
// Needs ALL eight sources; those the curated build did not already read are loaded here.
function catalogData(result) {
  const { buildCatalog } = require('./catalog');
  const { translateDetailed } = require('./translate');
  const rowsByDb = {};
  for (const db of Object.keys(LOADERS)) rowsByDb[db] = result.index[db] ? [...result.index[db].values()] : LOADERS[db]();
  const used = new Set();
  for (const f of result.foods) {
    if (f.source) used.add(`${f.source.db}:${f.source.recordId}`);
    for (const c of f.checks) used.add(`${c.db}:${c.recordId}`);
  }
  const missingWords = new Map();
  const translate = (en) => {
    const t = translateDetailed(en);
    if (!t.he) for (const w of new Set(t.missing)) missingWords.set(w, (missingWords.get(w) || 0) + 1);
    return t.he;
  };
  const { records, stats } = buildCatalog({ rowsByDb, usedKeys: used, families, translate });
  // one record per line, fixed key order: same input -> same bytes (gzip level 9, no timestamp).
  const text = `[\n${records.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`;
  const gz = require('zlib').gzipSync(Buffer.from(text, 'utf8'), { level: 9 });
  const byDb = {};
  for (const r of records) {
    const d = r.src[0];
    const s = byDb[d] || (byDb[d] = { n: 0, he: 0, source: 0, translated: 0, derived: 0 });
    s.n += 1; if (r.derived) s.derived += 1; if (r.he) s.he += 1; if (r.nameSource === 'source') s.source += 1; if (r.nameSource === 'translated') s.translated += 1;
  }
  return { records, gz, bytes: text.length, stats, byDb, missingWords, rowsByDb };
}

function foodsJson({ foods, versions, nameTranslation }) {
  const head = {
    schema: 1,
    generatedBy: 'server/scripts/food-import/build.js from server/data/foods/curated.json and server/data/foods/names/*.json (do not edit by hand)',
    sources: versions,
    nameTranslation,
    conventions: {
      per: '100 g edible portion, unless a food says otherwise',
      carbs: 'total carbohydrate including fibre (as USDA "by difference"); a source that publishes available carbohydrate is converted: carbs = available + fibre',
      kcal: 'as the source published it, never recomputed',
      rounding: 'one decimal, copied from one record; never averaged',
      unknown: 'null (never 0 for unknown)',
    },
  };
  const lines = foods.map((f) => JSON.stringify(f));
  return `${JSON.stringify(head).slice(0, -1)},"foods":[\n${lines.join(',\n')}\n]}\n`;
}

function catalogSection(cat) {
  const L = [];
  const n = (x) => x.toLocaleString('en-US');
  const total = cat.records.length;
  const he = cat.records.filter((r) => r.he).length;
  L.push('## הקטלוג (כל שאר הרשומות מהמקורות)');
  L.push('');
  L.push(`מלבד המאכלים שנבחרו ונבדקו ביד (למעלה), כל רשומה שלמה של כל מקור מאושר נכנסת לקטלוג \`server/data/foods/catalog.json.gz\` (נטען בעצלתיים, לא נוגע בזמן עלייה או בזיכרון של השרת). כללי הבנייה: \`scripts/food-import/catalog.js\`. רשומה נכנסת רק כשקלוריות, חלבון, פחמימות ושומן פורסמו כולם; רשומה שכבר נושאת מאכל מנוהל לא חוזרת; אותו מאכל משני מקורות (אותו שם אנגלי רשמי, וערכים שמסכימים בסף ההצלבה) הוא רשומה אחת עם \`also\`.`);
  L.push('');
  L.push(`- רשומות בקטלוג: **${n(total)}** (מתוך ${n(cat.stats.total)} רשומות במקורות); ${n(cat.stats.merged)} מהן אוחדו משני מקורות או יותר.`);
  L.push(`- שם בעברית: **${n(he)}** (${Math.round((he / total) * 1000) / 10}%): ${n(cat.records.filter((r) => r.nameSource === 'source').length)} משם שפורסם במקור (משרד הבריאות), ${n(cat.records.filter((r) => r.nameSource === 'translated').length)} מתורגמים בזמן הפיתוח (\`nameSource: 'translated'\`, מילון בריפו \`scripts/food-import/glossary/\`, בלי שירות תרגום). ${n(total - he)} בלי שם עברי: מילה אחת או יותר בשם האנגלי עדיין לא במילון (הרשומה נשארת ניתנת לחיפוש באנגלית).`);
  L.push('');
  L.push('| מקור | רשומות בקטלוג | מהן מנות ומתכונים (`derived`) | נכנסו כבר כמאכל מנוהל | לא שלמות (לא נכנסו) | עם שם עברי |');
  L.push('|---|---|---|---|---|---|');
  for (const db of Object.keys(LOADERS)) {
    const s = cat.stats.skipped[db] || { used: 0, incomplete: 0 };
    const b = cat.byDb[db] || { n: 0, he: 0, derived: 0 };
    L.push(`| ${DB_LABEL[db]} | ${n(b.n)} | ${n(b.derived)} | ${s.used} | ${s.incomplete} | ${n(b.he)} |`);
  }
  L.push('');
  L.push('**מנות ומתכונים (משימה 8):** מתכוני משרד הבריאות (`makor` 4) ומנות FNDDS נכנסים לקטלוג כ-`derived`, בערכים כפי שהמקור פרסם אותם ובלי חישוב מחדש; מנה או רכיבים, אף פעם לא שניהם (המנוע, `utils/foodText.js`: "חביתה מ-3 ביצים" נספרת פעם אחת). מנות ישראליות שנבדקות בטסט: `utils/foodDishes.test.js`.');
  L.push('');
  const words = [...cat.missingWords.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  L.push(`מילים באנגלית שעוד אין להן תרגום (${n(words.length)}); ה-60 הנפוצות, עם מספר הרשומות שהן חוסמות: ${words.slice(0, 60).map(([w, c]) => `${w} (${c})`).join(', ')}.`);
  L.push('');
  return L;
}

// Household measures (task 7): coverage of the `portions` field, and every line of data/portions.js (what the engine
// uses today) compared with the measures the sources publish for that food.
const MEASURE = {
  cup: /^1 cup\b(?!,)|^כוס$/i,
  slice: /^1 slice\b(?!,)|^פרוסה( בינונית)?$/i,
  tbsp: /^1 (tbsp|tablespoon)\b|^כף$/i,
  tsp: /^1 (tsp|teaspoon)\b|^כפית$/i,
  unit: /^1 (medium|large|small|regular|piece|fruit|item)\b|^יחידה( בינונית)?$/i,
};
const MEASURE_HE = { cup: 'כוס', slice: 'פרוסה', tbsp: 'כף', tsp: 'כפית', unit: 'יחידה' };
// Measures a food has for one kind: as published, plus the exact conversions 1 tbsp = 3 tsp and 1 cup = 16 tbsp.
const EXTRA = {
  cup: /^1 serving 8 fl oz|^1 cup, (whole|small curd|large curd|fluid)/i,
  unit: /^1 (banana|avocado|olive|container|bottle|can)\b|^(פחית|גביע|בקבוק קטן)$/i,
};
function candidates(f, kind) {
  const direct = (k) => f.portions.filter((p) => p.source && (MEASURE[k].test(p.unit) || (EXTRA[k] && EXTRA[k].test(p.unit)))).map((p) => ({ grams: p.grams }));
  let c = direct(kind);
  const round = (x) => Math.round(x * 100) / 100;
  if (!c.length && kind === 'tsp') c = direct('tbsp').map((p) => ({ grams: round(p.grams / 3) }));
  if (!c.length && kind === 'tbsp') { c = direct('tsp').map((p) => ({ grams: round(p.grams * 3) })); if (!c.length) c = direct('cup').map((p) => ({ grams: round(p.grams / 16) })); }
  if (!c.length && kind === 'tsp') c = direct('cup').map((p) => ({ grams: round(p.grams / 48) }));
  return c;
}
function portionsSection(foods) {
  const L = [];
  const n = (x) => x.toLocaleString('en-US');
  const mapped = foods.filter((f) => f.source);
  const withM = mapped.filter((f) => f.portions.some((p) => p.source));
  const withD = mapped.filter((f) => f.defaultPortion);
  L.push('## מידות ביתיות');
  L.push('');
  L.push(`שדה \`portions\` של כל מאכל מכיל בדיוק את המידות שמקור הרשומה הראשית שלו מפרסם (טבלת היחידות והמידות של משרד הבריאות, \`food_portion\` של USDA, מנות FNDDS), עם המקור של כל מידה. מידה שהנחנו ביד מסומנת \`basis: 'assumed'\` ומוצגת למשתמש כהערכה. \`defaultPortion\`: המנה כשלא נכתבה כמות, כפי ש-FNDDS מפרסם אותה; בלעדיה המנוע לוקח 100 גרם ומסמן זאת.`);
  L.push('');
  L.push(`- מאכלים עם רשומה ראשית: ${n(mapped.length)}; **${n(withM.length)}** מהם עם מידה אחת לפחות ממקור (${n(mapped.length - withM.length)} בלי: הרשומה לא מפרסמת מידות); ${n(withD.length)} עם מנת ברירת מחדל ממקור.`);
  L.push(`- מידות: ${n(foods.reduce((a, f) => a + f.portions.filter((p) => p.source).length, 0))} ממקור, ${n(foods.reduce((a, f) => a + f.portions.filter((p) => !p.source).length, 0))} שהונחו.`);
  L.push('');
  const engine = require('../../data/portions');
  const byName = new Map();
  for (const f of foods) for (const nm of [...f.names.he, ...f.names.en]) if (!byName.has(nm)) byName.set(nm, f);
  L.push(`### ${engine.length} שורות \`data/portions.js\` מול המקורות`);
  L.push('');
  L.push('המנוע משתמש היום בטבלה הזו. כאן כל מידה שלה מושווית למידות שהמקור מפרסם לאותו מאכל (סוג מידה זהה בלבד: כוס, פרוסה, כף, כפית, יחידה). **אושר** = בטווח 10% ממידה ממקור; **שונה** = המקור מפרסם מידה אחרת (הערך אצלנו לא שונה: החלפה משנה מספרים שהמשתמשים רואים, ומחכה להחלטה); **אין במקור** = אין מידה מסוג זה ברשומה, והמידה נשארת כהערכה.');
  L.push('');
  L.push('| שורה | מאכל | מידה | אצלנו (גרם) | במקור (גרם) | סטטוס |');
  L.push('|---|---|---|---|---|---|');
  const stats = { ok: 0, diff: 0, assumed: 0, none: 0, nofood: 0 };
  for (const line of engine) {
    const seen = new Set();
    for (const key of line.keys) {
      const f = byName.get(key);
      if (!f) { stats.nofood += 1; continue; }
      if (seen.has(f.id)) continue; seen.add(f.id);
      for (const kind of Object.keys(MEASURE)) {
        if (typeof line[kind] !== 'number') continue;
        // "one piece" of bread is a slice, of a shake a cup: the same measure, compared once
        if (kind === 'unit' && (line.unit === line.slice || line.unit === line.cup)) continue;
        const cand = candidates(f, kind);
        const assumed = f.portions.find((p) => p.basis === 'assumed' && (MEASURE[kind].test(p.unit) || (EXTRA[kind] && EXTRA[kind].test(p.unit))) && p.grams === line[kind]);
        let status; let src;
        if (!cand.length && assumed) { status = 'הונח (מסומן כהערכה)'; src = '—'; stats.assumed += 1; } else if (!cand.length) { status = 'אין במקור'; src = '—'; stats.none += 1; } else if (cand.some((p) => Math.abs(p.grams - line[kind]) <= 0.1 * line[kind])) { status = 'אושר'; src = cand.map((p) => p.grams).join(' / '); stats.ok += 1; } else { status = 'שונה'; src = cand.map((p) => p.grams).join(' / '); stats.diff += 1; }
        L.push(`| ${line.keys[0]} | ${f.names.he[0] || f.names.en[0]} | ${MEASURE_HE[kind]} | ${line[kind]} | ${src} | ${status} |`);
      }
    }
  }
  L.push('');
  L.push(`סיכום: אושר ${stats.ok}, שונה ${stats.diff}, הונח ומסומן כהערכה ${stats.assumed}, אין במקור ${stats.none}.`);
  L.push('');
  return L;
}

// Names in the ten translated languages (docs/food-i18n.md): how many foods carry a name per language, where it came from.
function namesSection(foods, nameTranslation) {
  const L = [];
  const n = (x) => x.toLocaleString('en-US');
  const managed = foods.filter((f) => !f.tail);
  L.push('## שמות בשפות נוספות');
  L.push('');
  L.push(`לכל אחד מ-${n(managed.length)} המאכלים המנוהלים יש שם בכל אחת מעשר השפות (או הצהרה מפורשת: \`same-as-en\` = השם האנגלי הוא השם בשפה הזו, מותג או מילה שאולה; \`absent\` = אין למאכל שם בשפה הזו). השמות נכתבים בקבצי \`server/data/foods/names/<שפה>.json\` (בזמן הפיתוח, בלי שירות תרגום באפליקציה), נאספים לכאן בבנייה, ו-\`nameSources\` ברשומה אומר מאיפה כל שפה. כל התרגומים עדיין **לא נבדקו על ידי דובר שפה** (\`reviewed: false\`). פירוט: \`docs/food-i18n.md\`.`);
  L.push('');
  L.push('| שפה | מאכלים עם שם מתורגם | same-as-en | absent | שמות בסך הכול | מקור התרגום |');
  L.push('|---|---|---|---|---|---|');
  for (const lang of NAME_LANGS) {
    const tr = managed.filter((f) => (f.nameSources || {})[lang] === 'translated').length;
    const same = managed.filter((f) => (f.nameSources || {})[lang] === 'same-as-en').length;
    const absent = managed.filter((f) => (f.nameSources || {})[lang] === 'absent').length;
    const total = foods.reduce((a, f) => a + (f.names[lang] || []).length, 0);
    const t = nameTranslation && nameTranslation[lang];
    L.push(`| ${lang} | ${n(tr)} | ${same} | ${absent} | ${n(total)} | ${t ? `${t.kind}, ${t.by}, ${t.date}, reviewed: ${t.reviewed}` : '—'} |`);
  }
  const ev = nameTranslation && nameTranslation.en;
  L.push('');
  L.push(`וריאנטים של אנגלית (en-US, en-GB, en-AU, en): ${n(foods.filter((f) => f.enDisplay).length)} מאכלים עם שם תצוגה שונה לפי וריאנט; שמות נוספים (aubergine, courgette, prawns...) נוספו לשמות האנגליים כך שכל וריאנט מוצא כל שם${ev ? ` (${ev.kind}, ${ev.date}, reviewed: ${ev.reviewed})` : ''}.`);
  L.push('');
  return L;
}

function report({ foods, versions, waived, curatedSha, previous = new Map(), catalog = null, nameTranslation = null }) {
  const L = [];
  const n = (x) => x.toLocaleString('en-US');
  const byConf = (c) => foods.filter((f) => f.confidence === c).length;
  const nameOf = (f) => f.names.he[0] || f.names.en[0];
  L.push('# דוח מאגר המאכלים');
  L.push('');
  L.push('נוצר על ידי `server/scripts/food-import/build.js` מתוך `server/data/foods/curated.json` וקובצי המקור (`docs/food-sources.md`). אין לערוך ביד: שינוי נעשה ב-curated.json ובהרצה מחדש.');
  L.push('');
  L.push(`- מאכלים: **${n(foods.length)}**, שמות: ${n(foods.reduce((a, f) => a + f.names.he.length + f.names.en.length, 0))}.`);
  L.push(`- curated.json SHA-256: \`${curatedSha}\`.`);
  L.push(`- מקורות שנקראו בבנייה: ${Object.keys(versions).length ? Object.entries(versions).map(([db, v]) => `${DB_LABEL[db] || db} (${v})`).join(', ') : 'אין'}.`);
  L.push('');
  L.push('## רמות אמינות');
  L.push('');
  L.push('| רמה | פירוש | מאכלים |');
  L.push('|---|---|---|');
  L.push(`| cross-checked | הועתק מרשומה רשמית, ונבדק מול מקור עצמאי שני בתוך הסף | ${byConf('cross-checked')} |`);
  L.push(`| single-source | הועתק מרשומה רשמית אחת, בלי מקור שני מתאים | ${byConf('single-source')} |`);
  L.push(`| derived | מנה או מתכון כפי שהמקור פרסם (FNDDS, מתכוני משרד הבריאות) | ${byConf('derived')} |`);
  L.push(`| label | תווית יצרן, עם תאריך | ${byConf('label')} |`);
  L.push(`| unverified | אין רשומת מקור (ערך ישן, ראו למטה) | ${byConf('unverified')} |`);
  L.push('');
  const prim = {};
  for (const f of foods) { const k = f.source ? f.source.db : '(ללא מקור)'; prim[k] = (prim[k] || 0) + 1; }
  L.push('**לפי מקור הרשומה הראשית:** ' + Object.entries(prim).sort().map(([k, v]) => `${DB_LABEL[k] || k}: ${v}`).join(' · '));
  L.push('');
  L.push('## הצלבות');
  L.push('');
  L.push(`כלל ההצלבה: קלוריות בטווח ${CHECK.kcalPct * 100}% (או ${CHECK.kcalFloorAbs} קק״ל כשהרשומה ${CHECK.kcalFloorRef} קק״ל ומטה), וכל מאקרו בטווח max(${CHECK.macroAbs} ג׳, ${CHECK.macroPct * 100}%). ערכים: קק״ל / חלבון / פחמימות / שומן / סיבים ל-100 גרם.`);
  L.push('');
  const checked = foods.filter((f) => f.checks.length);
  L.push(`${checked.length} מאכלים עם בדיקה; ${checked.filter((f) => f.checks.every((c) => c.pass)).length} עוברים בכל הבדיקות.`);
  L.push('');
  L.push('| מאכל | הערך אצלנו | רשומת הבדיקה | ערכי הרשומה | פער קק״ל | עובר |');
  L.push('|---|---|---|---|---|---|');
  const v5 = (o) => [o.kcal, o.protein, o.carbs, o.fat, o.fiber].map((x) => (x === null || x === undefined ? '—' : x)).join('/');
  for (const f of checked) for (const c of f.checks) {
    L.push(`| ${nameOf(f)} | ${v5(f.per100g)} | ${DB_LABEL[c.db] || c.db} ${c.recordId} — ${c.name} | ${v5(c)} | ${c.diffPct.kcal === null ? '—' : `${c.diffPct.kcal > 0 ? '+' : ''}${c.diffPct.kcal}%`} | ${c.pass ? 'כן' : `לא${c.decision ? ` (החלטה: ${c.decision})` : ''}`} |`);
  }
  L.push('');
  const changed = foods.filter((f) => previous.has(f.id));
  if (changed.length) {
    L.push('## שינויים מול הערך הישן');
    L.push('');
    L.push(`${changed.length} מאכלים שהערך הישן שלהם (מ-utils/calculations.js, commit fce0525) הוחלף בהעתק של רשומה רשמית. ערכים: קק״ל / חלבון / פחמימות / שומן / סיבים ל-100 גרם. ${changed.filter((f) => { const p = previous.get(f.id); return ['kcal', 'protein', 'carbs', 'fat', 'fiber'].some((k) => p[k] !== f.per100g[k]); }).length} מהם השתנו בפועל.`);
    L.push('');
    L.push('| מאכל | לפני | אחרי | פער קק״ל | מקור | למה הרשומה הזו |');
    L.push('|---|---|---|---|---|---|');
    for (const f of changed) {
      const p = previous.get(f.id);
      const d = p.kcal ? Math.round(((f.per100g.kcal - p.kcal) / p.kcal) * 1000) / 10 : null;
      L.push(`| ${nameOf(f)} | ${v5(p)} | ${v5(f.per100g)} | ${d === null ? '—' : `${d > 0 ? '+' : ''}${d}%`} | ${DB_LABEL[f.source.db] || f.source.db} ${f.source.recordId} — ${f.source.name} | ${(f.primaryReason || '').replace(/\|/g, '/')} |`);
    }
    L.push('');
  }
  L.push(...namesSection(foods, nameTranslation));
  if (catalog) L.push(...catalogSection(catalog));
  L.push(...portionsSection(foods));
  L.push('## פטורים מבדיקות התקינות (רשומות ישנות בלבד)');
  L.push('');
  L.push(`הכללים: \`server/data/foods/integrity.js\` (סכום מאקרו עד ${LIMITS.macroSum} ג׳, עד ${LIMITS.kcalMax} קק״ל, אטווטר בטווח ${LIMITS.atwaterPct * 100}% ו-${LIMITS.atwaterFloorKcal} קק״ל, ועוד). פטור מותר רק לרשומה ישנה, עם סיבה, והוא נכשל כשהכלל כבר עובר.`);
  L.push('');
  const rules = [...new Set(waived.map((w) => w.rule))].sort();
  for (const r of rules) {
    const list = waived.filter((w) => w.rule === r);
    L.push(`**${r}** (${list.length}):`);
    L.push('');
    for (const w of list) { const f = foods.find((x) => x.id === w.id); L.push(`- ${nameOf(f)} (\`${f.id}\`): ${w.message}`); }
    L.push('');
  }
  if (!rules.length) { L.push('אין.'); L.push(''); }
  L.push('## רשומות לא מאומתות');
  L.push('');
  const unv = foods.filter((f) => f.confidence === 'unverified');
  L.push(`${unv.length} רשומות. לכל אחת סיבה בשדה \`unverifiedReason\`. לפי הכותרת שלהן בקוד הישן:`);
  L.push('');
  const cats = [...new Set(unv.map((f) => f.category || '(ללא כותרת)'))];
  for (const c of cats) {
    const list = unv.filter((f) => (f.category || '(ללא כותרת)') === c);
    L.push(`- **${c}** (${list.length}): ${list.map(nameOf).join(', ')}`);
  }
  L.push('');
  return `${L.join('\n')}`;
}

function main() {
  const check = process.argv.includes('--check');
  const t0 = Date.now();
  const result = build();
  if (result.errors.length) {
    console.error(`BUILD FAILED: ${result.errors.length} problem(s)`);
    for (const e of result.errors.slice(0, 200)) console.error(`  ${e.id || '-'} [${e.rule}] ${e.message}`);
    process.exit(1);
  }
  const catalog = catalogData(result);
  const fj = foodsJson(result);
  const rp = report({ ...result, catalog });
  const sr = result.sourceRecords;
  if (check) {
    const same = (p, s) => fs.existsSync(p) && fs.readFileSync(p, 'utf8') === s;
    const okF = same(OUT_FOODS, fj); const okR = same(OUT_REPORT, rp); const okS = same(OUT_RECORDS, sr);
    const okC = fs.existsSync(OUT_CATALOG) && Buffer.compare(fs.readFileSync(OUT_CATALOG), catalog.gz) === 0;
    console.log(`check: foods.json ${okF ? 'up to date' : 'DIFFERS'}, food-db-report.md ${okR ? 'up to date' : 'DIFFERS'}, source-records.json ${okS ? 'up to date' : 'DIFFERS'}, catalog.json.gz ${okC ? 'up to date' : 'DIFFERS'}`);
    process.exit(okF && okR && okS && okC ? 0 : 1);
  }
  fs.writeFileSync(OUT_FOODS, fj);
  fs.writeFileSync(OUT_REPORT, rp);
  fs.writeFileSync(OUT_RECORDS, sr);
  fs.writeFileSync(OUT_CATALOG, catalog.gz);
  console.log(`catalog: ${catalog.records.length} records, ${catalog.gz.length} bytes gz (${catalog.bytes} bytes json)`);
  const sha = crypto.createHash('sha256').update(fj).digest('hex');
  console.log(`built ${result.foods.length} foods (${result.waived.length} waived rule failures) in ${Date.now() - t0} ms; foods.json ${fj.length} bytes sha256 ${sha}`);
}

if (require.main === module) main();
module.exports = { build, catalogData, foodsJson, report, LOADERS, usdaDerived, families, DB_LABEL };
