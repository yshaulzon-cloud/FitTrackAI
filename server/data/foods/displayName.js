// The name of a food in a given language, for the search results and the menus (docs/food-i18n.md).
//
//   displayName(food, tag)   `food` is a FOODS record (data/foods/foods.json); `tag` is a UI language tag
//                            ('he', 'en', 'en-US', 'en-GB', 'en-AU', 'zh', 'hi', 'es', ...). An unknown tag
//                            is English. The first name of the language wins; a food with no name in the
//                            language ("same-as-en" or "absent") and every food of an unknown language
//                            falls back to its English name, then to its Hebrew name.
const { EN_DISPLAY_KEY, resolveLang } = require('./langs');

function englishName(food, variant) {
  const key = EN_DISPLAY_KEY[variant];
  const shown = key && food.enDisplay && food.enDisplay[key];
  return shown || (food.names.en && food.names.en[0]) || null;
}

function displayName(food, tag) {
  const { base, variant } = resolveLang(tag);
  if (base === 'he') return (food.names.he && food.names.he[0]) || englishName(food, 'en') || null;
  if (base === 'en') return englishName(food, variant) || (food.names.he && food.names.he[0]) || null;
  const own = food.names[base];
  if (own && own.length) return own[0];
  return englishName(food, 'en') || (food.names.he && food.names.he[0]) || null;
}

module.exports = { displayName, englishName };
