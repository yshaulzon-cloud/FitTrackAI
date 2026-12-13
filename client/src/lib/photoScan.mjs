// The pure part of the photo scan (Premium): sizes, scaling a food's amount, and what is sent to
// POST /nutrition/log once the person has checked the draft. No DOM here, so node can test it.
//
// The server's own limits for a typed meal (server/utils/mealEstimate.js parseNutritionOverride): above these
// the numbers are refused, so the app says so before the person taps Save.
import { portionNumbers } from './foodPick.mjs';

export const MAX_SIDE = 1024; // the photo is shrunk to this before it is sent: fewer tokens, less data
export const LOG_LIMITS = { calories: 3000, protein: 400, carbs: 600, fat: 300 };

// Largest side `max`, the shape kept, never enlarged. → whole pixels.
export function fitSize(width, height, max = MAX_SIDE) {
  const longest = Math.max(width, height);
  if (!(longest > 0)) return { width: 0, height: 0 };
  const k = longest > max ? max / longest : 1;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

const round1 = (n) => Math.round(n * 10) / 10;

// One food's numbers for a new amount, in proportion to what the scan said. `base` is the scanned item
// (it keeps its own grams), so editing back and forth never drifts.
export function scaleItem(base, grams) {
  const g = Number(grams);
  if (!(base?.grams > 0) || !Number.isFinite(g) || g < 0) return { ...base };
  const k = g / base.grams;
  return {
    ...base,
    grams: Math.round(g),
    calories: Math.round(base.calories * k),
    protein: round1(base.protein * k),
    carbs: round1(base.carbs * k),
    fat: round1(base.fat * k),
  };
}

// The person says the scan named the wrong food and picks another from the app's food search (values per
// 100 g): the row keeps its grams, the numbers come from the database. `food` stays on the item so a later
// change of amount is worked out from the same per-100 g values as the search itself.
export function replaceItem(food, grams, name) {
  const n = portionNumbers(food, grams);
  return { name, grams: n.grams, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat, food };
}

// One row at a new amount, whether it came from the scan or was replaced by hand.
export function itemAt(base, grams) {
  return base?.food ? replaceItem(base.food, grams, base.name) : scaleItem(base, grams);
}

export function totalsOf(items) {
  const sum = (key) => items.reduce((s, i) => s + (Number(i[key]) || 0), 0);
  return { calories: Math.round(sum('calories')), protein: round1(sum('protein')), carbs: round1(sum('carbs')), fat: round1(sum('fat')) };
}

// → true when the server will accept these totals as one meal.
export function fitsOneMeal(totals) {
  return Object.entries(LOG_LIMITS).every(([k, max]) => totals[k] >= 0 && Math.round(totals[k]) <= max);
}

// The body of POST /nutrition/log: the foods as one line of text, and the checked numbers marked as an
// estimate from a photo ('ai' is the source the app already shows with its own small icon).
// `unit` is the short word for grams in the person's language (the catalog's common.g).
export function logPayload(items, { unit }) {
  const description = items.map((i) => `${i.name} (${i.grams} ${unit})`).join(', ').slice(0, 480);
  const t = totalsOf(items);
  return {
    description,
    nutrition: { calories: t.calories, protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat), source: 'ai' },
  };
}

// An amount typed by hand ("150", "150 g", "٢٠٠") → grams, or null.
export function parseAmount(text) {
  const m = /^\s*(\d{1,4})(?:[.,]\d+)?\s*(?:g|gr|גרם|ג')?\s*$/i.exec(String(text ?? '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 3000 ? n : null;
}
