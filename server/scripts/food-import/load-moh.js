// Loader for the Israeli Ministry of Health national nutrition database ("צמרת",
// data.gov.il dataset `nutrition-database`), foods file of 2022-10-26.
// Pure: (folder of the downloaded source) -> array of rows in the shared format (lib/row.js).
//
// The direct CSV links on e.data.gov.il answer 403 to non-browser clients, so every resource was
// fetched through the official CKAN DataStore API (datastore_search) into its own folder:
//   <dir>/datastore-<resourceId>/combined.json = { resource, fetched, via, total, fields, records }
// `_id` in those records is the API's row number, not data.
//
// What the source's own structure tables say, and what the data shows (see docs/food-sources.md,
// section 1, "הגדרות ופענוח", for the numbers behind every rule below):
//   makor        "מקור הנתונים", codes 1-7 (MAKOR below, quoted from the structure table).
//   edible       "החלק היחסי מהשלם שהוא אכיל" (0..1). Published on 86 records only, and on exactly those
//                records the nutrient values are per 100 g AS PURCHASED (whole item incl. peel, stone,
//                bone, shell): they equal the edible-portion record x edible. They are copied as
//                published, not divided by edible; each such row says so in `notes`.
//   psolet       "פסולת", unit "גרם": grams of refuse per 100 g as purchased; on all 86 records that
//                have both, psolet = 100 x (1 - edible). 54 more records (recipes, packaged soups,
//                mineral water) publish psolet without edible: noted, not converted.
//   carbohydrates "פחמימות זמינות" (available carbohydrate). Confirmed against USDA for the US-derived
//                records, with two groups of exceptions where the published value already contains
//                the fibre (carbsBasis 'total'): see carbsBasisOf().
//   food_energy  kcal as published. total_dietary_fiber "סיבים": no analytical method stated.
const fs = require('fs');
const path = require('path');
const { num, round, totalCarbs, makeRow } = require('./lib/row');
const { sourceDir } = require('./lib/sources');

const RESOURCES = {
  foods: 'c3cb0630-0650-46c1-a068-82d575c094b2', // moh_mitzrachim.csv, 4,624 records
  recipes: '5c726506-5c1e-43a7-94f7-24845dbde9c3', // moh_matkonim_11.7.2022.csv, 8,324 lines
  units: '98fb46fe-e8de-4067-94d2-b0a8ea4269da', // moh_yehidot_mida.csv, 108 units
  unitWeights: '755d28c0-75f7-40e1-9c8c-ecdd106f9b2d', // moh_yehidot_mida_lemitzrachim.csv, 19,024
  foodsStructure: 'b9125bf7-cf1b-4faa-bf5c-43aa04fe4210',
  recipesStructure: '22612122-51ef-4b0d-81ba-b4c7a8720fda',
  unitsStructure: '2c78a1d6-a949-47a5-934e-bfe4a0fbb665',
  unitWeightsStructure: '7b9e9ae3-1082-460e-a3e8-3d0ff2eb5dc6',
};

// The structure table's text for `makor`, verbatim: 1-ארה"ב (NDB,FNDDS) 2-תעשייה, תוית בלבד
// 3-תעשייה, תוית עם חישובים 4-מתכון 5-אחר 6-ארה"ב (NDB,FNDDS) עם חישוב 7-ערכים משולבים
const MAKOR = {
  1: 'ארה"ב (NDB,FNDDS)',
  2: 'תעשייה, תוית בלבד',
  3: 'תעשייה, תוית עם חישובים',
  4: 'מתכון',
  5: 'אחר',
  6: 'ארה"ב (NDB,FNDDS) עם חישוב',
  7: 'ערכים משולבים',
};

// Unit codes that are mass units, not household measures: 700 "גרמים" (1 g) and 2000 "קילוגרם"
// (1000 g) are listed for 4,565 foods each with exactly those weights. They are left out of
// `portions`; every other published unit weight is kept as published.
const MASS_UNITS = new Set(['700', '2000']);

// Mass-balance rule tolerance (g): published values carry one decimal, so five summed components
// can exceed their true sum by up to 0.25 g from rounding alone.
const MASS_TOLERANCE = 0.5;

// Label data (makor 2/3): moisture is not on a label, so the MoH filled it in; the mass balance
// below cannot tell a fibre-inclusive carbohydrate from an imputed moisture, and is not applied.
const LABEL_MAKOR = new Set([2, 3]);

const SOURCE = {
  db: 'moh',
  version: '2022-10-26',
  name: 'מאגר התזונה הלאומי הישראלי ("צמרת")',
  publisher: 'משרד הבריאות',
  url: 'https://data.gov.il/api/3/action/package_show?id=nutrition-database',
  licence: 'data.gov.il licence (https://data.gov.il/he/terms-of-use): commercial use allowed, the source must be cited',
  dir: ['moh', '2022-10-26'],
  fetchedVia: 'https://data.gov.il/api/3/action/datastore_search (the e.data.gov.il CSV links answer 403)',
  resources: RESOURCES,
  carbsBasis: 'available', // structure table: carbohydrates = "פחמימות זמינות"; exceptions per record
  kcalBasis: 'published kcal',
  fiberMethod: null, // "סיבים"; no method is stated anywhere in the dataset or its structure tables
  portionSource: 'moh:yehidot_mida_lemitzrachim',
  makor: MAKOR,
  massUnitsExcluded: [...MASS_UNITS],
  notes: [
    'name/nameHe/nameEn: surrounding whitespace trimmed (200 Hebrew and 147 English names carry it); otherwise as published',
    'group: null; the source publishes no food-group column (smlmitzrach is an FNDDS-style food code, not a group)',
    'portions: unit weights joined with the unit table; units 700 (גרמים, 1 g) and 2000 (קילוגרם, 1000 g) left out',
    'rows with `edible` are per 100 g as purchased (incl. the inedible part), copied as published',
  ],
};

// ---------- reading the DataStore dumps ----------

function readResource(dir, id, requiredFields) {
  const file = path.join(dir, `datastore-${id}`, 'combined.json');
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!j.resource || j.resource.id !== id) throw new Error(`moh: ${file} is not resource ${id}`);
  if (!Array.isArray(j.records) || j.records.length !== j.total) {
    throw new Error(`moh: ${file} holds ${j.records && j.records.length} records, the API reported ${j.total}`);
  }
  const have = new Set((j.fields || []).map((f) => f.id));
  for (const f of requiredFields) if (!have.has(f)) throw new Error(`moh: ${file} has no column "${f}"`);
  return [...j.records].sort((a, b) => a._id - b._id);
}

const text = (v) => (v === null || v === undefined ? null : String(v).trim() || null);
const code = (v) => { const n = num(v); return n === null ? null : String(n); }; // "5", 5, "5.0" -> "5"

function readUnits(dir) {
  const units = new Map();
  for (const u of readResource(dir, RESOURCES.units, ['smlmida', 'shmmida'])) {
    units.set(code(u.smlmida), text(u.shmmida));
  }
  return units;
}

// Map food code -> [{ unit, grams, source }] in published order, mass units left out.
function readPortions(dir, units = readUnits(dir)) {
  const byFood = new Map();
  for (const w of readResource(dir, RESOURCES.unitWeights, ['mmitzrach', 'mida', 'mishkal'])) {
    const unitCode = code(w.mida);
    if (MASS_UNITS.has(unitCode)) continue;
    const unit = units.get(unitCode);
    if (!unit) throw new Error(`moh: unit weight row ${w._id} uses unit ${w.mida}, which is not in the unit table`);
    const food = code(w.mmitzrach);
    if (!byFood.has(food)) byFood.set(food, []);
    byFood.get(food).push({ unit, grams: num(w.mishkal), source: SOURCE.portionSource });
  }
  return byFood;
}

// ---------- carbohydrate basis ----------

// Returns { basis, note } for one record (numbers already parsed).
//  1. `edible` published -> 'total'. These as-purchased records were computed from USDA values that
//     include fibre: dividing their carbohydrate by `edible` gives the edible-portion record's
//     carbohydrate PLUS its fibre (48 of 50 discriminating pairs).
//  2. Not label data, and the record's own composition leaves no room for the fibre outside the
//     carbohydrate: protein + fat + carbohydrate + alcohol + moisture <= 100.5 g, but adding the
//     fibre exceeds 100.5 g -> 'total'. Checked on 93 records copied from USDA SR Legacy: it flags
//     26 of the 30 whose value equals SR total carbohydrate and none of the 63 that equal
//     SR carbohydrate minus fibre (the highest sum among those is 99.9 g).
//  3. Otherwise 'available', the structure table's definition ("פחמימות זמינות").
function carbsBasisOf(v) {
  if (v.carbs === null) return { basis: 'available', note: null };
  if (v.edible !== null) {
    return {
      basis: 'total',
      note: 'carbsBasis total: as-purchased record (edible published); its carbohydrate / edible equals the edible-portion carbohydrate plus fibre, i.e. it already contains the fibre',
    };
  }
  if (v.fiber === null || !(v.fiber > 0) || v.protein === null || v.fat === null) return { basis: 'available', note: null };
  // Moisture-free form of the mass balance (needs no water value, so it also covers label records, whose
  // moisture the ministry imputed): protein + fat + carbohydrate + alcohol fits in 100 g, but adding the
  // fibre does not -> the published carbohydrate already contains the fibre.
  const s0 = v.protein + v.fat + v.carbs + (v.alcohol ?? 0);
  if (s0 <= 100 + MASS_TOLERANCE && s0 + v.fiber > 100 + MASS_TOLERANCE) {
    return {
      basis: 'total',
      note: `carbsBasis total: protein + fat + carbohydrate + alcohol = ${round(s0, 2)} g, plus fibre = ${round(s0 + v.fiber, 2)} g (> 100.5 g, water and ash not even counted), so the published carbohydrate already contains the fibre`,
    };
  }
  if (LABEL_MAKOR.has(v.makor) || v.water === null) return { basis: 'available', note: null };
  const s1 = v.protein + v.fat + v.carbs + (v.alcohol ?? 0) + v.water;
  const s2 = s1 + v.fiber;
  if (s1 <= 100 + MASS_TOLERANCE && s2 > 100 + MASS_TOLERANCE) {
    return {
      basis: 'total',
      note: `carbsBasis total: protein + fat + carbohydrate + alcohol + moisture = ${round(s1, 2)} g, plus fibre = ${round(s2, 2)} g (> 100.5 g), so the published carbohydrate already contains the fibre`,
    };
  }
  return { basis: 'available', note: null };
}

// ---------- foods ----------

const FOOD_FIELDS = [
  'Code', 'smlmitzrach', 'shmmitzrach', 'makor', 'edible', 'psolet', 'protein', 'total_fat',
  'carbohydrates', 'food_energy', 'alcohol', 'moisture', 'total_dietary_fiber', 'sodium',
  'saturated_fat', 'total_sugars', 'english_name', 'tarich_idkun',
];

function load(dir = sourceDir(...SOURCE.dir)) {
  const portions = readPortions(dir);
  const seen = new Set();
  const rows = [];
  for (const r of readResource(dir, RESOURCES.foods, FOOD_FIELDS)) {
    const recordId = code(r.Code);
    if (!recordId) throw new Error(`moh: foods row ${r._id} has no Code`);
    if (seen.has(recordId)) throw new Error(`moh: duplicate Code ${recordId}`);
    seen.add(recordId);

    const makor = num(r.makor);
    const v = {
      makor,
      edible: num(r.edible),
      psolet: num(r.psolet),
      kcal: num(r.food_energy),
      protein: num(r.protein),
      fat: num(r.total_fat),
      carbs: num(r.carbohydrates),
      fiber: num(r.total_dietary_fiber),
      sugars: num(r.total_sugars),
      satFat: num(r.saturated_fat),
      sodium: num(r.sodium), // מ"ג
      alcohol: num(r.alcohol),
      water: num(r.moisture),
    };
    const notes = [];
    const cb = carbsBasisOf(v);
    if (cb.note) notes.push(cb.note);
    const tc = totalCarbs(v.carbs, v.fiber, cb.basis);
    if (tc.note) notes.push(tc.note);

    if (v.edible !== null) {
      notes.push(`values are per 100 g as purchased, including the inedible part (edible = ${v.edible}${v.psolet !== null ? `, psolet = ${v.psolet} g` : ''}); copied as published, not converted to the edible portion (that would be value / edible)`);
    } else if (v.psolet !== null) {
      notes.push(`source publishes psolet (פסולת) = ${v.psolet} g with no edible fraction; kept as a note only`);
    }
    if (makor === null) notes.push('makor (מקור הנתונים) is empty in the source');
    else if (!MAKOR[makor]) throw new Error(`moh: Code ${recordId} has unknown makor ${r.makor}`);

    const name = text(r.shmmitzrach);
    rows.push(makeRow({
      db: SOURCE.db,
      recordId,
      version: SOURCE.version,
      name: name || '',
      nameHe: name,
      nameEn: text(r.english_name),
      group: null,
      per100g: {
        kcal: v.kcal, protein: v.protein, carbs: tc.carbs, fiber: v.fiber, sugars: v.sugars,
        fat: v.fat, satFat: v.satFat, sodium: v.sodium, alcohol: v.alcohol, water: v.water,
      },
      carbsBasis: cb.basis,
      carbsPublished: v.carbs,
      kcalBasis: SOURCE.kcalBasis,
      fiberMethod: SOURCE.fiberMethod,
      derivedFrom: makor === null ? null : `makor:${makor} (${MAKOR[makor]})`,
      edible: v.edible,
      portions: portions.get(recordId) || [],
      notes,
    }));
  }
  return rows;
}

// ---------- recipes ----------

// Map recipe Code (string) -> ingredient lines in published order. Columns, per the recipes
// structure table: mitzbsisi "קוד של מצרך במתכון" (-> `code`), mishkal "משקל המצרך" (g),
// retention (cooking retention code for vitamins and minerals), ahuz "אחוז שומן", mida "קוד יחידת
// המידה" (smlmida in the unit table; `midaName` is that unit's name), kamut (described as "כמות
// בגרם של יחידת המידה", but in the data it is the NUMBER of units: <= 20 on every non-gram line),
// is_visible ("לא רלוונטי"). Values as published; nothing is recomputed. 1,399 of the 1,401
// makor-4 foods have lines; 14 recipe codes belong to makor 1/3 foods.
function loadRecipeIngredients(dir = sourceDir(...SOURCE.dir)) {
  const units = readUnits(dir);
  const recipes = new Map();
  const cols = ['mmitzrach', 'mitzbsisi', 'mishkal', 'retention', 'ahuz', 'mida', 'kamut', 'is_visible'];
  for (const l of readResource(dir, RESOURCES.recipes, cols)) {
    const recipe = code(l.mmitzrach);
    const mida = code(l.mida);
    if (!recipes.has(recipe)) recipes.set(recipe, []);
    recipes.get(recipe).push({
      code: code(l.mitzbsisi),
      mishkal: num(l.mishkal),
      retention: code(l.retention),
      ahuz: num(l.ahuz),
      mida,
      midaName: mida === null ? null : units.get(mida) ?? null,
      kamut: num(l.kamut),
      is_visible: num(l.is_visible),
    });
  }
  return recipes;
}

module.exports = { SOURCE, MAKOR, MASS_UNITS, load, loadRecipeIngredients, carbsBasisOf };
