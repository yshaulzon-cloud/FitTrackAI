// Picking a food from the search list: choose how much, see what it is worth and how
// much of today's target it takes, then log exactly those numbers. Pure helpers (no
// React). A food from GET /nutrition/search is
//   { name, nameHe, nameEn, cal, p, c, f, fb, serving }   — values per 100 g,
// `serving` = grams of one natural portion (an egg, a pita) or null when unknown.

import { foodName } from './mealLine.mjs';

export const MIN_GRAMS = 1;
export const MAX_GRAMS = 2000;

// The amount the picker opens with: one serving when the portions table knows it, else 100 g.
export const defaultGrams = (food) => (food && food.serving > 0 ? Math.round(food.serving) : 100);

// What the user typed → whole grams, or null when it is not a usable amount.
export function parseGrams(text) {
  const s = String(text ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < MIN_GRAMS || n > MAX_GRAMS) return null;
  return Math.round(n);
}

// The food at a given weight.
export function portionNumbers(food, grams) {
  const g = Math.round(grams);
  const k = g / 100;
  return {
    grams: g,
    calories: Math.round(food.cal * k),
    protein: Math.round(food.p * k),
    carbs: Math.round(food.c * k),
    fat: Math.round(food.f * k),
    fiber: Math.round((food.fb || 0) * k),
  };
}

// value as a percent of a target; null when there is no usable target (never divides by 0).
export function shareOfTarget(value, target) {
  const v = Number(value);
  const t = Number(target);
  if (!(t > 0) || !Number.isFinite(v)) return null;
  return Math.round((v / t) * 100);
}

// The POST /nutrition/log body for this pick. The numbers are the ones the user saw
// in the picker, so what is saved is exactly what was on screen. `loc` = { tr, isHe };
// the name is the one the search showed (food.name is already in the language that was asked for).
export function pickPayload(food, grams, { tr, isHe }) {
  const n = portionNumbers(food, grams);
  const name = foodName(food, isHe);
  return {
    description: tr('measure.gramsOfFood', { grams: n.grams, name }),
    nutrition: {
      calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber,
      englishName: food.nameEn || null,
      source: 'database',
    },
  };
}

// ── suggestions while typing ─────────────────────────────────────────────────
// The list under the search box is short on purpose: GET /nutrition/search?strong=1 already keeps
// only strong matches (a name that starts with what was typed, or has a word that does) with the
// curated foods first. This cap is the same number again, so an older server that ignores the
// flag cannot make the list long.
export const SUGGESTION_LIMIT = 5;
export const capSuggestions = (results) => (Array.isArray(results) ? results.slice(0, SUGGESTION_LIMIT) : []);

// ── household measures ───────────────────────────────────────────────────────
// `food.units` (from the portions table) = grams of one { unit, slice, tbsp, tsp, cup }, only the ones
// that are known; `food.serving` = grams of one natural portion. They become chips in the amount
// picker: "1 unit · 50 g". Specific measures first; the generic "serving" only when it is not the
// same weight as one of them (a cup of rice IS the serving of rice — show "cup").
const UNIT_ORDER = ['unit', 'slice', 'cup', 'tbsp', 'tsp'];
const UNIT_LABEL_KEY = {
  unit: 'measure.unit',
  slice: 'measure.slice',
  cup: 'measure.cup',
  tbsp: 'measure.tbsp',
  tsp: 'measure.tsp',
  serving: 'measure.serving',
};
// How much one tap on − / + changes the count of that measure.
const UNIT_STEP = { unit: 1, slice: 1, serving: 1, cup: 0.5, tbsp: 0.5, tsp: 0.5 };

export function unitChoices(food, tr) {
  const out = [];
  const seen = new Set();
  const add = (key, grams) => {
    const g = Number(grams);
    if (!(g > 0)) return;
    const w = Math.round(g * 10) / 10;
    if (seen.has(w)) return;
    seen.add(w);
    out.push({ key, grams: w, step: UNIT_STEP[key], label: tr(UNIT_LABEL_KEY[key]) });
  };
  const u = (food && food.units) || {};
  for (const k of UNIT_ORDER) add(k, u[k]);
  add('serving', food && food.serving);
  return out;
}

// n of a measure → whole grams inside the allowed range.
export const gramsForUnit = (unitGrams, count) =>
  Math.max(MIN_GRAMS, Math.min(MAX_GRAMS, Math.round(Number(unitGrams) * Number(count))));

// The next count after a − / + tap: stays on the measure's own step, never below one step, and never
// past what would exceed MAX_GRAMS.
export function stepCount(choice, count, dir) {
  const step = choice.step || 1;
  const next = Math.round((Number(count) + dir * step) / step) * step;
  const max = Math.floor(MAX_GRAMS / choice.grams / step) * step;
  return Math.max(step, Math.min(max || step, next));
}

// "1½ cup" / "2 units": the count as written next to the measure.
export function countText(count, isHe) {
  const whole = Math.trunc(count);
  const half = count - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
}
