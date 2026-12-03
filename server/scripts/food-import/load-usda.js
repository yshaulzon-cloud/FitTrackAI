// Pure loaders for three USDA FoodData Central datasets -> the uniform internal row (lib/row.js).
//
//   loadFoundation(file?)  Foundation Foods 2026-10-29, JSON (top key FoundationFoods)
//   loadSrLegacy(dir?)     SR Legacy 2018-04, the CSV folder (food.csv, food_nutrient.csv, ...)
//   loadFndds(file?)       FNDDS 2021-2023 (released 2024-10-31), JSON (top key SurveyFoods)
//
// Values are copied exactly as published, per 100 g (no rounding, no recomputation, no estimate).
// The only choices made here are which published nutrient id fills each field, in this order:
//   kcal    1008 Energy, else 2048 Energy (Atwater Specific Factors), else 2047 (Atwater General);
//           kcalBasis 'fdc:<id>', or 'not published'. kcal is never computed here.
//   carbs   1005 Carbohydrate, by difference (includes total dietary fibre) -> carbsBasis 'total'.
//           1050 Carbohydrate, by summation is NOT used as total: neither PDF defines it (see
//           docs/food-sources.md section 2); a row that has only 1050 keeps carbs null with a note.
//   fiber   1079 Fiber, total dietary (fiberMethod null: the method is not stated in the docs),
//           else 2033 Total dietary fiber (AOAC 2011.25) (fiberMethod 'AOAC 2011.25').
//   sugars  2000, else 1063 (noted).   fat 1004 only (1085 "Total fat (NLEA)" is noted, not used).
//   satFat 1258, sodium 1093 (mg), alcohol 1018, water 1051, protein 1003.
// A negative published amount leaves that per100g field null (noted); carbsPublished keeps it.
// Portions: food_portion / foodPortions, unit = amount + measure unit (unless 9999 "undetermined")
// + modifier / portion description, as published; grams = gram weight. A portion with gram weight
// <= 0, an amount <= 0, or no unit text is skipped and noted on the row.
// edible is null for all three: none of these downloads carries a refuse field.
// The returned array has a non-enumerable `stats` property (counts, load time) for reporting.
const fs = require('fs');
const path = require('path');
const { num, makeRow } = require('./lib/row');
const { readCsv } = require('./lib/csv');
const { sourceDir } = require('./lib/sources');

const ID = {
  KCAL: 1008, KCAL_SPECIFIC: 2048, KCAL_GENERAL: 2047,
  PROTEIN: 1003, FAT: 1004, FAT_NLEA: 1085,
  CARBS_DIFF: 1005, CARBS_SUM: 1050,
  FIBER: 1079, FIBER_AOAC_2011_25: 2033,
  SUGARS: 2000, SUGARS_1063: 1063,
  SATFAT: 1258, SODIUM: 1093, ALCOHOL: 1018, WATER: 1051,
};
// Expected unit of every id read; a different unit in the file is an error, never converted.
const UNIT = new Map(Object.values(ID).map((id) => [id, 'g']));
for (const id of [ID.KCAL, ID.KCAL_SPECIFIC, ID.KCAL_GENERAL]) UNIT.set(id, 'kcal');
UNIT.set(ID.SODIUM, 'mg');
const KCAL_ORDER = [ID.KCAL, ID.KCAL_SPECIFIC, ID.KCAL_GENERAL];
const UNDETERMINED_UNIT = 9999;

const RULES = {
  per: '100 g edible portion',
  kcal: KCAL_ORDER.map((i) => `fdc:${i}`),
  carbs: 'fdc:1005 (by difference, includes total dietary fibre); fdc:1050 never used as total',
  fiber: 'fdc:1079 (method not stated), else fdc:2033 (AOAC 2011.25)',
  sugars: 'fdc:2000, else fdc:1063',
  fat: 'fdc:1004 only',
  edible: 'null: no refuse field in this download',
};

const SOURCES = {
  'fdc-foundation': {
    db: 'fdc-foundation', version: '2026-10-29',
    title: 'USDA FoodData Central, Foundation Foods (October 2026 release)',
    path: sourceDir('usda', 'foundation-2026-10-29', 'json-extracted', 'FoodData_Central_foundation_food_json_2026-10-29.json'),
    format: 'JSON, top key FoundationFoods (the CSV zip of this release has no food, food_nutrient or food_portion table)',
    doc: 'Foundation_Foods_Documentation_Apr2024.pdf', licence: 'CC0 1.0', portionSource: 'fdc-foundation:foodPortions',
    derivedFrom: 'ndb:<ndbNumber> (the SR Legacy NDB number USDA publishes for connectivity)',
    rules: RULES,
  },
  'fdc-sr': {
    db: 'fdc-sr', version: '2018-04',
    title: 'USDA FoodData Central, SR Legacy (April 2018, final release)',
    path: sourceDir('usda', 'sr-legacy-2018-04', 'extracted', 'FoodData_Central_sr_legacy_food_csv_2018-04'),
    format: 'CSV folder: food, food_nutrient, nutrient, food_category, food_portion, sr_legacy_food',
    doc: 'SR-Legacy_Doc.pdf', licence: 'CC0 1.0', portionSource: 'fdc-sr:food_portion',
    derivedFrom: 'ndb:<NDB_number> (from sr_legacy_food.csv)',
    rules: RULES,
  },
  fndds: {
    db: 'fndds', version: '2024-10-31',
    title: 'USDA Food and Nutrient Database for Dietary Studies 2021-2023 (FoodData Central survey foods)',
    path: sourceDir('usda', 'fndds-2024-10-31', 'extracted', 'surveyDownload.json'),
    format: 'JSON, top key SurveyFoods',
    doc: 'not downloaded (see docs/food-sources.md section 2)', licence: 'CC0 1.0', portionSource: 'fndds:foodPortions',
    derivedFrom: 'foodCode:<foodCode> (the FNDDS food code)',
    note: 'foods and mixed dishes as reported in What We Eat in America; values copied as published, never recomputed',
    rules: RULES,
  },
};

// ---------- shared ----------

function checkUnit(where, nid, name, unit) {
  const want = UNIT.get(nid);
  if (String(unit || '').toLowerCase() !== want) {
    throw new Error(`${where}: nutrient ${nid} "${name}" has unit "${unit}", expected ${want}`);
  }
}

// Adds one published nutrient amount; ids we do not read are ignored, a repeat is an error.
function addAmount(amounts, where, nid, name, unit, raw) {
  if (!UNIT.has(nid)) return;
  checkUnit(where, nid, name, unit);
  if (amounts.has(nid)) throw new Error(`${where}: nutrient ${nid} appears twice`);
  const amount = num(raw);
  if (amount !== null) amounts.set(nid, { amount, name });
}

// Readable portion text: "<amount> <unit>, <modifier>, <description>" from the published parts.
function portionUnit(amount, unitName, extras) {
  const a = amount === null || amount === undefined ? '' : String(amount).trim();
  const tail = [unitName, ...extras].map((s) => (s === null || s === undefined ? '' : String(s).trim())).filter(Boolean);
  return [a, tail.join(', ')].filter(Boolean).join(' ');
}

// raw: { seq, amount (string|number|null), unitName, extras[], grams }. Returns kept portions,
// pushes a note for every skipped one and counts it in stats.skipped.
function buildPortions(raw, source, notes, stats) {
  const out = [];
  const list = raw.map((p, i) => ({ ...p, i })).sort((x, y) => (x.seq - y.seq) || (x.i - y.i));
  for (const p of list) {
    const unit = portionUnit(p.amount, p.unitName, p.extras);
    const grams = num(p.grams);
    const amount = p.amount === null || p.amount === undefined ? null : num(p.amount);
    let why = null;
    if (!portionUnit(null, p.unitName, p.extras)) why = 'no unit'; // a bare number is not a unit
    else if (amount !== null && !(amount > 0)) why = 'amount 0';
    else if (!(grams > 0)) why = 'gram weight 0';
    if (why) {
      stats.skipped[why] = (stats.skipped[why] || 0) + 1;
      notes.push(`portion skipped (${why}): "${unit}" = ${p.grams} g`);
      continue;
    }
    out.push({ unit, grams, source });
  }
  return out;
}

function newStats(db) {
  return { db, foods: 0, rows: 0, kcalBasis: {}, noKcal: 0, noCarbs: 0, negative: {}, foodsWithPortions: 0, portions: 0, skipped: {}, ms: 0 };
}

// amounts: Map<nutrient id, { amount, name }>
function buildRow(meta, rec, stats) {
  const { recordId, name, group, amounts, derivedFrom } = rec;
  const notes = [...(rec.notes || [])];
  const get = (nid) => (amounts.has(nid) ? amounts.get(nid).amount : null);
  const label = (nid) => amounts.get(nid).name;

  let kcal = null;
  let kcalBasis = 'not published';
  for (const nid of KCAL_ORDER) {
    if (get(nid) === null) continue;
    if (kcal === null) { kcal = get(nid); kcalBasis = `fdc:${nid}`; } else notes.push(`kcal: ${kcalBasis} used; fdc:${nid} "${label(nid)}" also published = ${get(nid)} kcal`);
  }
  if (kcal === null) notes.push('kcal: no energy value published (none of fdc:1008, fdc:2048, fdc:2047)');

  const carbsPublished = get(ID.CARBS_DIFF);
  if (carbsPublished === null && get(ID.CARBS_SUM) !== null) {
    notes.push(`carbs: fdc:1005 (by difference) not published; fdc:1050 "${label(ID.CARBS_SUM)}" = ${get(ID.CARBS_SUM)} g is published but not used as total carbohydrate (not defined in the documentation)`);
  }

  let fiber = get(ID.FIBER);
  let fiberMethod = null;
  if (fiber !== null && get(ID.FIBER_AOAC_2011_25) !== null) {
    notes.push(`fiber: fdc:1079 used; fdc:2033 "${label(ID.FIBER_AOAC_2011_25)}" also published = ${get(ID.FIBER_AOAC_2011_25)} g`);
  } else if (fiber === null && get(ID.FIBER_AOAC_2011_25) !== null) {
    fiber = get(ID.FIBER_AOAC_2011_25);
    fiberMethod = 'AOAC 2011.25';
    notes.push(`fiber: fdc:2033 "${label(ID.FIBER_AOAC_2011_25)}" (fdc:1079 not published)`);
  }

  let sugars = get(ID.SUGARS);
  if (sugars === null && get(ID.SUGARS_1063) !== null) {
    sugars = get(ID.SUGARS_1063);
    notes.push(`sugars: fdc:1063 "${label(ID.SUGARS_1063)}" (fdc:2000 not published)`);
  }

  const fat = get(ID.FAT);
  if (fat === null && get(ID.FAT_NLEA) !== null) {
    notes.push(`fat: fdc:1004 "Total lipid (fat)" not published; fdc:1085 "${label(ID.FAT_NLEA)}" = ${get(ID.FAT_NLEA)} g is published but not used (a different definition: fatty acids expressed as triglycerides)`);
  }

  const portions = buildPortions(rec.portions || [], meta.portionSource, notes, stats);

  const per100g = {
    kcal, protein: get(ID.PROTEIN), carbs: carbsPublished, fiber, sugars, fat,
    satFat: get(ID.SATFAT), sodium: get(ID.SODIUM), alcohol: get(ID.ALCOHOL), water: get(ID.WATER),
  };
  // A negative published amount (Foundation has a few negative "carbohydrate, by difference"
  // values) is not a per-100 g amount: the field stays null, never 0. carbsPublished keeps it.
  for (const [k, v] of Object.entries(per100g)) {
    if (v !== null && v < 0) {
      per100g[k] = null;
      stats.negative[k] = (stats.negative[k] || 0) + 1;
      notes.push(`${k}: published value ${v} is negative; per100g.${k} left null (not set to 0)`);
    }
  }

  const row = makeRow({
    db: meta.db, recordId, version: meta.version,
    name: name.trim(), nameHe: null, nameEn: name.trim(), group: group ?? null,
    per100g,
    carbsBasis: 'total', carbsPublished, kcalBasis, fiberMethod,
    derivedFrom: derivedFrom ?? null, edible: null, portions, notes,
  });

  stats.rows++;
  stats.kcalBasis[kcalBasis] = (stats.kcalBasis[kcalBasis] || 0) + 1;
  if (row.per100g.kcal === null) stats.noKcal++;
  if (row.per100g.carbs === null) stats.noCarbs++;
  if (portions.length) stats.foodsWithPortions++;
  stats.portions += portions.length;
  return row;
}

function finish(rows, stats, t0) {
  stats.ms = Date.now() - t0;
  const ids = new Set(rows.map((r) => r.recordId));
  if (ids.size !== rows.length) throw new Error(`${stats.db}: ${rows.length - ids.size} duplicate record id(s)`);
  Object.defineProperty(rows, 'stats', { value: stats, enumerable: false });
  return rows;
}

function readJsonFoods(file, key) {
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!j || !Array.isArray(j[key])) throw new Error(`${file}: top key ${key} missing or not an array`);
  return j[key];
}

function jsonAmounts(where, foodNutrients) {
  const amounts = new Map();
  for (const n of foodNutrients || []) {
    const nu = n.nutrient || {};
    addAmount(amounts, where, Number(nu.id), nu.name, nu.unitName, n.amount);
  }
  return amounts;
}

// ---------- Foundation Foods ----------

function loadFoundation(file = SOURCES['fdc-foundation'].path) {
  const t0 = Date.now();
  const meta = SOURCES['fdc-foundation'];
  const stats = newStats(meta.db);
  const rows = [];
  for (const f of readJsonFoods(file, 'FoundationFoods')) {
    stats.foods++;
    const where = `${meta.db}:${f.fdcId}`;
    const notes = [];
    if (/\(0% moisture\)/i.test(f.description || '')) {
      notes.push('values are on a 0% moisture basis as published (Foundation doc: "presented on a 0% moisture basis rather than as sold")');
    }
    rows.push(buildRow(meta, {
      recordId: String(f.fdcId),
      name: f.description || '',
      group: (f.foodCategory && f.foodCategory.description) || null,
      amounts: jsonAmounts(where, f.foodNutrients),
      derivedFrom: f.ndbNumber !== undefined && f.ndbNumber !== null ? `ndb:${f.ndbNumber}` : null,
      notes,
      portions: (f.foodPortions || []).map((p) => {
        const mu = p.measureUnit || {};
        return {
          seq: Number(p.sequenceNumber) || 0,
          amount: p.amount ?? null,
          unitName: Number(mu.id) === UNDETERMINED_UNIT ? null : mu.name,
          extras: [p.modifier, p.portionDescription],
          grams: p.gramWeight,
        };
      }),
    }, stats));
  }
  return finish(rows, stats, t0);
}

// ---------- SR Legacy ----------

function loadSrLegacy(dir = SOURCES['fdc-sr'].path) {
  const t0 = Date.now();
  const meta = SOURCES['fdc-sr'];
  const stats = newStats(meta.db);
  const csv = (name) => readCsv(path.join(dir, name));

  const nutrients = new Map(csv('nutrient.csv').map((n) => [Number(n.id), n]));
  for (const nid of UNIT.keys()) {
    const n = nutrients.get(nid);
    if (n) checkUnit('fdc-sr nutrient.csv', nid, n.name, n.unit_name);
  }
  const categories = new Map(csv('food_category.csv').map((c) => [c.id, c.description]));
  const ndb = new Map(csv('sr_legacy_food.csv').map((r) => [r.fdc_id, r.NDB_number]));
  const measureUnits = new Map(csv('measure_unit.csv').map((u) => [u.id, u.name]));

  const amountsByFood = new Map();
  for (const r of csv('food_nutrient.csv')) {
    const nid = Number(r.nutrient_id);
    if (!UNIT.has(nid)) continue;
    const n = nutrients.get(nid);
    if (!amountsByFood.has(r.fdc_id)) amountsByFood.set(r.fdc_id, new Map());
    addAmount(amountsByFood.get(r.fdc_id), `${meta.db}:${r.fdc_id}`, nid, n.name, n.unit_name, r.amount);
  }

  const portionsByFood = new Map();
  for (const p of csv('food_portion.csv')) {
    if (!portionsByFood.has(p.fdc_id)) portionsByFood.set(p.fdc_id, []);
    portionsByFood.get(p.fdc_id).push({
      seq: Number(p.seq_num) || 0,
      amount: p.amount,
      unitName: Number(p.measure_unit_id) === UNDETERMINED_UNIT ? null : (measureUnits.get(p.measure_unit_id) || null),
      extras: [p.modifier, p.portion_description],
      grams: p.gram_weight,
    });
  }

  const rows = [];
  for (const f of csv('food.csv')) {
    stats.foods++;
    if (f.data_type !== 'sr_legacy_food') throw new Error(`${meta.db}:${f.fdc_id}: unexpected data_type ${f.data_type}`);
    rows.push(buildRow(meta, {
      recordId: String(f.fdc_id),
      name: f.description,
      group: categories.get(f.food_category_id) || null,
      amounts: amountsByFood.get(f.fdc_id) || new Map(),
      derivedFrom: ndb.get(f.fdc_id) ? `ndb:${ndb.get(f.fdc_id)}` : null,
      portions: portionsByFood.get(f.fdc_id) || [],
    }, stats));
  }
  return finish(rows, stats, t0);
}

// ---------- FNDDS ----------

function loadFndds(file = SOURCES.fndds.path) {
  const t0 = Date.now();
  const meta = SOURCES.fndds;
  const stats = newStats(meta.db);
  const rows = [];
  for (const f of readJsonFoods(file, 'SurveyFoods')) {
    stats.foods++;
    const where = `${meta.db}:${f.fdcId}`;
    const notes = [];
    if (!(f.foodNutrients || []).length) notes.push('no nutrient values published for this food');
    if (f.footnote) notes.push(`source footnote: ${String(f.footnote).trim()}`);
    rows.push(buildRow(meta, {
      recordId: String(f.fdcId),
      name: f.description || '',
      group: (f.wweiaFoodCategory && f.wweiaFoodCategory.wweiaFoodCategoryDescription) || null,
      amounts: jsonAmounts(where, f.foodNutrients),
      derivedFrom: f.foodCode ? `foodCode:${f.foodCode}` : null,
      notes,
      // FNDDS: the amount is part of portionDescription; modifier is the portion code (not text).
      portions: (f.foodPortions || []).map((p) => ({
        seq: Number(p.sequenceNumber) || 0,
        amount: null,
        unitName: p.measureUnit && Number(p.measureUnit.id) !== UNDETERMINED_UNIT ? p.measureUnit.name : null,
        extras: [p.portionDescription],
        grams: p.gramWeight,
      })),
    }, stats));
  }
  return finish(rows, stats, t0);
}

module.exports = { SOURCES, ID, loadFoundation, loadSrLegacy, loadFndds, portionUnit };
