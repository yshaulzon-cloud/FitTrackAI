// The uniform internal row every food-source loader returns (task 2 contract).
// Loaders are pure: (folder of the downloaded source) -> array of rows. They copy values
// EXACTLY as the source publishes them (no rounding, no averaging, no guessing); the only
// transformations allowed are the documented unit/convention conversions listed in `notes`.
//
// {
//   db:        'moh' | 'fdc-foundation' | 'fdc-sr' | 'fndds' | 'bls' | 'cofid' | 'cnf' | 'afcd',
//   recordId:  string,          // the source's own record id, as a string (moh Code, fdc_id, BLS code, ...)
//   version:   string,          // dataset version/date, e.g. '2022-10-26', '2026-10-29', '2018-04', '4.0', '2021'
//   name:      string,          // the record name exactly as published (source language)
//   nameHe:    string | null,   // only when the source itself publishes a Hebrew name
//   nameEn:    string | null,   // only when the source itself publishes an English name
//   group:     string | null,   // the source's own food group/category (label or code), raw
//   per100g: {                  // per 100 g (edible portion). number | null; null = not published, NEVER 0 for unknown
//     kcal, protein, carbs, fiber, sugars, fat, satFat, sodium /* mg */, alcohol, water
//   },
//   carbs convention: per100g.carbs is TOTAL carbohydrate including fibre (as in USDA "by difference").
//   carbsBasis:     'total' | 'available',   // what the source published
//   carbsPublished: number | null,           // the carbohydrate value exactly as published
//   kcalBasis:  string,          // where kcal came from, e.g. 'fdc:1008', 'fdc:2048', 'published kcal', 'kJ/4.184'
//   fiberMethod: string | null,  // e.g. 'AOAC', 'NSP (Englyst)', 'Codex 2009 (AOAC 991.43/2011.25)', or null
//   derivedFrom: string | null,  // provenance code the source declares for this record (moh `makor`, CNF source...), raw
//   edible:     number | null,   // edible fraction 0..1 when the source publishes it
//   portions:   [{ unit: string, grams: number, source: string }],  // household measures the source publishes
//   notes:      string[],        // every conversion applied, in words
// }
//
// Conversion rule for 'available' carbohydrate: carbs = carbsPublished + fiber when fiber is known;
// when fiber is not published, carbs = carbsPublished and notes says so.

const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fiber', 'sugars', 'fat', 'satFat', 'sodium', 'alcohol', 'water'];
const DBS = ['moh', 'fdc-foundation', 'fdc-sr', 'fndds', 'bls', 'cofid', 'cnf', 'afcd'];

// Parses a published number. Empty, '-', 'N', 'NA', 'n/a' -> null. Accepts a decimal comma.
// Trace markers ('Tr', 'tr', 'trace') are NOT handled here: the loader decides and notes it.
function num(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (s === '' || /^(-|—|n|na|n\/a|nd)$/i.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function round(x, d = 4) { // only for derived arithmetic (carbs = available + fibre), to drop float noise
  if (x === null || x === undefined) return x;
  const f = 10 ** d;
  return Math.round(x * f) / f;
}

// Applies the carbohydrate convention and returns { carbs, note }.
function totalCarbs(carbsPublished, fiber, basis) {
  if (carbsPublished === null) return { carbs: null, note: null };
  if (basis === 'total') return { carbs: carbsPublished, note: null };
  if (fiber === null) return { carbs: carbsPublished, note: 'carbs: source publishes available carbohydrate and no fibre value; carbs = available only' };
  return { carbs: round(carbsPublished + fiber), note: 'carbs = available carbohydrate + fibre (total-carbohydrate convention)' };
}

// Validates a row; throws with the record id on any contract violation.
function makeRow(r) {
  const where = `${r && r.db}:${r && r.recordId}`;
  if (!DBS.includes(r.db)) throw new Error(`row ${where}: unknown db`);
  if (typeof r.recordId !== 'string' || !r.recordId) throw new Error(`row ${where}: recordId must be a non-empty string`);
  if (typeof r.version !== 'string' || !r.version) throw new Error(`row ${where}: version missing`);
  if (typeof r.name !== 'string' || !r.name.trim()) throw new Error(`row ${where}: name missing`);
  if (!['total', 'available'].includes(r.carbsBasis)) throw new Error(`row ${where}: carbsBasis must be total|available`);
  for (const k of NUTRIENTS) {
    const v = r.per100g[k];
    if (v === undefined) throw new Error(`row ${where}: per100g.${k} is undefined (use null)`);
    if (v !== null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) throw new Error(`row ${where}: per100g.${k} = ${v}`);
  }
  for (const p of r.portions || []) {
    if (!p.unit || !(p.grams > 0)) throw new Error(`row ${where}: bad portion ${JSON.stringify(p)}`);
  }
  return {
    db: r.db, recordId: r.recordId, version: r.version, name: r.name.trim(),
    nameHe: r.nameHe ?? null, nameEn: r.nameEn ?? null, group: r.group ?? null,
    per100g: Object.fromEntries(NUTRIENTS.map((k) => [k, r.per100g[k]])),
    carbsBasis: r.carbsBasis, carbsPublished: r.carbsPublished ?? null,
    kcalBasis: r.kcalBasis || 'published kcal', fiberMethod: r.fiberMethod ?? null,
    derivedFrom: r.derivedFrom ?? null, edible: r.edible ?? null,
    portions: r.portions || [], notes: r.notes || [],
  };
}

module.exports = { NUTRIENTS, DBS, num, round, totalCarbs, makeRow };
