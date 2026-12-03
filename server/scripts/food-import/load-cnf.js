// Loader: Canadian Nutrient File (CNF) 2026, Health Canada (Open Government Licence – Canada).
// Pure: (folder of the extracted CSV files) -> array of rows in the internal format (lib/row.js).
// Values are copied exactly as published; documented conversions only (see `notes` on each row).
//
// Definitions, from "Canadian nutrient file_users guide 2026.pdf" (guide) and
// "Canadian nutrient file_database structure and file content description 2026.pdf" (structure):
//   - 205 "Carbohydrate, total (by difference)": "The determination of total carbohydrate values by this
//     method of calculation includes total dietary fibre." (guide p.18)  -> carbsBasis 'total'
//   - 208 "Energy (kilocalories)": "Most foods in the CNF use the Atwater general factors [9] to calculate
//     calories." (guide p.18)  -> kcal = 208 as published
//   - "Nutrient values are presented per 100 g of the edible portion of the food." (guide p.10)
//   - Measure_Weight_Conversion "already includes the multiplication by 100" (structure p.5): the value
//     IS the weight of the measure in grams, so grams = Measure_Weight_Conversion as published.
//   - Refuse: "the percent refuse is inedible material" (structure p.18); edible = 1 - total refuse / 100.
//
// USDA provenance (task 2 rule: a record borrowed from USDA is NOT an independent check of USDA):
//   Food_Source.csv: every description starting "Food based on data from USDA" marks a USDA-based food.
//   Nutrient_Source.csv: 0 "No change from USDA", 4 "Nutrient calculated from USDA data",
//   5 "Nutrient imputed from a similar USDA food" are USDA values. Codes that say nothing about origin
//   (1 changed for Canadian regulations, 12 assumed zero, 14 provisional, 16 calculated field,
//   51 recipe, 81 unnamed international database) count as USDA when the food itself is USDA-based.
//   All other codes explicitly name a
//   non-USDA origin (Canadian analysis, other databases, labels, literature...), except in a food with
//   Food_Source 0 "Food based on data from USDA: No changes", where every value counts as USDA.
//   derivedFrom marks each value: `<code>:usda` (code names USDA) or `<code>:usda-food` (via the food).
const path = require('path');
const { readCsv } = require('./lib/csv');
const { num, round, totalCarbs, makeRow } = require('./lib/row');
const { sourceDir } = require('./lib/sources');

const SOURCE = {
  db: 'cnf',
  version: '2026',
  name: 'Canadian Nutrient File 2026',
  publisher: 'Health Canada',
  licence: 'Open Government Licence – Canada',
  dir: ['cnf', '2026', 'extracted'],
  docs: [
    'Canadian nutrient file_users guide 2026.pdf',
    'Canadian nutrient file_database structure and file content description 2026.pdf',
  ],
};

// Nutrient_Code -> internal field (verified against Nutrient_Name.csv; units: g, kcal, sodium mg).
const CODES = {
  kcal: '208', protein: '203', carbs: '205', fiber: '291', sugars: '269',
  fat: '204', satFat: '606', sodium: '307', alcohol: '221', water: '255',
};
const PROVENANCE_KEYS = ['kcal', 'protein', 'fat', 'carbs', 'fiber'];   // listed in derivedFrom
const USDA_CHECK_KEYS = ['kcal', 'protein', 'fat', 'carbs'];            // energy + macronutrients

const USDA_NUTRIENT_SOURCES = new Set(['0', '4', '5']);
// 81 "International database" does not say which one, so it is not listed here (ambiguous, like 1/12/14/16/51).
const NON_USDA_NUTRIENT_SOURCES = new Set(['2', '3', '6', '7', '8', '9', '10', '15', '17', '50', '82', '83']);
const USER_DEFINED_MEASURE_TYPE = '6';  // Measure_Type.csv: 3 Refuse, 6 User-defined, 9 Yield
const REFUSE_MEASURE_TYPE = '3';

function readUtf8Csv(file) {
  const rows = readCsv(file, { encoding: 'utf-8' });
  for (const r of rows) {
    for (const v of Object.values(r)) {
      if (v.includes(String.fromCharCode(0xfffd))) throw new Error(`cnf: ${path.basename(file)} is not valid UTF-8 (found U+FFFD)`);
    }
  }
  return rows;
}

function requireCols(rows, cols, file) {
  const have = rows.length ? Object.keys(rows[0]) : [];
  for (const c of cols) if (!have.includes(c)) throw new Error(`cnf: ${file} has no column ${c}`);
}

function load(dir = sourceDir(...SOURCE.dir)) {
  const f = (name) => path.join(dir, name);

  const foods = readUtf8Csv(f('Food_Name.csv'));
  requireCols(foods, ['Food_Code', 'Food_Description_EN', 'Food_Source_Code', 'USDA_NDB_Code', 'CNF_Food_Group_Code'], 'Food_Name.csv');
  const groups = new Map(readUtf8Csv(f('CNF_Food_Group.csv')).map((g) => [g.CNF_Food_Group_Code, g.CNF_Food_Group_Description_EN]));
  const foodSources = readUtf8Csv(f('Food_Source.csv'));
  const usdaFoodSources = new Set(foodSources
    .filter((s) => /^Food based on data from USDA/.test(s.Food_Source_Description_EN))
    .map((s) => s.Food_Source_Code));
  // "Food based on data from USDA: No changes" (code 0): the whole profile is declared unchanged USDA,
  // so it wins over a contradicting per-value code (2 foods in 2026 carry non-USDA value codes).
  const usdaUnchangedSources = new Set(foodSources
    .filter((s) => /^Food based on data from USDA: No changes/.test(s.Food_Source_Description_EN))
    .map((s) => s.Food_Source_Code));

  // Guard: the hard-coded nutrient-source decoding must still match the published descriptions.
  for (const s of readUtf8Csv(f('Nutrient_Source.csv'))) {
    const usda = /\bUSDA\b/.test(s.Nutrient_Source_Description_EN) && !/other than USDA/.test(s.Nutrient_Source_Description_EN);
    if (usda !== USDA_NUTRIENT_SOURCES.has(s.Nutrient_Source_Code)) {
      throw new Error(`cnf: Nutrient_Source ${s.Nutrient_Source_Code} "${s.Nutrient_Source_Description_EN}" does not match the USDA decoding`);
    }
  }

  const wanted = new Map(Object.entries(CODES).map(([k, c]) => [c, k]));
  const amounts = new Map(); // Food_Code -> { key: { value, src } }
  for (const a of readCsv(f('Nutrient_Amount.csv'))) {
    const key = wanted.get(a.Nutrient_Code);
    if (!key) continue;
    let m = amounts.get(a.Food_Code);
    if (!m) amounts.set(a.Food_Code, (m = {}));
    if (m[key]) throw new Error(`cnf: duplicate nutrient ${a.Nutrient_Code} for food ${a.Food_Code}`);
    m[key] = { value: num(a.Nutrient_Amount), src: a.Nutrient_Source_Code.trim() };
  }

  const measureNames = new Map(readUtf8Csv(f('Measure_Name.csv')).map((m) => [m.Measure_Code, m.Measure_Description_and_Unit_EN]));
  const totalRefuseCode = [...measureNames].find(([, n]) => n === 'total refuse');
  if (!totalRefuseCode) throw new Error('cnf: Measure_Name.csv has no "total refuse" measure');
  const portions = new Map();
  const refuse = new Map();
  const missingMeasure = new Map();
  for (const w of readCsv(f('Measure_Weight_Conversion.csv'))) {
    if (w.Measure_Type_Code === REFUSE_MEASURE_TYPE && w.Measure_Code === totalRefuseCode[0]) {
      refuse.set(w.Food_Code, num(w.Measure_Weight_Conversion));
    } else if (w.Measure_Type_Code === USER_DEFINED_MEASURE_TYPE) {
      const unit = measureNames.get(w.Measure_Code);
      if (!unit) { missingMeasure.set(w.Food_Code, [...(missingMeasure.get(w.Food_Code) || []), w.Measure_Code]); continue; }
      const grams = num(w.Measure_Weight_Conversion);
      if (!(grams > 0)) continue;
      if (!portions.has(w.Food_Code)) portions.set(w.Food_Code, []);
      portions.get(w.Food_Code).push({ unit, grams, source: 'cnf:measure_weight_conversion' });
    }
  }

  return foods.map((food) => {
    const id = food.Food_Code;
    const m = amounts.get(id) || {};
    const val = (k) => (m[k] ? m[k].value : null);
    const usdaFood = usdaFoodSources.has(food.Food_Source_Code);
    const usdaUnchanged = usdaUnchangedSources.has(food.Food_Source_Code);
    const usdaValue = (k) => {
      if (!m[k] || m[k].value === null) return null;
      if (USDA_NUTRIENT_SOURCES.has(m[k].src)) return 'usda';
      if (usdaUnchanged || (usdaFood && !NON_USDA_NUTRIENT_SOURCES.has(m[k].src))) return 'usda-food';
      return null;
    };
    const prov = PROVENANCE_KEYS.map((k) => {
      if (!m[k] || m[k].value === null) return `${k}=-`;
      const u = usdaValue(k);
      return `${k}=${m[k].src}${u ? `:${u}` : ''}`;
    });
    const ndb = food.USDA_NDB_Code.trim();
    const derivedFrom = [`food_source=${food.Food_Source_Code}${usdaFood ? ':usda' : ''}`, `ndb=${ndb || '-'}`, ...prov].join(' ');

    const notes = [];
    const carbsPublished = val('carbs');
    const fiber = val('fiber');
    const { carbs } = totalCarbs(carbsPublished, fiber, 'total');

    let edible = null;
    const ref = refuse.get(id);
    if (ref !== undefined && ref !== null) {
      if (ref < 0 || ref > 100) throw new Error(`cnf: food ${id} total refuse ${ref} outside 0..100`);
      edible = round((100 - ref) / 100, 6); // round() only drops float noise (refuse has few decimals)
      notes.push(`edible = 1 - total refuse ${ref}% / 100 (Measure_Weight_Conversion, measure "total refuse")`);
    }
    if (missingMeasure.has(id)) notes.push(`portions: measure code(s) ${missingMeasure.get(id).join(', ')} have no name in Measure_Name.csv; skipped`);

    return makeRow({
      db: SOURCE.db,
      recordId: String(id),
      version: SOURCE.version,
      name: food.Food_Description_EN,
      nameHe: null,
      nameEn: food.Food_Description_EN,
      group: groups.get(food.CNF_Food_Group_Code) ?? (food.CNF_Food_Group_Code || null),
      per100g: {
        kcal: val('kcal'), protein: val('protein'), carbs, fiber, sugars: val('sugars'),
        fat: val('fat'), satFat: val('satFat'), sodium: val('sodium'), alcohol: val('alcohol'), water: val('water'),
      },
      carbsBasis: 'total',
      carbsPublished,
      kcalBasis: 'cnf:208',
      fiberMethod: 'total dietary fibre (TDF); method not specified per value (AOAC or other validated procedures)',
      derivedFrom,
      edible,
      portions: portions.get(id) || [],
      notes,
    });
  });
}

// The per-nutrient USDA markers written into derivedFrom by load(), e.g. ['kcal', 'protein', 'fat', 'carbs'].
function usdaDerivedNutrients(row) {
  if (!row || row.db !== 'cnf' || !row.derivedFrom) return [];
  return [...row.derivedFrom.matchAll(/\b(kcal|protein|fat|carbs|fiber)=\d+:usda/g)].map((x) => x[1]);
}

// True when the row's energy or a macronutrient (protein, fat, carbohydrate) value is declared as
// coming from USDA, so it cannot serve as an independent check of a USDA value.
function isUsdaDerived(row) {
  return usdaDerivedNutrients(row).some((k) => USDA_CHECK_KEYS.includes(k));
}

module.exports = { SOURCE, CODES, load, isUsdaDerived, usdaDerivedNutrients };
