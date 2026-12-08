// Pure helpers for editing one meal of the suggested menu at food level.
//
// A meal = { type, he, en, calories, protein, carbs, fat, items?: Item[] }
// An item = { name: { he, en }, grams, calories, protein, carbs, fat, estimated?, measure? }
// (the server attaches `items`; see server/utils/mealItems.js). A food coming
// from the food search is { name, cal, p, c, f, fb } per 100 g.
//
// `name` is the food as the menu writes it, its amount included ("2 ביצים",
// "כוס אורז (160 גרם)"). `measure` says how that amount is changed:
//   { by: 'count', per, split, he, en, text? }  by the unit (a slice, a cup);
//   { by: 'grams', he, en, text? }              by weight.
// A food from the search has no measure: it is changed in grams.

const KEYS = ['calories', 'protein', 'carbs', 'fat'];
const round = (n) => Math.round(n);
// a counted food may weigh very little (one almond), so only a weighed one has a 5 g floor
const clampGrams = (g, counted = false) => {
  const n = Number(g) || 0;
  return counted ? Math.min(2000, Math.max(1, Math.round(n * 10) / 10)) : Math.min(2000, Math.max(5, Math.round(n)));
};

// how many of a measure that may be split (the server's SPLIT, utils/menuLine.js)
const SPLIT = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10];

// the amount of a counted item, as the number its words are written with
export function countOf(item) {
  const n = item.grams / item.measure.per;
  if (!item.measure.split) return Math.max(1, Math.round(n));
  return SPLIT.reduce((best, x) => (Math.abs(x - n) < Math.abs(best - n) ? x : best), SPLIT[0]);
}

// the next amount up (dir 1) or down (dir -1): whole units, or quarters below one and halves above it
export function stepCount(item, dir) {
  const n = countOf(item);
  if (!item.measure.split) return Math.max(1, n + dir);
  const i = SPLIT.indexOf(n);
  return SPLIT[Math.min(SPLIT.length - 1, Math.max(0, i + dir))];
}

const category = (lang, n) => {
  try { return new Intl.PluralRules(lang).select(n); } catch { return n === 1 ? 'one' : 'other'; }
};

// the words for `n`: the exact number, "less than one", or the language's plural form; {n} becomes the number
export function fillForms(words, forms, n, lang) {
  let tpl = forms[String(n)];
  if (tpl === undefined && n < 1) tpl = forms.part;
  if (tpl === undefined) tpl = forms[category(lang, n)] ?? forms.other ?? forms.one ?? '{n}';
  const number = words.numbers?.[String(n)] ?? String(n).replace('.', words.decimal || '.');
  return tpl.replace('{n}', number);
}

// the words of an item's measure in the app's language (English when the meal has none for it)
export function measureWords(item, lang) {
  const m = item.measure;
  if (lang === 'he') return { words: m.he, lang: 'he' };
  if (m.text && item.name.textLang === lang) return { words: m.text, lang };
  return { words: m.en, lang: 'en' };
}

// the item's lines rewritten for its current amount
function relabel(item) {
  const m = item.measure;
  if (!m) return item;
  const lineIn = (words, lang) => (m.by === 'count'
    ? fillForms(words, words.line, countOf(item), lang)
    : words.line.replace('{g}', String(Math.round(item.grams))));
  const name = { ...item.name, he: lineIn(m.he, 'he'), en: lineIn(m.en, 'en') };
  if (m.text && item.name.textLang) name.text = lineIn(m.text, item.name.textLang);
  return { ...item, name };
}

// Menus cached before `items` existed have none: treat the whole meal as one
// item, so it can still be scaled or replaced.
export function ensureItems(meal) {
  if (Array.isArray(meal?.items) && meal.items.length > 0) return meal.items;
  return [{
    name: { he: meal?.he || '', en: meal?.en || meal?.he || '' },
    grams: 100,
    calories: meal?.calories || 0, protein: meal?.protein || 0, carbs: meal?.carbs || 0, fat: meal?.fat || 0,
    estimated: true,
  }];
}

export function totalsOf(items) {
  const t = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const it of items || []) for (const k of KEYS) t[k] += it[k] || 0;
  return t;
}

// Change one item's weight; its nutrition scales in proportion. The values it started with are kept (`base`), so
// going down and up again returns the same numbers.
export function scaleItem(item, grams) {
  const g = clampGrams(grams, item.measure?.by === 'count');
  const base = item.base || {
    grams: item.grams > 0 ? item.grams : 100,
    calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat,
  };
  const f = g / base.grams;
  return relabel({ ...item, base, grams: g, calories: round(base.calories * f), protein: round(base.protein * f), carbs: round(base.carbs * f), fat: round(base.fat * f) });
}

// A food from search at a given weight.
export function itemFromFood(food, grams = 100) {
  const g = clampGrams(grams);
  const f = g / 100;
  return {
    name: {
      he: food.nameHe || food.name,
      en: food.nameEn || food.name,
      ...(food.textLang ? { text: food.name, textLang: food.textLang } : {}),
    },
    grams: g,
    calories: round(food.cal * f), protein: round(food.p * f), carbs: round(food.c * f), fat: round(food.f * f),
    estimated: false,
    searched: true,
  };
}

export const setItemGrams = (items, idx, grams) => items.map((it, i) => (i === idx ? scaleItem(it, grams) : it));
export const setItemCount = (items, idx, count) => items.map((it, i) => (i === idx ? scaleItem(it, count * it.measure.per) : it));
export const removeItem = (items, idx) => items.filter((_, i) => i !== idx);
export const addFood = (items, food, grams = 100) => [...items, itemFromFood(food, grams)];
// Replace keeps the original weight, so "swap the rice for quinoa" stays one portion.
export const replaceWithFood = (items, idx, food) => items.map((it, i) => (i === idx ? itemFromFood(food, it.grams || 100) : it));

// The meal rebuilt from edited items: totals recomputed, text regenerated from the item names. A menu item's name
// already says how much; a food added from the search gets its weight. `gramWord` is "g" in the app's language.
export function rebuildMeal(meal, items, { gramWord = 'g' } = {}) {
  const t = totalsOf(items);
  const { text, textLang, ...rest } = meal;
  const local = items.find((i) => i.name.textLang)?.name.textLang; // see lib/mealLine.mjs
  const line = (i, key, unit) => (i.searched ? `${i.name[key]} (${Math.round(i.grams)} ${unit})` : i.name[key]);
  return {
    ...rest,
    items,
    he: items.map((i) => line(i, 'he', 'גרם')).join(' + '),
    en: items.map((i) => line(i, 'en', 'g')).join(' + '),
    ...(local ? { text: items.map((i) => (i.name.textLang === local ? line(i, 'text', gramWord) : line(i, 'en', 'g'))).join(' + '), textLang: local } : {}),
    ...t,
    edited: true,
  };
}

// Replace meal `idx` in a menu and recompute the menu's totals.
export function applyMealToMenu(menu, idx, meal) {
  const meals = menu.meals.map((m, i) => (i === idx ? meal : m));
  const sum = (k) => meals.reduce((a, m) => a + (m[k] || 0), 0);
  return { ...menu, meals, totalCalories: sum('calories'), totalProtein: sum('protein'), totalCarbs: sum('carbs'), totalFat: sum('fat') };
}

// What to send to /nutrition/log so the saved entry matches the meal as shown.
export function logValuesOf(meal) {
  return { calories: meal.calories || 0, protein: meal.protein || 0, carbs: meal.carbs || 0, fat: meal.fat || 0 };
}

// "150 g" in the user's language
export const gramsLabel = (g, tr) => `${Math.round(g)} ${tr('common.g')}`;

// Should a freshly changed target replace today's menu? Not when the user has
// already eaten from it today or edited any of its meals: that menu is theirs,
// and the new targets apply from the next menu they open.
export function menuHasUserState(menu, menuLogged, todayKey) {
  const eatenToday = !!menuLogged && menuLogged.date === todayKey && (menuLogged.idxs || []).length > 0;
  const edited = !!menu && Array.isArray(menu.meals) && menu.meals.some((m) => m.edited);
  return eatenToday || edited;
}
