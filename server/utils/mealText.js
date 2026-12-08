// The line of a suggested-menu meal in a language (task 2h, docs/food-i18n.md).
//
// data/mealPlans.js keeps each meal as DATA: parts of { id, amount, unit, he, en } (a food of the database, grams or
// ml). Its numbers are computed from the database. This module writes the same meal in ANY language with a household
// amount or measure for every food (utils/menuLine.js: "2 huevos", "牛排(210克)", "Лосось — кусок (150 г)"), from the
// food names of the database. Nothing is typed by hand: not the names, not the amounts, not the numbers, and the line
// reads back through the free-text reader to the same foods and grams (a test checks it).
const { writePart } = require('./menuLine');

const partText = (part, tag) => writePart(part, tag).text;

// -> the meal's parts as [{ id, amount, unit, name, text }] in the language, or [] for a meal without data
function mealParts(meal, tag) {
  if (!meal || !Array.isArray(meal.parts)) return [];
  return meal.parts.map((p) => {
    const written = writePart(p, tag);
    return { id: p.id, amount: p.amount, unit: p.unit, name: written.food || null, text: written.text };
  });
}

const mealText = (meal, tag) => mealParts(meal, tag).map((p) => p.text).join(' + ');

module.exports = { mealText, mealParts, partText };
