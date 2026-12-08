// How one part of a suggested-menu meal is written: a household amount ("2 ביצים", "כוס חלב") or a household measure
// with the weight ("נתח סלמון (150 גרם)"), in any language. The part's grams are the truth: this only words them
// (data/menuMeasures.js says how each food is said, data/menuWords.js has the words), and every line reads back
// through the free-text reader to the same food and grams (utils/mealText.test.js).
const { FOODS } = require('../data/foods');
const { displayName } = require('../data/foods/displayName');
const { resolveLang } = require('../data/foods/langs');
const MEASURES = require('../data/menuMeasures');
const { languages: WORDS } = require('../data/menuWords');
const { estimator } = require('./calculations');

const byId = new Map(FOODS.map((f) => [f.id, f]));
// how many of a measure that may be split: quarters below one, then halves, then whole
const SPLIT = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10];
const HALVES = SPLIT.filter((s) => (s * 2) % 1 === 0); // a scoop is not quartered
const nearest = (x, list) => list.reduce((best, s) => (Math.abs(s - x) < Math.abs(best - x) ? s : best), list[0]);
const countFor = (grams, per, split, list = SPLIT) => (split ? nearest(grams / per, list) : Math.max(1, Math.round(grams / per)));

const RULES = new Map();
const plural = (lang) => {
  if (!RULES.has(lang)) RULES.set(lang, new Intl.PluralRules(lang));
  return RULES.get(lang);
};

// -> how this part is said: { say: 'count' | 'unit' | 'weighed', kind, per, n, split, noun }
function describe(part) {
  const measure = MEASURES[part.id] || { say: 'weighed' };
  const grams = part.amount;
  if (measure.say === 'count') {
    const per = estimator.measureGrams(part.id, 'unit');
    if (per) return { say: 'count', noun: measure.noun, per, split: measure.parts, n: countFor(grams, per, measure.parts) };
  }
  if (measure.say === 'unit') {
    let { kind } = measure;
    if (kind === 'spoon') {
      const tbsp = estimator.measureGrams(part.id, 'tbsp');
      kind = tbsp && grams >= tbsp * 0.75 ? 'tbsp' : 'tsp';
    }
    const per = estimator.measureGrams(part.id, kind);
    const split = kind !== 'slice';
    if (per) return { say: 'unit', kind, per, split, n: countFor(grams, per, split, kind === 'scoop' ? HALVES : SPLIT) };
  }
  const kind = measure.say === 'weighed' ? measure.kind || null : null;
  return { say: 'weighed', kind, n: kind && measure.per ? countFor(grams, measure.per, true) : 1 };
}

// the template for `n` in a set of forms: the exact number, "less than one", or the language's plural category
function pick(forms, n, lang) {
  if (forms[String(n)] !== undefined) return forms[String(n)];
  if (n < 1 && forms.part !== undefined) return forms.part;
  const byCategory = forms[plural(lang).select(n)];
  if (byCategory !== undefined) return byCategory;
  return forms.other !== undefined ? forms.other : forms.one;
}
const numberText = (n, words) => (words.numbers[n] !== undefined ? words.numbers[n] : String(n).replace('.', words.decimal));
const fill = (template, n, words) => template.replace('{n}', numberText(n, words));

// the plans name each food in Hebrew and English by hand ("סלט ירקות"); the other languages use the database's names
function foodName(part, tag, base) {
  if (base === 'he' && part.he) return part.he;
  if (tag === 'en' && part.en) return part.en;
  const food = byId.get(part.id);
  return (food && displayName(food, tag)) || (base === 'he' ? part.he : part.en) || '';
}

function joinFood(pattern, measureText, food, base) {
  const text = pattern.replace('{u}', measureText).replace('{food}', food);
  // French elides "de" before a vowel: "1 cuillère à soupe d’huile d’olive"
  return base === 'fr' ? text.replace(/\bde (?=[aeiouyhàâéèêëîïôöûœ])/i, 'd’') : text;
}

// every form of a counted or measured food, its words filled in and `{n}` left for the number
function formsOf(info, words, food, base) {
  const line = {};
  const amount = {};
  if (info.say === 'count') {
    const shared = typeof words.noun === 'string' ? { other: words.noun } : words.noun; // one pattern for every food
    const source = shared || words.nouns[info.noun];
    for (const [key, template] of Object.entries(source)) line[key] = template.replace('{food}', food);
    amount.other = '{n}';
  } else {
    const units = words.units[info.kind];
    for (const [key, template] of Object.entries(units)) {
      if (key === 'alone') continue;
      line[key] = joinFood(words.join, template, food, base);
      amount[key] = template;
    }
    Object.assign(amount, units.alone || {});
  }
  return { line, amount };
}

// the unit word of a weight: "150 גרם", "200 מ״ל", "150克"
const weight = (words, unit) => (unit === 'ml' ? words.ml : words.g);
const bracket = (base, grams, unitWord) => (base === 'zh' ? `(${grams}${unitWord})` : ` (${grams} ${unitWord})`);

// -> { text, food } : the part as the menu writes it, and the food's name alone
function writePart(part, tag = 'he') {
  const { base } = resolveLang(tag);
  const words = WORDS[base] || WORDS.en;
  const lang = WORDS[base] ? base : 'en';
  const food = foodName(part, tag, base);
  const info = describe(part);
  if (info.say !== 'weighed') {
    const { line } = formsOf(info, words, food, base);
    return { text: fill(pick(line, info.n, lang), info.n, words), food };
  }
  let head = food;
  if (info.kind) {
    const measureText = fill(pick(words.units[info.kind], info.n, lang), info.n, words);
    head = joinFood(words.weighed || words.join, measureText, food, base);
  }
  const grams = String(Math.round(part.amount)).replace('.', words.decimal);
  return { text: head + bracket(base, grams, weight(words, part.unit)), food };
}

// What the meal editor needs to change a part's amount: by count (whole units, or halves and quarters) or by grams.
// -> { by: 'count', per, split, food, line, amount, numbers, decimal } | { by: 'grams', food, line: "… ({g} גרם)" }
function editMeasure(part, tag = 'he') {
  const { base } = resolveLang(tag);
  const words = WORDS[base] || WORDS.en;
  const food = foodName(part, tag, base);
  const info = describe(part);
  if (info.say === 'weighed') return { by: 'grams', food, line: food + bracket(base, '{g}', weight(words, part.unit)) };
  const { line, amount } = formsOf(info, words, food, base);
  return { by: 'count', per: info.per, split: info.split, food, line, amount, numbers: words.numbers, decimal: words.decimal };
}

module.exports = { writePart, editMeasure, describe, SPLIT };
