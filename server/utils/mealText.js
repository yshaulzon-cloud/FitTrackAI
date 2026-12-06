// The line of a suggested-menu meal in a language (task 2h, docs/food-i18n.md).
//
// data/mealPlans.js keeps each meal as DATA: parts of { id, amount, unit } (a food of the database, grams or ml). Its
// numbers are computed from the database; its Hebrew and English lines are the old hand-written ones, kept for the
// apps that read them. This module writes the same meal in ANY language from the food names of the database
// (data/foods/displayName.js, English when a food has no name in the language yet) and the unit word of the
// language's word pack (data/lexicon/<lang>.js). Nothing is typed by hand: not the names, not the amounts, not the
// numbers, and the line reads back through the free-text reader to the same foods and grams (a test checks it).
const { FOODS } = require('../data/foods');
const { displayName } = require('../data/foods/displayName');
const { resolveLang } = require('../data/foods/langs');
const PACK = require('../data/lexicon');

const byId = new Map(FOODS.map((f) => [f.id, f]));
const HE_UNIT = { g: 'גרם', ml: 'מ״ל' };
const EN_UNIT = { g: 'g', ml: 'ml' };

// the first word of the pack's gram / millilitre units ("克", "غرام", "г"); "_" in a pack word is a space
function unitWord(base, kind) {
  if (base === 'he') return HE_UNIT[kind];
  const pack = PACK.packs[base];
  const list = pack && pack.units && pack.units[kind];
  return list ? PACK.words(list)[0] : EN_UNIT[kind];
}

// "150 g arroz integral", "150克鸡胸肉" (Chinese has no spaces)
function partText(part, tag) {
  const { base } = resolveLang(tag);
  const food = byId.get(part.id);
  const name = (food && displayName(food, tag)) || '';
  const unit = unitWord(base, part.unit);
  return base === 'zh' ? `${part.amount}${unit}${name}` : `${part.amount} ${unit} ${name}`;
}

// -> the meal's parts as [{ id, amount, unit, name, text }] in the language, or [] for a meal without data
function mealParts(meal, tag) {
  if (!meal || !Array.isArray(meal.parts)) return [];
  return meal.parts.map((p) => {
    const food = byId.get(p.id);
    return { id: p.id, amount: p.amount, unit: p.unit, name: (food && displayName(food, tag)) || null, text: partText(p, tag) };
  });
}

const mealText = (meal, tag) => mealParts(meal, tag).map((p) => p.text).join(' + ');

module.exports = { mealText, mealParts, partText };
