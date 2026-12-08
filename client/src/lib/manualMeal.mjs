// A meal the user types in by hand, when the food is not in the database.
// Pure helpers (no React) so the rules can be tested.
//
// The server accepts the numbers as body.nutrition with source 'manual' and applies
// the same ranges (server/utils/mealEstimate.js) — keep LIMITS in step with it.

import { fmtNumber } from './format.mjs';

export const MANUAL_LIMITS = { calories: 3000, protein: 400, carbs: 600, fat: 300 };

const FIELDS = ['calories', 'protein', 'carbs', 'fat'];

// A typed number: '' = empty, otherwise a finite, non-negative number. Accepts a decimal comma ("12,5").
function readNumber(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

// → { ok: true, description, nutrition } | { ok: false, errors: { name?, calories?, protein?, carbs?, fat? } }
// Calories are required. Protein / carbs / fat may be left empty — they count as 0.
// An error value is a code, not a sentence, so the screen can word it in either language.
export function validateManualMeal({ name, calories, protein, carbs, fat }) {
  const errors = {};
  const description = String(name || '').trim();
  if (!description) errors.name = 'required';
  else if (description.length > 500) errors.name = 'too-long';

  const raw = { calories, protein, carbs, fat };
  const values = {};
  for (const f of FIELDS) {
    const n = readNumber(raw[f]);
    if (n === null) {
      if (f === 'calories') errors.calories = 'required';
      else values[f] = 0;
    } else if (Number.isNaN(n) || n < 0) {
      errors[f] = 'invalid';
    } else if (n > MANUAL_LIMITS[f]) {
      errors[f] = 'too-big';
    } else {
      values[f] = Math.round(n);
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, description, nutrition: { ...values, source: 'manual' } };
}

// The sentence for one field's error, in the user's language.
// `fmtEnergy` (optional, kcal → text with unit): the calorie limit is written in the chosen energy unit.
export function manualErrorText(field, code, tr, fmtEnergy) {
  const names = {
    name: tr('manualMeal.name'),
    calories: tr('t.calories'),
    protein: tr('t.protein'),
    carbs: tr('t.carbs'),
    fat: tr('t.fat'),
  };
  const unit = field === 'calories' ? tr('common.kcalShort') : tr('common.g');
  if (code === 'required') return tr('manualMeal.required', { field: names[field] });
  if (code === 'too-long') return tr('manualMeal.tooLong');
  if (code === 'too-big' && MANUAL_LIMITS[field] !== undefined) {
    const written = field === 'calories' && typeof fmtEnergy === 'function' ? fmtEnergy(MANUAL_LIMITS[field]) : `${fmtNumber(MANUAL_LIMITS[field])} ${unit}`;
    // Hebrew names the field and the unit with the same word ("קלוריות"): say it once
    const max = written.endsWith(` ${names[field]}`) ? written.slice(0, -(names[field].length + 1)) : written;
    return tr('manualMeal.atMost', { field: names[field], max });
  }
  return tr('manualMeal.number', { field: names[field] });
}
