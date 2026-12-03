// ONE-OFF (run once on 2026-11-30, against commit fce0525): moves the 701 inline FOOD_DB entries of
// utils/calculations.js into server/data/foods/curated.json, unchanged, as LEGACY entries.
//
// Nothing is re-valued here: every number is copied as it was. Each entry becomes
//   { id, names: { he, en }, category, subcategory, state: null, legacy: { kcal, protein, carbs, fiber, fat },
//     confidence: 'unverified', unverifiedReason, checks, note, waivers }
// - checks: the USDA SR Legacy record the entry was compared with (scripts/usda-verified.json), so the build
//   re-computes that comparison from the source file. A comparison is not a source: the value was not copied.
// - note / category / subcategory: the code comment on the entry's line and the section headings above it.
// - waivers: the integrity rules (data/foods/integrity.js) the old value fails, each with a reason; they are
//   fixed in task 5 (mapping every entry to an official record), not here.
//
// It refuses to run once calculations.js no longer holds the inline array (after the move).
//   cd server && node scripts/food-import/migrate-legacy.js
const fs = require('fs');
const path = require('path');
const { foodFailures } = require('../../data/foods/integrity');

const SERVER = path.join(__dirname, '..', '..');
const CALC = path.join(SERVER, 'utils', 'calculations.js');
const OUT = path.join(SERVER, 'data', 'foods', 'curated.json');
const text = fs.readFileSync(CALC, 'utf8');
if (!/\nconst FOOD_DB = \[/.test(text)) { console.error('calculations.js has no inline FOOD_DB array any more: the migration already ran.'); process.exit(1); }
const { FOOD_DB } = require('../../utils/calculations');
const verified = require('../usda-verified.json').records;

// Source lines of the array, in order, with the comments that precede and follow each entry.
const lines = text.split(/\r?\n/);
const start = lines.findIndex((l) => /^const FOOD_DB = \[/.test(l));
const end = lines.findIndex((l, i) => i > start && /^\];/.test(l));
const entryLines = [];
let major = null; let minor = null;
for (let i = start + 1; i < end; i++) {
  const l = lines[i];
  const c = /^\s*\/\/\s?(.*)$/.exec(l);
  if (c) {
    const h = /^===\s*(.*?)\s*=*\s*$/.exec(c[1]);
    if (h) { major = h[1].replace(/\s*=+$/, ''); minor = null; } else if (c[1].length <= 60 && !/^[(\s]/.test(c[1]) && !/[.;:,]$/.test(c[1]) && !/^\d/.test(c[1])) minor = c[1];
    continue;
  }
  if (/^\s*\{ keys:/.test(l)) {
    const tail = l.slice(l.lastIndexOf('},') + 2);
    const note = /\/\/\s?(.*)$/.exec(tail);
    entryLines.push({ line: i + 1, major, minor, note: note ? note[1].trim() : null, src: l });
  }
}
if (entryLines.length !== FOOD_DB.length) throw new Error(`parsed ${entryLines.length} entry lines, FOOD_DB has ${FOOD_DB.length}`);

const HE = /[֐-׿]/;
const slug = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/%/g, ' pct ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const usedIds = new Set();
const foods = FOOD_DB.map((e, i) => {
  const at = entryLines[i];
  if (!at.src.includes(e.keys[0].replace(/'/g, "\\'")) && !at.src.includes(e.keys[0])) throw new Error(`line ${at.line} does not hold "${e.keys[0]}"`);
  const he = e.keys.filter((k) => HE.test(k));
  const en = e.keys.filter((k) => !HE.test(k));
  let base = en.length ? `areto:${slug(en[0])}` : `areto:he-${i + 1}`;
  if (base === 'areto:') base = `areto:entry-${i + 1}`;
  let id = base; let n = 2;
  while (usedIds.has(id)) id = `${base}-${n++}`;
  usedIds.add(id);

  const checks = verified.filter((v) => e.keys.includes(v.key)).map((v) => ({ db: 'fdc-sr', recordId: String(v.fdc) }));
  const unsourcedSection = /source not recorded|not verified|AI-assisted/i.test(at.major || '');
  const reason = ['ערך ישן מ-utils/calculations.js (commit fce0525), שעוד לא הועתק מרשומת מקור רשמית; ימופה במשימה 5.'];
  if (checks.length) reason.push('הושווה בעבר ל-USDA SR Legacy (הבדיקה בחלק checks), אבל הערך עצמו לא הועתק מהרשומה.');
  if (unsourcedSection) reason.push(`הכותרת בקוד: "${at.major}".`);

  const food = {
    id,
    names: { he, en },
    category: at.major,
    subcategory: at.minor,
    state: null,
    legacy: { kcal: e.cal, protein: e.p, carbs: e.c, fiber: e.fb, fat: e.f },
    confidence: 'unverified',
    unverifiedReason: reason.join(' '),
    checks,
    note: at.note,
  };
  // Rules the old value fails → explicit waivers (same per100g the build will produce).
  const built = { ...food, legacy: true, source: null, per100g: { kcal: e.cal, protein: e.p, carbs: e.c, fiber: e.fb, sugars: null, fat: e.f, satFat: null, sodium: null, alcohol: null } };
  const waivers = [];
  for (const f of foodFailures(built)) {
    if (waivers.some((w) => w.rule === f.rule)) continue;
    waivers.push({ rule: f.rule, reason: `ערך ישן (לפני המקורות הרשמיים): ${f.message}. יתוקן במשימה 5.` });
  }
  if (waivers.length) food.waivers = waivers;
  return food;
});

const out = {
  schema: 1,
  about: 'Hand-maintained input of scripts/food-import/build.js (docs/food-sources.md §10). Each food: our names, the official record its values are copied from (primary), the independent records it is checked against (checks), or — for entries that predate the rebuild — its legacy values, marked unverified.',
  foods,
};
fs.writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`);
const w = foods.flatMap((f) => (f.waivers || []).map((x) => x.rule));
const count = (r) => w.filter((x) => x === r).length;
console.log(`wrote ${path.relative(SERVER, OUT)}: ${foods.length} foods, ${foods.filter((f) => f.checks.length).length} with a USDA check, ${foods.filter((f) => f.note).length} with a note; waivers: ${[...new Set(w)].map((r) => `${r} ${count(r)}`).join(', ') || 'none'}`);
