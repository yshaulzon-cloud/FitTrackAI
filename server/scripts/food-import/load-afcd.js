// Loader: Australian Food Composition Database (AFCD) Release 3, Food Standards Australia New Zealand
// (CC BY 4.0). Pure: (folder of the downloaded xlsx files) -> array of rows in the internal format
// (lib/row.js). Values are copied exactly as published; documented conversions only (`notes`).
//
// Definitions (AFCD_Release_3_-_Nutrient_details.xlsx = "Nutrient details"; About = AFCD_Release_3_About.pdf):
//   - Energy: AFCD publishes kJ only. The core energy component is "Energy, with dietary fibre"
//     (Nutrient details, sheet "Core nutrients"; INFOODS tag ENERC, sheet "Proximates"), equated as
//     "protein*17 + sugars*16 + other available carbohydrate (...)*17 + fat*37 + dietary fibre*8 +
//     alcohol*29 + sorbitol/mannitol/glycerol*16 + ...". kcal = that kJ / 4.184 (unit conversion only).
//   - Carbohydrate: "Available carbohydrate, with sugar alcohols" = sugars + starch + other available
//     carbohydrates + sorbitol + mannitol + glycerol: the carbohydrate set that the energy equation above
//     counts. carbsBasis 'available'; per100g.carbs = available + "Total dietary fibre" (lib totalCarbs).
//   - Fibre: "largely ... AOAC 985.29 ... If another method of analysis has been used, this is
//     identified in the sampling details section." (Nutrient details, "Proximates", Dietary fibre).
//   - Units: "per 100 g of the analysed/edible portion" (Nutrient details, "Contents").
//   - Edible: Food details "Analysed portion" ("the portion of the food that is typically eaten"),
//     published as a percentage, e.g. "87% (yolk & white)" -> edible 0.87.
//   - "<LOR" results "are reported as zero" (About, PDF page 4 / printed page 3).
//   - No household measures are published in these files (About PDF page 6: measures live in
//     AUSNUT 2023), so portions = [].
//
// USDA provenance (task 2 rule: a value borrowed from USDA is NOT an independent check of USDA):
// AFCD declares sources in free text ("Sampling details", Food details). Each sentence naming USDA is
// classified: 'profile' = "The majority of nutrient data were borrowed/imputed from USDA ...";
// 'macros' = the sentence's subject lists an energy-yielding component (protein, fat, carbohydrate,
// sugars, starch, fibre, alcohol, "proximates", "remaining nutrient data"); 'other' = only vitamins,
// minerals, fatty acids, tryptophan, ash, moisture... Recipe foods (Recipes file): when ingredients that
// are themselves USDA-derived supply more than half of the recipe's ingredient energy (grams x published
// kJ/100 g, recursively), the row is `usda:recipe-majority=<keys> (<share>)` and counts as USDA-derived
// (e.g. mackerel grilled from borrowed raw mackerel); a pinch of a borrowed spice gives
// `usda:recipe-minor=...` and does not. Retention and weight-change factors do not enter the share.
const path = require('path');
const { readXlsx } = require('./lib/xlsx');
const { num, round, totalCarbs, makeRow } = require('./lib/row');
const { sourceDir } = require('./lib/sources');

const SOURCE = {
  db: 'afcd',
  version: 'Release 3',
  name: 'Australian Food Composition Database – Release 3',
  publisher: 'Food Standards Australia New Zealand',
  licence: 'CC BY 4.0',
  dir: ['afcd', 'release-3'],
  docs: ['about/AFCD_Release_3_About.pdf', 'nutrient-details/AFCD_Release_3_-_Nutrient_details.xlsx'],
  notes: [
    'Analytical results below the limit of reporting are published as 0 (About, PDF p.4).',
    'kcal is not published: kcal = "Energy with dietary fibre, equated (kJ)" / 4.184, unrounded.',
  ],
};

const FILES = {
  details: { file: path.join('food-details', 'AFCD_Release_3_-_Food_Details.xlsx'), sheet: 'Food details' },
  profiles: { file: path.join('nutrient-profiles', 'AFCD_Release_3_-_Nutrient_profiles.xlsx'), sheet: 'All solids & liquids per 100 g' },
  recipes: { file: path.join('recipes', 'AFCD_Release_3_-_Recipes.xlsx'), sheet: 'AFCD - Release 3' },
};

// Internal field -> AFCD column header (whitespace-normalised). Units as in the header; sodium is mg.
const COLS = {
  kJ: 'Energy with dietary fibre, equated (kJ)',
  protein: 'Protein (g)',
  fat: 'Fat, total (g)',
  fiber: 'Total dietary fibre (g)',
  carbsAvailable: 'Available carbohydrate, with sugar alcohols (g)',
  sugars: 'Total sugars (g)',
  satFat: 'Total saturated fatty acids, equated (g)',
  sodium: 'Sodium (Na) (mg)',
  alcohol: 'Alcohol (g)',
  water: 'Moisture (water) (g)',
};
const KJ_PER_KCAL = 4.184;
const KCAL_BASIS = `afcd:${COLS.kJ} kJ/${KJ_PER_KCAL}`;
const FIBER_METHOD = 'AOAC 985.29 (largely; other methods are named in Sampling details)';

const norm = (h) => String(h ?? '').replace(/\s+/g, ' ').trim();

// Reads one sheet as { col: Map(header -> index), rows: [...] } starting at the "Public Food Key" header row.
function table(dir, { file, sheet }) {
  const full = path.join(dir, file);
  const found = readXlsx(full, { sheets: [sheet] });
  if (!found.length) throw new Error(`afcd: sheet "${sheet}" not found in ${file}`);
  const all = found[0].rows;
  const h = all.findIndex((r) => norm(r[0]) === 'Public Food Key');
  if (h < 0) throw new Error(`afcd: no "Public Food Key" header row in ${file}`);
  const col = new Map(all[h].map((v, i) => [norm(v), i]));
  return { col, rows: all.slice(h + 1).filter((r) => r[0] !== null && r[0] !== undefined && norm(r[0]) !== '') };
}

function need(col, name, file) {
  if (!col.has(name)) throw new Error(`afcd: column "${name}" missing in ${file}`);
  return col.get(name);
}

// A nutrient cell: numbers pass through untouched; a non-empty string that is not a number is an error
// (never silently null and never guessed).
function cell(v, where) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = num(v);
  if (n === null && String(v).trim() !== '') throw new Error(`afcd: unexpected value "${v}" at ${where}`);
  return n;
}

const USDA_RE = /\bUSDA\b|United States Department of Agriculture/;
const PROFILE_RE = /\bmajority of (?:the )?nutrient data (?:were|was|is|are) (?:borrowed|imputed|derived|taken|sourced) from (?:the )?USDA\b/i;
const MACRO_RE = /\b(?:proximates?|protein|fat|carbohydrates?|sugars?|starch|fibre|fiber|energy|alcohol|ethanol|fructose|glucose|sucrose|lactose|maltose|galactose|maltotriose|dextrins?|maltodextrins?|glycogen|oligosaccharides|raffinose|stachyose|sorbitol|mannitol|glycerol|nutrient data)\b/i;

function subjectOf(sentence) {
  const m = /^(.*?)\b(?:were|was|is|are|have been|has been)\b/i.exec(sentence);
  return (m ? m[1] : sentence)
    .replace(/proximates\s*\(([^)]*)\)/gi, ' $1 ')           // "Proximates (moisture, ash)" -> its list
    .replace(/\b(?:individual |total |some )?(?:saturated |monounsaturated |polyunsaturated )?(?:trans )?fatty acids?\b/gi, ' ')
    .replace(/\b(?:total )?trans fats?\b/gi, ' ');
}

// 'profile' | 'macros' | 'other' | null, from the free-text Sampling details.
function usdaScope(text) {
  const sentences = norm(text).split(/(?<=\.)\s+(?=[A-Z(])/).filter((s) => USDA_RE.test(s));
  if (!sentences.length) return null;
  if (sentences.some((s) => PROFILE_RE.test(s))) return 'profile';
  if (sentences.some((s) => MACRO_RE.test(subjectOf(s)))) return 'macros';
  return 'other';
}

function load(dir = sourceDir(...SOURCE.dir)) {
  const details = table(dir, FILES.details);
  const profiles = table(dir, FILES.profiles);
  const recipes = table(dir, FILES.recipes);

  const D = {
    key: need(details.col, 'Public Food Key', FILES.details.file),
    cls: need(details.col, 'Classification', FILES.details.file),
    der: need(details.col, 'Derivation', FILES.details.file),
    name: need(details.col, 'Food Name', FILES.details.file),
    sampling: need(details.col, 'Sampling Details', FILES.details.file),
    portion: need(details.col, 'Analysed Portion', FILES.details.file),
  };
  const P = Object.fromEntries(Object.entries(COLS).map(([k, h]) => [k, need(profiles.col, h, FILES.profiles.file)]));
  const PKEY = need(profiles.col, 'Public Food Key', FILES.profiles.file);
  const PCLS = need(profiles.col, 'Classification', FILES.profiles.file);
  const PDER = need(profiles.col, 'Derivation', FILES.profiles.file);
  const PNAME = need(profiles.col, 'Food Name', FILES.profiles.file);
  const RKEY = need(recipes.col, 'Public Food Key', FILES.recipes.file);
  const RING = need(recipes.col, 'Ingredient Public Food Key', FILES.recipes.file);
  const RGRAMS = need(recipes.col, 'Ingredient Weight (g)', FILES.recipes.file);

  const profileByKey = new Map();
  for (const r of profiles.rows) {
    const k = norm(r[PKEY]);
    if (profileByKey.has(k)) throw new Error(`afcd: duplicate profile ${k}`);
    profileByKey.set(k, r);
  }
  const detailKeys = new Set(details.rows.map((r) => norm(r[D.key])));
  for (const k of profileByKey.keys()) if (!detailKeys.has(k)) throw new Error(`afcd: profile ${k} has no Food details row`);

  const ingredients = new Map(); // recipe key -> [{ ing, grams }]
  for (const r of recipes.rows) {
    const k = norm(r[RKEY]);
    if (!ingredients.has(k)) ingredients.set(k, []);
    if (r[RING] !== null) ingredients.get(k).push({ ing: norm(r[RING]), grams: cell(r[RGRAMS], `recipe ${k}/Ingredient Weight (g)`) });
  }

  const scope = new Map(details.rows.map((r) => [norm(r[D.key]), usdaScope(r[D.sampling])]));
  const directUsda = (k) => ['profile', 'macros'].includes(scope.get(k));
  const kJOf = (k) => { const p = profileByKey.get(k); return p ? cell(p[P.kJ], `${k}/${COLS.kJ}`) : null; };
  // Recipe provenance: which ingredients are USDA-derived (directly, or as a USDA-majority recipe) and
  // what share of the recipe's ingredient energy (sum of grams x published kJ/100 g) they supply.
  // Used only to classify provenance; no nutrient value is recomputed.
  const recipeMemo = new Map();
  const recipeUsda = (key, stack = new Set()) => {
    if (recipeMemo.has(key)) return recipeMemo.get(key);
    if (!ingredients.has(key) || stack.has(key)) return null;
    stack.add(key);
    let total = 0;
    let usda = 0;
    const keys = [];
    for (const { ing, grams } of ingredients.get(key)) {
      const e = (grams ?? 0) * (kJOf(ing) ?? 0);
      total += e;
      if (directUsda(ing) || (recipeUsda(ing, stack) || {}).majority) { usda += e; keys.push(ing); }
    }
    stack.delete(key);
    const res = keys.length
      ? { keys: [...new Set(keys)], share: total > 0 ? usda / total : null, majority: total > 0 && usda / total > 0.5 }
      : null;
    recipeMemo.set(key, res);
    return res;
  };

  const seenKeys = new Set();
  return details.rows.map((d) => {
    const key = norm(d[D.key]);
    if (seenKeys.has(key)) throw new Error(`afcd: duplicate food ${key}`);
    seenKeys.add(key);
    const p = profileByKey.get(key);
    if (!p) throw new Error(`afcd: food ${key} has no nutrient profile`);
    const v = (k) => cell(p[P[k]], `${key}/${COLS[k]}`);
    const notes = [];

    const kJ = v('kJ');
    const kcal = kJ === null ? null : kJ / KJ_PER_KCAL;
    if (kcal !== null) notes.push(`kcal = "${COLS.kJ}" ${kJ} kJ / ${KJ_PER_KCAL} (unit conversion; AFCD publishes energy in kJ only)`);

    const fiber = v('fiber');
    const carbsPublished = v('carbsAvailable');
    const tc = totalCarbs(carbsPublished, fiber, 'available');
    if (tc.note) notes.push(tc.note);

    let edible = null;
    const portionText = d[D.portion] === null ? null : norm(d[D.portion]);
    const pm = portionText && /^(\d+(?:\.\d+)?)\s*%/.exec(portionText);
    if (pm) {
      edible = round(Number(pm[1]) / 100, 6); // round() only drops float noise
      notes.push(`edible = Analysed Portion "${portionText}" / 100`);
    } else if (portionText) notes.push(`edible: Analysed Portion "${portionText}" has no leading percentage; edible = null`);

    const derivation = norm(d[D.der]);
    const classification = norm(d[D.cls]);
    if (norm(p[PDER]) !== derivation) notes.push(`Nutrient profiles file gives Derivation "${norm(p[PDER])}" (Food details: "${derivation}")`);
    if (norm(p[PCLS]) !== classification) notes.push(`Nutrient profiles file gives Classification "${norm(p[PCLS])}" (Food details: "${classification}")`);
    if (norm(p[PNAME]) !== norm(d[D.name])) notes.push(`Nutrient profiles file gives Food Name "${norm(p[PNAME])}"`);

    const parts = [`derivation=${derivation}`];
    if (ingredients.has(key)) parts.push('recipe');
    if (scope.get(key)) parts.push(`usda:${scope.get(key)}`);
    const via = recipeUsda(key);
    if (via) {
      const share = via.share === null ? 'no ingredient energy' : `${Math.round(via.share * 1000) / 10}% of ingredient energy`;
      parts.push(`usda:recipe-${via.majority ? 'majority' : 'minor'}=${via.keys.join(',')} (${share})`);
    }

    const name = norm(d[D.name]);
    return makeRow({
      db: SOURCE.db,
      recordId: key,
      version: SOURCE.version,
      name,
      nameHe: null,
      nameEn: name,
      group: classification || null,
      per100g: {
        kcal, protein: v('protein'), carbs: tc.carbs, fiber, sugars: v('sugars'),
        fat: v('fat'), satFat: v('satFat'), sodium: v('sodium'), alcohol: v('alcohol'), water: v('water'),
      },
      carbsBasis: 'available',
      carbsPublished,
      kcalBasis: KCAL_BASIS,
      fiberMethod: FIBER_METHOD,
      derivedFrom: parts.join('; '),
      edible,
      portions: [],
      notes,
    });
  });
}

// True when the row's energy or macronutrient values are declared as borrowed from USDA: the whole
// profile, an energy-yielding component, or (for recipes) USDA-derived ingredients supplying more than
// half of the ingredient energy ("recipe-majority"; "recipe-minor" rows are not flagged).
function isUsdaDerived(row) {
  if (!row || row.db !== 'afcd' || !row.derivedFrom) return false;
  return /\busda:(?:profile|macros|recipe-majority=)/.test(row.derivedFrom);
}

module.exports = { SOURCE, COLS, load, isUsdaDerived, usdaScope };
