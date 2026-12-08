// Structured items for a suggested-menu meal.
//
// The menu plans (data/mealPlans.js) keep each meal as data (`parts`: food and grams), and the meal's calories /
// protein / carbs / fat are computed from the food database when that module loads; they are the authoritative
// numbers. This module turns the parts into items and gives each one a share of those totals, so the UI can show
// per-food nutrition and the user can edit a single food:
//
//   item = { name: { he, en }, grams, calories, protein, carbs, fat, estimated, measure }
//
// `name` is the food as the menu writes it, amount included ("2 ביצים", "כוס אורז (160 גרם)"); `measure` is what the
// meal editor needs to change that amount by count or by grams (utils/menuLine.js). Grams and numbers come from the
// parts, never from reading the words back.
//
// How an item's share is worked out
//   1. the food and the grams of the part; a meal without parts is read from its line: the food in FOOD_DB by the
//      longest name in the text, the quantity from an explicit amount ("150 גרם"), else a count × a typical unit
//      weight, else 100 g;
//   2. raw nutrition = per-100 g × grams / 100 (0 when the food is not in FOOD_DB);
//   3. the raw values are scaled so the items add up to the meal's totals
//      (largest-remainder rounding: the sums are exactly equal, never off by 1).
// An item is `estimated: true` when the food is not in FOOD_DB (no nutrition basis); `quantityGuessed` marks a quantity
// that was not written in the menu line. The UI marks estimated items with "~".
const { estimator, FOOD_DB } = require('./calculations');
const { mealText, mealParts } = require('./mealText');
const { writePart, editMeasure } = require('./menuLine');

const entryById = new Map(FOOD_DB.map((e) => [e.id, e]));

const MACROS = ['calories', 'protein', 'carbs', 'fat'];

// Foods and quantities are read by the same engine as the meal log (utils/foodText.js),
// so "10 שקדים", "חצי כוס אורז" and "2 ביצים" mean the same grams here as there: a count
// uses that food's piece weight, a cup or tablespoon the weight of THAT food's cup or
// tablespoon (data/portions.js), and an amount nobody wrote is flagged as a guess.

// A menu line can name several foods ("סלט ירקות עם כף שמן זית"); the item stands for the
// most specific one (the longest name), with that food's own quantity.
function analyse(text) {
  const { foods } = estimator.parse(String(text || ''));
  if (!foods.length) return null;
  return foods.reduce((best, f) => (f.name.length > best.name.length ? f : best), foods[0]);
}

// → { grams, guessed } — guessed unless the text states a weight or volume itself.
function quantityOf(text) {
  const f = analyse(text);
  if (!f) return { grams: 100, guessed: true };
  return { grams: Math.round(f.grams), guessed: f.basis !== 'written' };
}

// The FOOD_DB entry the text is about (null when it names no food).
function matchFood(text) {
  const f = analyse(text);
  return f ? f.entry : null;
}

const per = (food, grams) => ({
  calories: (food.cal * grams) / 100,
  protein: (food.p * grams) / 100,
  carbs: (food.c * grams) / 100,
  fat: (food.f * grams) / 100,
});

// Split `total` across `weights` so the integer parts add up to `total` exactly.
function allocate(total, weights) {
  const n = weights.length;
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = sum > 0 ? weights.map((w) => (total * w) / sum) : weights.map(() => total / n);
  const floors = shares.map(Math.floor);
  let left = Math.round(total) - floors.reduce((a, b) => a + b, 0);
  const order = shares.map((s, i) => ({ i, r: s - Math.floor(s) })).sort((a, b) => b.r - a.r);
  for (let k = 0; left > 0 && k < n; k++, left--) floors[order[k].i] += 1;
  return floors;
}

function splitComponents(line) {
  return String(line || '').split(/\s+\+\s+|\s*\+\s*(?=\S)/).map((s) => s.trim()).filter(Boolean);
}

// the items of a meal that is data
function fromParts(parts) {
  return parts.map((part) => {
    const food = entryById.get(part.id) || null;
    const he = editMeasure(part, 'he');
    return {
      he: writePart(part, 'he').text,
      en: writePart(part, 'en').text,
      grams: Math.round(part.amount * 10) / 10,
      estimated: !food,
      quantityGuessed: false,
      nutrition: food ? per(food, part.amount) : { calories: 0, protein: 0, carbs: 0, fat: 0 },
      measure: he.by === 'count' ? { by: 'count', per: he.per, split: he.split, he: wording(he), en: wording(editMeasure(part, 'en')) }
        : { by: 'grams', he: wording(he), en: wording(editMeasure(part, 'en')) },
    };
  });
}
// the words of a measure in one language (what is the same for every language stays outside)
const wording = (m) => (m.by === 'count' ? { food: m.food, line: m.line, amount: m.amount, numbers: m.numbers, decimal: m.decimal } : { food: m.food, line: m.line });

// the items of a meal that is only a line of text
function fromText(meal) {
  const heParts = splitComponents(meal.he);
  const enParts = splitComponents(meal.en);
  const useEn = enParts.length === heParts.length;
  return heParts.map((he, i) => {
    // The Hebrew line first; its English twin only if the Hebrew names no food.
    // Food and quantity come from the same reading, so they always agree.
    const found = analyse(he) || (useEn ? analyse(enParts[i]) : null);
    const food = found ? found.entry : null;
    const q = found ? { grams: Math.round(found.grams), guessed: found.basis !== 'written' } : { grams: 100, guessed: true };
    const nutrition = food ? per(food, q.grams) : { calories: 0, protein: 0, carbs: 0, fat: 0 };
    return { he, en: useEn ? enParts[i] : he, grams: q.grams, estimated: !food, quantityGuessed: q.guessed, nutrition };
  });
}

// Items for one meal ({ he, en, calories, protein, carbs, fat, parts? }).
function parseMealItems(meal) {
  const raw = Array.isArray(meal.parts) ? fromParts(meal.parts) : fromText(meal);
  if (raw.length === 0) return [];

  // Calories decide each item's weight; a macro the matched foods lack entirely
  // falls back to the calorie split, so no item ends up with an empty share.
  const calW = raw.map((r) => r.nutrition.calories);
  const out = raw.map((r) => ({
    name: { he: r.he, en: r.en }, grams: r.grams, estimated: r.estimated, quantityGuessed: r.quantityGuessed,
    ...(r.measure ? { measure: r.measure } : {}),
  }));
  const calAlloc = allocate(meal.calories || 0, calW);
  calAlloc.forEach((v, i) => { out[i].calories = v; });
  for (const key of ['protein', 'carbs', 'fat']) {
    const w = raw.map((r) => r.nutrition[key]);
    const alloc = allocate(meal[key] || 0, w.some((x) => x > 0) ? w : calW);
    alloc.forEach((v, i) => { out[i][key] = v; });
  }
  return out;
}

// Same meal with `items` attached. Never mutates the input (menu plans are shared).
// With `lang` (a UI language tag, task 2h) the meal also carries `text`: the line written from the food names and the
// amounts in that language (utils/mealText.js); each item's name gets `text` (its part of the line) and `food` (just
// the food's name), and its measure gets the words of that language too. `he` and `en` are unchanged.
function withItems(meal, lang = null) {
  const items = parseMealItems(meal);
  if (!lang) return { ...meal, items };
  const parts = mealParts(meal, lang);
  if (parts.length === items.length) {
    items.forEach((it, i) => {
      it.name = { ...it.name, text: parts[i].text, food: parts[i].name };
      if (it.measure) it.measure = { ...it.measure, text: wording(editMeasure(meal.parts[i], lang)) };
    });
  }
  return { ...meal, items, text: mealText(meal, lang) };
}

function withItemsForMenu(menu, lang = null) {
  if (!menu || !Array.isArray(menu.meals)) return menu;
  return { ...menu, meals: menu.meals.map((m) => withItems(m, lang)) };
}

// Recompute a meal's totals from its items (used when the user edits a meal).
function sumItems(items) {
  const t = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const it of items || []) for (const k of MACROS) t[k] += it[k] || 0;
  return t;
}

module.exports = { parseMealItems, withItems, withItemsForMenu, sumItems, matchFood, quantityOf, allocate, splitComponents };
