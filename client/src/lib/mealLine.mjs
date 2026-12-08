// What a menu meal, a menu item or a searched food is called in the language of the app. Hebrew and English come
// from the `he` / `en` fields. In the other languages the server writes `text` when a menu is asked for with ?lang=,
// and names a searched food in that language. A menu kept on the device may carry another language's text, so the
// language is stored beside it (`textLang`) and anything else falls back to English.

export const needsLocalText = (lang) => lang !== 'he' && lang !== 'en';

// stamp the language of the server's `text` on a meal (and on its items), once, when the answer arrives
export function tagMeal(meal, lang) {
  if (!meal || !meal.text) return meal;
  const items = Array.isArray(meal.items)
    ? meal.items.map((i) => (i?.name?.text ? { ...i, name: { ...i.name, textLang: lang } } : i))
    : meal.items;
  return { ...meal, textLang: lang, ...(items ? { items } : {}) };
}
export const tagMeals = (meals, lang) => (Array.isArray(meals) ? meals.map((m) => tagMeal(m, lang)) : meals);

export function mealLine(meal, lang) {
  if (lang === 'he') return meal?.he || meal?.en || '';
  if (meal?.text && meal.textLang === lang) return meal.text;
  return meal?.en || meal?.he || '';
}

export function itemLine(item, lang) {
  const name = item?.name || {};
  if (lang === 'he') return name.he || name.en || '';
  if (name.text && name.textLang === lang) return name.text;
  return name.en || name.he || '';
}

// a food of GET /nutrition/search?lang=: `name` is already in that language
export function foodName(food, isHe) {
  if (isHe) return food?.nameHe || food?.name || '';
  return food?.name && food.name !== food.nameHe ? food.name : food?.nameEn || food?.name || '';
}
