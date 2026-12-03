// Integrity rules for the food database (server/data/foods/foods.json).
// One module, used by the build (scripts/food-import/build.js, which refuses to write a broken
// file), by the one-off legacy migration, and by utils/foodDbIntegrity.test.js (which re-checks
// the committed foods.json without the source files). Pure functions, no I/O.
//
// A food that fails a rule breaks the build, except when the food is a LEGACY entry (values that
// predate the official-source rebuild, `legacy: true`) and carries a waiver naming that rule with a
// reason. Waivers are allowed on legacy entries only, and a waiver whose rule passes is itself an
// error (stale), so they cannot pile up. See docs/food-sources.md §10.
const { tokenize } = require('../../utils/foodText');

const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fiber', 'sugars', 'fat', 'satFat', 'sodium', 'alcohol'];
const CONFIDENCE = ['cross-checked', 'single-source', 'derived', 'label', 'unverified'];
const STATES = ['raw', 'cooked', 'dry', 'fried', 'baked', 'prepared'];

// Thresholds (task 4). Atwater: 4 kcal/g protein and available carbohydrate, 2 kcal/g fibre,
// 9 kcal/g fat, 7 kcal/g alcohol; carbohydrate is total incl. fibre, so available = carbs - fibre.
// The 4 kcal floor keeps near-zero foods (tea, water, spices) from failing on rounding alone.
const LIMITS = { macroSum: 100.5, kcalMax: 902, atwaterPct: 0.15, atwaterFloorKcal: 4 };

// Cross-check rule (task 4): kcal within 10% (within 3 kcal when the reference is <= 5 kcal),
// every macro within max(2 g, 20%).
const CHECK = { kcalPct: 0.10, kcalFloorRef: 5, kcalFloorAbs: 3, macroAbs: 2, macroPct: 0.20 };

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function atwaterOf(v) {
  if (![v.protein, v.carbs, v.fat].every(isNum)) return null;
  const fb = isNum(v.fiber) ? v.fiber : 0;
  const alc = isNum(v.alcohol) ? v.alcohol : 0;
  return 4 * v.protein + 4 * (v.carbs - fb) + 2 * fb + 9 * v.fat + 7 * alc;
}

// Rules for one food. Returns [{ rule, message }] (empty = passes).
function foodFailures(food) {
  const out = [];
  const add = (rule, message) => out.push({ rule, message });
  const v = food.per100g || {};
  for (const k of NUTRIENTS) {
    if (!(k in v)) add('schema', `per100g.${k} missing (use null for unknown)`);
    else if (v[k] !== null && !isNum(v[k])) add('number', `per100g.${k} is ${v[k]}`);
    else if (isNum(v[k]) && v[k] < 0) add('number', `per100g.${k} is negative (${v[k]})`);
  }
  if (!food.source && food.confidence !== 'unverified') add('source', 'no source, and not marked unverified');
  if (food.confidence === 'unverified' && !(food.unverifiedReason || '').trim()) add('source', 'unverified without unverifiedReason');
  if (!CONFIDENCE.includes(food.confidence)) add('schema', `confidence "${food.confidence}"`);
  if (food.state !== null && food.state !== undefined && !STATES.includes(food.state)) add('schema', `state "${food.state}"`);
  if (isNum(v.fiber) && isNum(v.carbs) && v.fiber > v.carbs) add('fiber', `fibre ${v.fiber} > carbs ${v.carbs}`);
  if (isNum(v.sugars) && isNum(v.carbs) && v.sugars > v.carbs && !(food.sugarsNote || '').trim()) add('sugars', `sugars ${v.sugars} > carbs ${v.carbs}`);
  if (isNum(v.satFat) && isNum(v.fat) && v.satFat > v.fat) add('satFat', `saturated fat ${v.satFat} > fat ${v.fat}`);
  const sum = [v.protein, v.carbs, v.fat, v.alcohol].filter(isNum).reduce((a, b) => a + b, 0);
  if (sum > LIMITS.macroSum) add('macroSum', `protein+carbs+fat+alcohol = ${Math.round(sum * 10) / 10} g > ${LIMITS.macroSum}`);
  if (isNum(v.kcal) && v.kcal > LIMITS.kcalMax) add('kcalMax', `${v.kcal} kcal > ${LIMITS.kcalMax}`);
  const names = food.names || {};
  if (!food.tail && (!names.he || !names.he.length)) add('names', 'no Hebrew name');
  if (!food.tail && (!names.en || !names.en.length)) add('names', 'no English name');
  const calc = atwaterOf(v);
  if (isNum(v.kcal) && calc !== null && !(food.atwaterNote || '').trim()) {
    const diff = Math.abs(v.kcal - calc);
    if (diff > LIMITS.atwaterPct * calc && diff > LIMITS.atwaterFloorKcal) {
      add('atwater', `kcal ${v.kcal} vs ${Math.round(calc)} from 4/4/9 (fibre 2, alcohol 7)`);
    }
  }
  return out;
}

// Rules across foods: unique ids, and no name (as the engine normalises it) on two foods.
function globalFailures(foods) {
  const out = [];
  const ids = new Map();
  const names = new Map();
  for (const f of foods) {
    if (ids.has(f.id)) out.push({ id: f.id, rule: 'id', message: `duplicate id ${f.id}` });
    ids.set(f.id, true);
    for (const n of [...((f.names || {}).he || []), ...((f.names || {}).en || [])]) {
      const key = tokenize(n).join(' ');
      if (!key) continue;
      if (names.has(key) && names.get(key) !== f.id) out.push({ id: f.id, rule: 'duplicateName', message: `"${n}" also names ${names.get(key)}` });
      else names.set(key, f.id);
    }
  }
  return out;
}

// Applies waivers. Returns { errors, waived } where errors break the build.
function evaluate(foods) {
  const errors = [];
  const waived = [];
  for (const f of foods) {
    const fails = foodFailures(f);
    const waivers = f.waivers || [];
    if (waivers.length && !f.legacy) errors.push({ id: f.id, rule: 'waiver', message: 'waivers are allowed on legacy entries only' });
    for (const w of waivers) {
      if (!w.rule || !(w.reason || '').trim()) errors.push({ id: f.id, rule: 'waiver', message: `waiver without rule or reason: ${JSON.stringify(w)}` });
      else if (!fails.some((x) => x.rule === w.rule)) errors.push({ id: f.id, rule: 'waiver', message: `stale waiver: rule "${w.rule}" passes now, remove it` });
    }
    for (const x of fails) {
      if (f.legacy && waivers.some((w) => w.rule === x.rule)) waived.push({ id: f.id, ...x });
      else errors.push({ id: f.id, ...x });
    }
  }
  for (const x of globalFailures(foods)) errors.push(x);
  return { errors, waived };
}

// Compares a food's values with a reference record (cross-check). Returns diffs and pass/fail.
function compare(values, ref) {
  const pct = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);
  const diffPct = { kcal: pct(values.kcal, ref.kcal), protein: pct(values.protein, ref.protein), carbs: pct(values.carbs, ref.carbs), fat: pct(values.fat, ref.fat), fiber: pct(values.fiber, ref.fiber) };
  const fails = [];
  if (isNum(values.kcal) && isNum(ref.kcal)) {
    const d = Math.abs(values.kcal - ref.kcal);
    const ok = ref.kcal <= CHECK.kcalFloorRef ? d <= CHECK.kcalFloorAbs : d <= CHECK.kcalPct * ref.kcal;
    if (!ok) fails.push('kcal');
  }
  for (const k of ['protein', 'carbs', 'fat']) {
    if (isNum(values[k]) && isNum(ref[k]) && Math.abs(values[k] - ref[k]) > Math.max(CHECK.macroAbs, CHECK.macroPct * ref[k])) fails.push(k);
  }
  return { diffPct, fails, pass: fails.length === 0 };
}

module.exports = { NUTRIENTS, CONFIDENCE, STATES, LIMITS, CHECK, atwaterOf, foodFailures, globalFailures, evaluate, compare };
