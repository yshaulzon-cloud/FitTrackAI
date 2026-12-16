'use strict';
// Reads a free-text meal ("200 גרם חזה עוף + 2 פרוסות לחם", "קפה עם חלב", "3 eggs", a whole day in one message):
// WHICH foods it names and HOW MUCH of each. One engine for the meal log (calculations.estimateNutrition)
// and for the suggested menus (mealItems), so the same words always mean the same grams. Rules and data,
// no AI and no service.
//
// What it does, in order:
//   1. normalise the text and cut it into words; commas, "+", new lines, full stops and colons become clause
//      breaks ("|"); sayings that name a food without being about eating it are removed (data/foodLexicon.js);
//   2. find foods: whole words only, longest food name first, with Hebrew prefixes (ה ו ב ל מ ש כ) and
//      plural/singular forms; a word that is not a food and not a known non-food word may be ONE food by a
//      conservative spelling correction (marked `fuzzy`); negation ("בלי", "לא אכלתי", "חוץ מ") removes foods;
//   3. find quantities: numbers, fractions, number words ("זוג", "שלושת רבעי"), household measures and
//      containers ("כף", "צלחת", "משולש", "פחית", "שקית"), amounts ("קצת", "הרבה", "כמה") and sizes
//      ("קטנה", "XL"); each attaches to the food it sits next to, inside the same clause;
//   4. turn every quantity into grams with that food's measures: data/portions.js first, then the measures
//      its source record publishes (foods.json `portions`, `defaultPortion`). What is not known is assumed and
//      says so (`quantityAssumed`), it is never passed off as a measurement.

const LEX = require('../data/foodLexicon');
const PACK = require('../data/lexicon');
const { fold } = require('./textFold');
const { formsOf, russianStem, stripArabicArticle, scriptOf } = require('./textMorph');
const { createSegmenter } = require('./hanSegment');

const NIQQUD = /[֑-ׇ]/g;
const HEBREW = /[א-ת]/;
const RE_HAN = /\p{Script=Han}/u;
const BREAK = '|';
// marks a weight written in brackets: "כוס אורז (160 גרם)" (see markBracketWeights)
const PAREN = '\u0003';

// ── text → words ──────────────────────────────────────────────────────────
// Latin unit words of the language packs that can be glued to a number ("200gramos", "2tazas", "3cuillères")
const GLUED_UNITS = [...new Set(['g', 'gr', 'gram', 'grams', 'kg', 'ml', 'l', 'tbsp', 'tsp', 'cup', 'cups', 'oz', 'floz', 'lb', 'lbs', 'ounce', 'ounces', 'pound', 'pounds',
  ...Object.values(PACK.units).flat().map((w) => fold(w)).filter((w) => /^[a-z]+$/.test(w))])].sort((a, b) => b.length - a.length);
const GLUED_UNITS_RE = new RegExp(`(\\d)(?=(?:${GLUED_UNITS.join('|')})(?![a-z]))`, 'g');
// scripts whose letters are cut from a number written against them ("鸡胸肉200克", "200г", "٢٠٠جم")
const DIGIT_THEN_LETTER = /(\d)(?=[\p{Script=Hebrew}\p{Script=Han}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Cyrillic}])/gu;
const LETTER_THEN_DIGIT = /([\p{Script=Han}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Cyrillic}\p{M}])(?=\d)/gu;

function normalizeText(input) {
  let t = fold(input).replace(NIQQUD, '');
  t = t.replace(/(\d)\s*(?:מ["״'׳]ל|מל)(?![א-ת])/g, '$1 ml ');
  t = t.replace(/(\d)\s*(?:ק["״'׳]ג|קג)(?![א-ת])/g, '$1 kg ');
  t = t.replace(/(\d)\s*(?:גר["״'׳]|ג["״'׳]|גר(?![א-ת]))/g, '$1 g ');
  // "8 fl. oz. milk", "1 lb. beef": the dot of an abbreviation is not the end of a clause; "fl oz" is one unit
  t = t.replace(/\b(?:fl\.?\s*oz|fluid\s+ounces?)(?![a-z])\.?/g, ' floz ').replace(/(\d\s*(?:oz|lbs?))\./g, '$1 ');
  t = t.replace(/\bfish\s*(?:and|n|&)\s*chips\b/g, 'fish and french fries');        // British "chips" here is fries
  t = t.replace(/(\d)[.,٫](\d)/g, '$1\u0001$2').replace(/(\d)\s*\/\s*(\d)/g, '$1\u0002$2');
  t = t.replace(/\bw\//g, ' w ');                                            // w/ milk
  t = t.replace(/[,;+:\n\r!?.。、،؛؟۔।]+/g, ` ${BREAK} `);                       // clause breaks
  t = t.replace(/(^|[^\p{L}])(l|d|j|n|s|c|m|t|qu)['’](?=\p{L})/gu, '$1$2 '); // l'huile, d'olive → l huile, d olive
  t = t.replace(/["״“”'׳’`]/g, '');                                          // קוטג' → קוטג
  t = t.replace(/[-–—־_]/g, ' ');
  t = t.replace(/[^\p{L}\p{M}\p{N}%\u0001\u0002\u0003|\s]/gu, ' ');
  t = t.replace(/(?<![\p{L}\p{M}])\p{M}+/gu, ' ');                          // a mark with no letter (emoji selector)
  t = t.replace(DIGIT_THEN_LETTER, '$1 ').replace(LETTER_THEN_DIGIT, '$1 '); // 3ביצים → 3 ביצים, 鸡胸肉200克 → 鸡胸肉 200 克
  t = t.replace(/(^|\s)ו(?=\d)/g, '$1ו ');                                    // ו200 → ו 200
  t = t.replace(GLUED_UNITS_RE, '$1 ');
  t = t.replace(/(\d)\s+%/g, '$1%');
  // spelling variants written both ways: עגבנייה/עגבניה, שווארמה/שוארמה (full and defective spelling)
  t = t.replace(/יי(?!ם(?:\s|$))/g, 'י').replace(/וו/g, 'ו'); // but not a final יים (ליים ≠ לים)
  return t.replace(/\s+/g, ' ').trim();
}
const tokenize = (s) => normalizeText(s).split(' ').filter((w) => w && w !== BREAK);
const tokenizeText = (s) => {
  const out = [];
  for (const w of normalizeText(s).split(' ')) if (w && !(w === BREAK && (!out.length || out[out.length - 1] === BREAK))) out.push(w);
  while (out.length && out[out.length - 1] === BREAK) out.pop();
  return out;
};

// ── plural / singular and Hebrew prefixes ─────────────────────────────────
const FINAL = { נ: 'ן', מ: 'ם', כ: 'ך', פ: 'ף', צ: 'ץ' };
const NON_FINAL = { ן: 'נ', ם: 'מ', ך: 'כ', ף: 'פ', ץ: 'צ' };
const fin = (s) => (s ? s.slice(0, -1) + (FINAL[s[s.length - 1]] || s[s.length - 1]) : s);
const unfin = (s) => (s ? s.slice(0, -1) + (NON_FINAL[s[s.length - 1]] || s[s.length - 1]) : s);

const MORPH_CACHE = new Map();
function morphVariants(t) {
  const cached = MORPH_CACHE.get(t);
  if (cached) return cached;
  const out = [t];
  const add = (x) => { if (x && x.length >= 2 && !out.includes(x)) out.push(x); };
  if (HEBREW.test(t)) {
    if (t.endsWith('ים') && t.length > 3) { const s = t.slice(0, -2); add(fin(s)); add(s + 'ה'); }
    if (t.endsWith('ות') && t.length > 3) { const s = t.slice(0, -2); add(s + 'ה'); add(fin(s)); add(s + 'ת'); }
    if (t.endsWith('ה') && t.length > 2) { const s = t.slice(0, -1); add(s + 'ות'); add(s + 'ים'); }
    if (t.endsWith('ת') && t.length > 3) add(t.slice(0, -1) + 'ה');           // סמיכות: דייסת → דייסה, קערת → קערה
    if (t.length > 2) { add(unfin(t) + 'ים'); add(unfin(t) + 'ות'); }
  } else if (/^[a-z]+$/.test(t)) {
    if (t.endsWith('ies') && t.length > 4) add(t.slice(0, -3) + 'y');
    if (t.endsWith('es') && t.length > 3) add(t.slice(0, -2));
    if (t.endsWith('s') && t.length > 3) add(t.slice(0, -1));
    if (t.length > 2) { add(t + 's'); add(t + 'es'); }
    for (const x of formsOf(t)) add(x);   // Spanish, French, Portuguese, Indonesian plurals
  } else for (const x of formsOf(t)) add(x); // Arabic, Russian, Hindi, Urdu, Bengali (utils/textMorph.js)
  if (MORPH_CACHE.size > 50000) MORPH_CACHE.clear();
  MORPH_CACHE.set(t, out);
  return out;
}

const PREFIXES = ['וה', 'וב', 'ול', 'ומ', 'וש', 'וכ', 'שה', 'שב', 'של', 'מה', 'לה', 'בה', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש', 'כ'];
function strippedForms(t) {
  const out = [];
  for (const p of PREFIXES) {
    if (p === 'של' && t === 'של') continue;
    if (t.startsWith(p) && t.length - p.length >= 2) out.push(t.slice(p.length));
  }
  return out;
}

// ── numbers, units, words ─────────────────────────────────────────────────
const NUMBER_WORDS = {
  אחד: 1, אחת: 1, one: 1, a: 1, an: 1,
  שניים: 2, שתיים: 2, שני: 2, שתי: 2, two: 2, זוג: 2, pair: 2, couple: 2,
  שלוש: 3, שלושה: 3, three: 3, ארבע: 4, ארבעה: 4, four: 4, חמש: 5, חמישה: 5, five: 5,
  שש: 6, שישה: 6, six: 6, שבע: 7, שבעה: 7, seven: 7, שמונה: 8, eight: 8, תשע: 9, תשעה: 9, nine: 9,
  עשר: 10, עשרה: 10, ten: 10,
  חצי: 0.5, half: 0.5, רבע: 0.25, quarter: 0.25, שליש: 1 / 3, third: 1 / 3,
};
for (const [w, v] of Object.entries(PACK.maps.numbers)) NUMBER_WORDS[normalizeText(w)] = v;
const WEAK_NUMBER_WORDS = new Set(['a', 'an', ...PACK.lists.weak.map((w) => normalizeText(w))]);
// two-word numbers: "שלושת רבעי", "שני שליש", "אחד וחצי"
const NUMBER_PAIRS = { 'שלושת רבעי': 0.75, 'שלושה רבעים': 0.75, 'שני שליש': 2 / 3, 'שני שלישים': 2 / 3, 'אחד וחצי': 1.5, 'אחת וחצי': 1.5, 'three quarters': 0.75 };
for (const [w, v] of Object.entries(PACK.maps.numberPairs)) NUMBER_PAIRS[normalizeText(w)] = v;

const UNIT_WORDS = {
  g: ['גרם', 'גרמים', 'g', 'gr', 'gram', 'grams'],
  kg: ['kg', 'קילו', 'קילוגרם', 'kilo'],
  ml: ['ml', 'מיליליטר'],
  l: ['ליטר', 'l', 'liter', 'litre', 'liters'],
  oz: ['oz', 'ounce', 'ounces', 'אונקיה', 'אונקיות'],
  floz: ['floz'],
  lb: ['lb', 'lbs', 'pound', 'pounds', 'ליברה', 'ליברות'],
  tbsp: ['כף', 'כפות', 'tbsp', 'tablespoon', 'tablespoons'],
  tsp: ['כפית', 'כפיות', 'tsp', 'teaspoon', 'teaspoons'],
  cup: ['כוס', 'כוסות', 'cup', 'cups', 'glass', 'glasses', 'mug'],
  slice: ['פרוסה', 'פרוסת', 'פרוסות', 'slice', 'slices', 'משולש', 'משולשים', 'משולשי', 'triangle'],
  cube: ['קוביה', 'קוביית', 'קוביות', 'cube', 'cubes', 'square', 'squares'],
  handful: ['חופן', 'חופנים', 'handful'],
  scoop: ['סקופ', 'סקופים', 'scoop', 'scoops'],
  plate: ['צלחת', 'צלחות', 'plate', 'plates'],
  bowl: ['קערה', 'קערת', 'קערות', 'bowl', 'bowls'],
  serving: ['מנה', 'מנת', 'מנות', 'serving', 'servings', 'portion'],
  can: ['פחית', 'פחיות', 'can', 'cans'],
  bottle: ['בקבוק', 'בקבוקים', 'bottle', 'bottles'],
  bag: ['שקית', 'שקיות', 'bag', 'bags', 'packet'],
  pack: ['חבילה', 'חבילת', 'חבילות', 'אריזה', 'אריזת', 'pack', 'package'],
  bite: ['ביס', 'ביסים', 'bite', 'bites'],
  sip: ['שלוק', 'שלוקים', 'לגימה', 'sip', 'sips'],
  piece: ['יחידה', 'יחידות', 'יח', 'piece', 'pieces', 'pcs', 'חתיכה', 'חתיכות', 'פיסה', 'נתח', 'נתחים', 'נתחי'],
};
UNIT_WORDS.pack.push('גביע', 'גביעים', 'גביעי', 'pot', 'pots');
for (const [u, words] of Object.entries(PACK.units)) UNIT_WORDS[u].push(...words);
// a measure of several words ("cuillère à soupe", "sendok makan") is read as ONE word: its spaces become "_"
const UNIT_PHRASES = [];
const UNIT_OF = new Map();
for (const [u, words] of Object.entries(UNIT_WORDS)) {
  for (const w of words) {
    const n = normalizeText(w);
    if (n.includes(' ')) UNIT_PHRASES.push(n);
    if (!UNIT_OF.has(n.replace(/ /g, '_'))) UNIT_OF.set(n.replace(/ /g, '_'), u);
  }
}
UNIT_PHRASES.sort((a, b) => b.length - a.length);
// "ופרוסת", "וכוס", "וכף": a unit word with the conjunction glued to it
// the conjunction glued to a word: Hebrew ו ("וכוס"), Arabic و ("وكوب")
const glued = (w) => !!w && (w[0] === 'ו' || (w[0] === 'و' && w.length > 2));
const unitOf = (w) => UNIT_OF.get(w) || (glued(w) ? UNIT_OF.get(w.slice(1)) : undefined);
// (a lone "pound" is not an amount: "pound cake"; "a pound of" carries its number)
const NEEDS_NUMBER = new Set(['g', 'ml', 'oz', 'floz', 'lb']);
// grams in one unit of weight or volume (a millilitre is read as a gram)
const GRAMS_PER = { g: 1, kg: 1000, ml: 1, l: 1000, oz: 28.3495, floz: 29.5735, lb: 453.592 };
const WEIGHT_UNITS = new Set(Object.keys(GRAMS_PER));

// A weight or volume in brackets after a food is that food's real amount, and wins over the household measure written
// in front of it: "כוס אורז (160 גרם)" is 160 g of rice, not one cup. The brackets are dropped by normalizeText, so
// the weight is marked first.
const BRACKET_WEIGHT = /[(（]\s*(\d+(?:[.,]\d+)?)\s*([^\d()（）]{1,14}?)\.?\s*[)）]/g;
function markBracketWeights(text) {
  return String(text).replace(BRACKET_WEIGHT, (match, number, unit) => {
    const words = normalizeText(`1 ${unit}`).split(' ');
    if (words.length < 2 || !WEIGHT_UNITS.has(unitOf(words.slice(1).join('_')))) return match;
    return ` ${PAREN} ${number} ${unit} `;
  });
}
const nzSet = (list) => new Set(list.map((w) => normalizeText(w)));
const withPack = (set, key) => { for (const w of PACK.lists[key]) set.add(normalizeText(w)); return set; };
const HEAPED = withPack(nzSet(['גדושה', 'גדושות', 'heaped', 'heaping']), 'heaped');

const SANDWICH_WORDS = withPack(nzSet(['סנדוויץ', 'סנדויץ', 'sandwich', 'כריך']), 'sandwich');
const DESCRIPTOR_WORDS = withPack(nzSet([
  'אפוי', 'אפויה', 'אפויים', 'צלוי', 'צלויה', 'צלויים', 'מוקפץ', 'מוקפצים', 'מאודה', 'מאודים', 'חתוך', 'חתוכים', 'הגריל',
  'בקופסה', 'מפורק', 'מלאה', 'מלאים', 'מלא', 'רזה', 'שלמה', 'טריה', 'טרי', 'ירוק', 'ישראלי', 'ביתי', 'בצד', 'שייק',
  'baked', 'grilled', 'roasted', 'steamed', 'boiled', 'fried', 'raw', 'fresh', 'lean', 'whole', 'sliced', 'chopped', 'cooked', 'plain', 'homemade',
  'scrambled', 'poached', 'toasted', 'shredded', 'diced',
]), 'descriptors');
const FILLER = withPack(nzSet(['של', 'of', 'מ', 'מן', 'ה']), 'of');
const NEGATORS = withPack(nzSet(['בלי', 'ללא', 'ובלי', 'וללא', 'without', 'no', 'חוץ', 'except', 'excluding', 'minus']), 'negators');
const ALT_CONNECTORS = withPack(nzSet(['או', 'or', 'nor']), 'alt');
const NEG_CONNECTORS = withPack(withPack(nzSet(['ו', 'או', 'גם', 'ולא', 'and', 'or', 'nor', 'n']), 'negConnectors'), 'alt');
const NOT_WORDS = withPack(nzSet(['לא', 'not']), 'notWords');
const NEG_POST = withPack(new Set(), 'negPost');
// a number written as a word in one of the packs is never the start of a food (Urdu "تین" is three, whatever a name says)
const PACK_NUMBERS = new Set(Object.keys(PACK.maps.numbers).map((w) => normalizeText(w)));
const WITH_WORDS = withPack(nzSet(['עם', 'with', 'w', 'ועם']), 'with');
const WITH_POST = withPack(new Set(), 'withPost');
// words that never start a food: "with", "and", "of", "the", "without", "or" of every language
const STOPWORDS = withPack(withPack(withPack(withPack(withPack(withPack(nzSet(['עם', 'של', 'על', 'את', 'או', 'גם', 'ללא', 'בלי', 'ובלי', 'וללא', 'with', 'and', 'or', 'of', 'the', 'in', 'on', 'without', 'plus', 'w', 'n']), 'stopwords'), 'with'), 'of'), 'alt'), 'negConnectors'), 'negators');
const FRIED = withPack(nzSet(['מטוגן', 'מטוגנת', 'מטוגנים', 'מטוגנות', 'בשמן', 'fried', 'deep']), 'fried');
// "and a half": a glued word ("וחצי", "ونصف") or two words ("y medio", "et demi"); the first word of a pair -> the second ones
const ANDHALF = withPack(nzSet(['וחצי']), 'andHalf');
const ANDHALF_PAIRS = new Map([['ו', new Set(['חצי'])]]);
for (const pair of PACK.lists.andHalfPairs) {
  const [a, b] = normalizeText(pair).split(' ');
  if (!ANDHALF_PAIRS.has(a)) ANDHALF_PAIRS.set(a, new Set());
  ANDHALF_PAIRS.get(a).add(b);
}
const ANDHALF_SECONDS = new Set([...ANDHALF_PAIRS.values()].flatMap((x) => [...x]));

// lexicon (normalised the same way as the text)
const nz = (w) => normalizeText(w);
const PL = PACK.lists;
const LEX_WORDS = new Set([...LEX.verbs, ...LEX.time, ...LEX.places, ...LEX.connectors, ...LEX.fillers, ...LEX.states,
  ...PL.verbs, ...PL.time, ...PL.places, ...PL.connectors, ...PL.fillers, ...PL.states].flatMap((w) => nz(w).split(' ')));
const SIZE_OF = new Map([...Object.entries(LEX.sizes), ...Object.entries(PACK.maps.sizes)].map(([w, k]) => [nz(w), k]));
const AMOUNT_OF = new Map([...Object.entries(LEX.amounts), ...Object.entries(PACK.maps.amounts)].map(([w, k]) => [nz(w), k]));
const NEG_VERBS = new Set([...LEX.negationVerbs, ...PL.negVerbs].map(nz));
const NEG_ENDS = new Set([...LEX.negationEnds, ...PL.negEnds].map(nz));
const IDIOMS = [...LEX.idioms, ...PL.idioms].map(nz).sort((a, b) => b.length - a.length);
// words of the time/place lists, for "no" before them (Portuguese "no jantar" = at dinner)
const TIME_PLACE = new Set([...LEX.time, ...LEX.places, ...PL.time, ...PL.places].flatMap((w) => nz(w).split(' ')));
// the other written forms of a word (Hebrew prefixes; the case endings, articles and plurals of the other scripts)
const lexForms = (w) => (HEBREW.test(w) ? strippedForms(w) : formsOf(w));
const isLexicon = (w) => LEX_WORDS.has(w) || SIZE_OF.has(w) || AMOUNT_OF.has(w) || lexForms(w).some((s) => LEX_WORDS.has(s) || AMOUNT_OF.has(s) || SIZE_OF.has(s));
// everyday non-food words: never corrected into a food, never reported as "not understood"
const COMMON = new Set([...(LEX.commonWords || []), ...PL.commonWords].flatMap((w) => nz(w).split(' ')));
const isCommon = (w) => COMMON.has(w) || lexForms(w).some((s) => COMMON.has(s));
// words the spelling correction must not touch; unlike the everyday words they are still reported
const NEVER_CORRECTED = new Set((LEX.neverCorrected || []).map(nz));
const neverCorrected = (w) => NEVER_CORRECTED.has(w) || lexForms(w).some((s) => NEVER_CORRECTED.has(s));
const isLexiconWord = (w) => LEX_WORDS.has(w) || SIZE_OF.has(w) || AMOUNT_OF.has(w);
const sizeOf = (w) => SIZE_OF.get(w) || (glued(w) ? SIZE_OF.get(w.slice(1)) : undefined);
const amountOf = (w) => AMOUNT_OF.get(w) || (glued(w) ? AMOUNT_OF.get(w.slice(1)) : undefined);

function numberOf(tok) {
  if (/^\d+(\u0001\d+)?$/.test(tok)) return parseFloat(tok.replace('\u0001', '.'));
  if (/^\d+\u0002\d+$/.test(tok)) { const [a, b] = tok.split('\u0002').map(Number); return b ? a / b : null; }
  return null;
}

const PACK_HAN = new Set([
  ...Object.values(PL).flat(), ...Object.keys(PACK.maps.sizes), ...Object.keys(PACK.maps.amounts), ...Object.keys(PACK.maps.numbers),
  ...Object.keys(PACK.maps.numberPairs), ...Object.values(PACK.units).flat(),
].flatMap((w) => normalizeText(w).split(' ')).filter((w) => RE_HAN.test(w)));

// ── measures of one food: data/portions.js first, then what its source record publishes ──
// Source unit names (Ministry of Health in Hebrew, USDA/FNDDS in English) are sorted into the kinds the
// engine reads. Nothing here is invented: a kind a source does not publish is left empty.
const KIND_PATTERNS = [
  ['unit', /^יחידה( בינונית)?$|^1 (medium|regular|piece|patty|bar|fruit|item|egg|bagel|bun|roll|pita|tortilla|muffin|cookie|doughnut|sandwich|burrito|taco|nugget|olive|banana|avocado|apple|orange|pear|date|wing|drumstick|pretzel|pancake|waffle|croissant|kiwi|peach|plum|nectarine|tomato|potato|carrot|cucumber)\b/i],
  ['small', /^יחידה קטנה$|^1 small\b|^1 extra small\b/i],
  ['large', /^יחידה גדולה$|^1 large\b/i],
  ['servingSmall', /^מנה קטנה$/],
  ['servingMedium', /^מנה( בינונית)?$/],
  ['servingLarge', /^מנה גדולה$/],
  ['slice', /^פרוסה( בינונית)?$|^1 slice\b(?!,)|^1 piece, (nfs|medium pizza)$|^משולש$/i],
  ['cup', /^כוס$|^1 cup( \(8 fl oz\))?$|^1 serving 8 fl oz|^1 cup(?!,)/i],
  ['tbsp', /^כף$|^1 (tbsp|tablespoon)\b/i],
  ['tsp', /^כפית$|^1 (tsp|teaspoon)\b/i],
  ['can', /^פחית$|^1 can\b/i],
  ['bottle', /^בקבוק( קטן| בינוני)?$|^1 bottle\b/i],
  ['bag', /^שקית( קטנה)?$|^אריזה\/שקית קטנה$|^1 (bag|packet)\b/i],
  ['pack', /^אריזה$|^גביע$|^1 (package|container|individual container)\b/i],
  ['racc', /^1 RACC$/i],
  ['nlea', /^1 NLEA serving$/i],
  ['oz', /^1 oz$/i],
  ['liter', /^1 liter$/i],
  ['floz', /^1 fl oz$/i],
];
function sourceMeasures(food) {
  const M = {};
  if (!food) return M;
  for (const p of food.portions || []) {
    if (!(p.grams > 0)) continue;
    const tiny = /miniature|fun size|snack size|mini/i.test(p.unit);
    for (const [kind, re] of KIND_PATTERNS) {
      if (tiny && kind === 'unit') continue;
      if (re.test(p.unit) && M[kind] === undefined) { M[kind] = p.grams; break; }
    }
    // the smallest bag is the snack serving
    if (/^(שקית|אריזה\/שקית קטנה|שקית קטנה)$/.test(p.unit)) M.bag = Math.min(M.bag || Infinity, p.grams);
  }
  if (food.defaultPortion) M.default = food.defaultPortion.grams;
  return M;
}
// The serving taken when no amount is written (always marked assumed), in this order: the engine table,
// the source's default portion (FNDDS), its medium serving (Ministry of Health), the average of its small and
// large serving, the reference amount (RACC / NLEA), a snack bag, for energy-dense foods one ounce or a
// tablespoon, one piece, a can, a slice, a cup; else 100 g.
function servingOf(spec, M, kcal) {
  if (spec && spec.serving) return spec.serving;
  if (M.default) return M.default;
  if (M.servingMedium) return M.servingMedium;
  if (M.servingSmall && M.servingLarge) return (M.servingSmall + M.servingLarge) / 2;
  if (M.racc) return M.racc;
  if (M.nlea) return M.nlea;
  if (M.bag) return M.bag;
  if (kcal >= 400 && (M.oz || M.tbsp)) return M.oz || M.tbsp;
  const unit = (spec && spec.unit) || M.unit || (M.small && M.large ? (M.small + M.large) / 2 : M.small || M.large || null);
  if (unit && unit >= 5) return unit;
  if (M.can) return M.can;
  if ((spec && spec.slice) || M.slice) return (spec && spec.slice) || M.slice;
  const tb = (spec && spec.tbsp) || M.tbsp;
  if (tb && kcal >= 200) return 2 * tb; // spreads: two tablespoons
  const cup = (spec && spec.cup) || M.cup;
  if (cup && cup >= 20) return cup;
  if (M.oz) return M.oz;
  if (M.floz && kcal < 50) return M.floz; // a shot (espresso): the source publishes only 1 fl oz
  return null;
}

// A word that is a negator in English but not in some other language ("no" is Portuguese "in the": "no jantar comi arroz").
// The pack of that language lists it as notNegators; it stops being a negator in a sentence that has at least one word
// only that language's pack has ("jantar", "com", "uma").
const WORD_LANGS = new Map();
for (const [lang, p] of Object.entries(PACK.packs)) {
  for (const k of PACK.LISTS) {
    if (k === 'notNegators') continue;
    for (const w of (Array.isArray(p[k]) ? p[k] : PACK.words(p[k] || ''))) for (const x of normalizeText(w).split(' ')) {
      if (!WORD_LANGS.has(x)) WORD_LANGS.set(x, new Set());
      WORD_LANGS.get(x).add(lang);
    }
  }
}
const NOT_NEGATORS = Object.entries(PACK.packs).filter(([, p]) => p.notNegators).map(([lang, p]) => ({ lang, words: PACK.words(p.notNegators).map(normalizeText) }));
function notNegatorsFor(tokens) {
  const off = new Set();
  for (const { lang, words } of NOT_NEGATORS) {
    if (!words.some((w) => tokens.includes(w))) continue;
    if (tokens.some((t) => { const l = WORD_LANGS.get(t); return t.length >= 3 && l && l.size === 1 && l.has(lang); })) for (const w of words) off.add(w);
  }
  return off;
}

// ── the engine ────────────────────────────────────────────────────────────
// db: FOOD_DB ({ id, keys, cal, p, c, f, fb }); portions: data/portions.js;
// options.foods: the full records (foods.json), for the measures their sources publish.
function createEstimator(db, portions = [], options = {}) {
  const index = new Map();
  const nameToEntry = new Map();
  const hanWords = new Set();
  const hanSingle = new Set();
  const addIndex = (ei, words) => {
    if (!index.has(words[0])) index.set(words[0], []);
    index.get(words[0]).push({ ei, words });
  };
  // a name as the reader looks for it: as written, and (Russian, Arabic) with the case ending / the article cut
  const canon = (w) => { const sc = scriptOf(w); return sc === 'cyrillic' ? russianStem(w) : sc === 'arabic' ? stripArabicArticle(w) : w; };
  db.forEach((entry, ei) => {
    for (const key of entry.keys) {
      const words = tokenize(key);
      if (!words.length) continue;
      if (!nameToEntry.has(words.join(' '))) nameToEntry.set(words.join(' '), ei);
      addIndex(ei, words);
    }
    // the names in the ten other languages (docs/food-i18n.md): the same food, so the same grams
    for (const key of entry.more || []) {
      const words = tokenize(key);
      if (!words.length) continue;
      addIndex(ei, words);
      const stem = words.map(canon);
      if (stem.some((w, k) => w !== words[k])) addIndex(ei, stem);
      for (const w of words) if (RE_HAN.test(w)) { hanWords.add(w); if ([...w].length === 1 && !PACK_HAN.has(w)) hanSingle.add(w); }
    }
  });
  for (const alias of options.aliases || []) {
    const ei = db.findIndex((e) => e.id === alias.id);
    if (ei < 0) continue;
    for (const name of alias.names) {
      const words = tokenize(name);
      if (!words.length) continue;
      addIndex(ei, words);
      for (const w of words) if (RE_HAN.test(w)) { hanWords.add(w); if ([...w].length === 1 && !PACK_HAN.has(w)) hanSingle.add(w); }
    }
  }
  const segmentHan = hanWords.size ? createSegmenter([...hanWords, ...PACK_HAN], hanSingle) : null;

  const specOf = new Array(db.length).fill(null);
  for (const spec of portions) {
    for (const name of spec.keys) {
      const ei = nameToEntry.get(tokenize(name).join(' '));
      if (ei === undefined) throw new Error(`portions: no food named "${name}" in FOOD_DB`);
      specOf[ei] = spec;
    }
  }
  const foodById = new Map((options.foods || []).map((f) => [f.id, f]));
  const measuresOf = db.map((e) => sourceMeasures(foodById.get(e.id)));
  const servingFor = db.map((e, ei) => servingOf(specOf[ei], measuresOf[ei], e.cal));
  const idToEi = new Map(db.map((e, ei) => [e.id, ei]));

  // first words of food names, by first letter, for the spelling correction
  const firstWords = new Map();
  for (const w of index.keys()) {
    if (w.length < 3 || numberOf(w) !== null || RE_HAN.test(w)) continue;
    const k = w[0];
    if (!firstWords.has(k)) firstWords.set(k, []);
    firstWords.get(k).push(w);
  }

  const breadEi = nameToEntry.get('לחם');
  const breadEntries = new Set(['לחם', 'לחם מלא', 'לחם לבן', 'לחם שיפון', 'לחם כהה', 'פיתה', 'לחמניה', 'טוסט', 'חלה', 'bread'].map((n) => nameToEntry.get(n)).filter((x) => x !== undefined));
  const sandwichEntries = new Set(db.map((e, ei) => (e.keys.some((k) => tokenize(k).some((w) => SANDWICH_WORDS.has(w))) ? ei : -1)).filter((x) => x >= 0));
  const eggEntry = nameToEntry.get('ביצים');
  const omeletteEntries = new Set(['חביתה', 'omelette', 'omelet'].map((n) => nameToEntry.get(n)).filter((x) => x !== undefined));
  const spread = new Set(LEX.negationSpreadIds.map((id) => idToEi.get(id)).filter((x) => x !== undefined));
  const drinkEis = new Set(LEX.milkInDrink.drinks.map((id) => idToEi.get(id)).filter((x) => x !== undefined));
  const milkEis = new Set(LEX.milkInDrink.milks.map((id) => idToEi.get(id)).filter((x) => x !== undefined));
  const fryOilEi = idToEi.get(LEX.fryingOil.id);
  const oilEis = new Set(db.map((e, ei) => (e.keys.some((k) => /^(שמן|oil)\b|\boil$/.test(k)) ? ei : -1)).filter((x) => x >= 0));

  function matchWords(tokens, i, firstForms) {
    let best = null;
    for (const form of firstForms) {
      const bucket = index.get(form);
      if (!bucket) continue;
      for (const cand of bucket) {
        const n = cand.words.length;
        if (i + n > tokens.length) continue;
        let ok = true;
        for (let j = 1; j < n && ok; j++) ok = tokens[i + j] !== BREAK && morphVariants(tokens[i + j]).includes(cand.words[j]);
        if (!ok) continue;
        if (!best || n > best.len || (n === best.len && cand.ei < best.ei)) best = { len: n, ei: cand.ei };
      }
    }
    return best;
  }
  function matchAt(tokens, i) {
    const first = tokens[i];
    if (first === BREAK || numberOf(first) !== null || PACK_NUMBERS.has(first) || STOPWORDS.has(first)) return null;
    // the word as written wins over its plural/singular relatives ("פירה" is mashed potato, not "פירות"), unless a
    // relative starts a longer food name
    const exact = matchWords(tokens, i, [first]);
    const viaForms = matchWords(tokens, i, morphVariants(first).slice(1));
    let found = viaForms && (!exact || viaForms.len > exact.len) ? viaForms : exact;
    if (!found && HEBREW.test(first)) {
      const forms = [];
      for (const s of strippedForms(first)) for (const v of morphVariants(s)) if (!forms.includes(v)) forms.push(v);
      found = matchWords(tokens, i, forms);
    }
    return found;
  }
  // One wrong letter in a word of 4–6 letters, up to two in 7 or more, same first letter, and only ONE food word
  // it can be. Never a known non-food word, a number, a unit or a connector.
  function fuzzyAt(tokens, i) {
    const w = tokens[i];
    if (RE_HAN.test(w)) return null;
    const sc = scriptOf(w);
    const strict = sc === 'arabic' || sc === 'devanagari' || sc === 'bengali'; // folded spellings are exact already: one wrong letter, long words only
    if (w.length < (strict ? 5 : 4) || numberOf(w) !== null || Object.hasOwn(NUMBER_WORDS, w) || ANDHALF_SECONDS.has(w) || /\d/.test(w) || STOPWORDS.has(w) || unitOf(w) || isLexicon(w) || isCommon(w) || neverCorrected(w) || NEGATORS.has(w) || DESCRIPTOR_WORDS.has(w)) return null; // "plain" is not "pain"
    const max = !strict && w.length >= 7 ? 2 : 1;
    let bestD = Infinity; let words = [];
    for (const cand of firstWords.get(w[0]) || []) {
      if (Math.abs(cand.length - w.length) > max) continue;
      const d = levenshtein(w, cand);
      if (d === 0 || d > max) continue;
      if (d < bestD) { bestD = d; words = [cand]; } else if (d === bestD) words.push(cand);
    }
    if (words.length !== 1) return null;
    const copy = tokens.slice(); copy[i] = words[0];
    const m = matchWords(copy, i, [words[0]]);
    return m ? { ...m, fuzzy: true, written: w } : null;
  }

  function findFoods(tokens, noNegator = new Set()) {
    const foods = [];
    const negated = [];
    const taken = new Array(tokens.length).fill(false);
    let neg = null; // { kind: 'word' | 'verb', lastEi, gapOk }
    let i = 0;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t === BREAK) { neg = null; i++; continue; }
      if (neg && neg.kind === 'verb' && NEG_ENDS.has(t)) { neg = null; i++; continue; }
      // "לא אכלתי", "didn't have", "did not eat": nothing after it counts until "רק"/"אבל" or the clause ends
      // negation written AFTER the food (Bengali "চিনি ছাড়া", Hindi "रोटी नहीं"): the food just before it is the one denied,
      // and the foods joined to it by "and"/"or" ("দুধ বা চিনি ছাড়া")
      if (NEG_POST.has(t)) {
        taken[i] = true;
        let last = foods[foods.length - 1];
        // "ज़्यादा चावल नहीं" is "not much rice": a small amount (findQuantities), the food stays
        const lead = last && FILLER.has(tokens[last.start - 1]) ? last.start - 2 : last && last.start - 1;
        if (last && i - last.end <= 2 && !tokens.slice(last.end, i).includes(BREAK) && amountOf(tokens[lead]) !== 'lot') {
          for (;;) {
            foods.pop(); negated.push({ start: last.start, end: last.end, ei: last.ei });
            const before = foods[foods.length - 1];
            if (!(before && last.start - before.end === 1 && NEG_CONNECTORS.has(tokens[last.start - 1]))) break;
            last = before;
          }
        }
        i++; continue;
      }
      if (NOT_WORDS.has(t) && tokens[i + 1] && NEG_VERBS.has(tokens[i + 1])) { neg = { kind: 'verb' }; taken[i] = true; i += 2; continue; }
      if (NEG_VERBS.has(t) && /^(didnt|dont|never|havent|didn)$/.test(t)) { neg = { kind: 'verb' }; i++; continue; }
      if (t === 'did' && tokens[i + 1] === 'not') { neg = { kind: 'verb' }; i += 2; continue; }
      // "not much rice" is a small amount, not a negation
      if (NOT_WORDS.has(t) && amountOf(tokens[i + 1]) === 'lot') { i++; continue; }
      if (NEGATORS.has(t) && !noNegator.has(t) && !(t === 'no' && TIME_PLACE.has(tokens[i + 1]))) { neg = { kind: 'word', first: true, alt: false }; i++; continue; }
      let m = matchAt(tokens, i);
      if (m && m.len === 1 && isLexiconWord(t)) m = null; // "מול", "כפול", "לים": known non-food words are never a food
      if (!m && !isLexicon(t) && !(neg && neg.kind === 'word')) m = fuzzyAt(tokens, i);
      if (m) {
        let negateThis = false;
        if (neg && neg.kind === 'verb') negateThis = true;
        else if (neg && neg.kind === 'word') {
          if (neg.first) negateThis = true;
          else negateThis = neg.alt || spread.has(m.ei);
        }
        for (let k = i; k < i + m.len; k++) taken[k] = true;
        if (negateThis) {
          negated.push({ start: i, end: i + m.len, ei: m.ei });
          if (neg.kind === 'word') neg = { kind: 'word', first: false, alt: false, joined: false };
        } else {
          if (neg && neg.kind === 'word') neg = null;
          foods.push({ start: i, end: i + m.len, ei: m.ei, fuzzy: !!m.fuzzy, written: m.written || null });
        }
        i += m.len;
        continue;
      }
      if (neg && neg.kind === 'word' && !neg.first) {
        // after a negated food: only a connector keeps the negation going ("בלי חלב וסוכר", "no milk or sugar")
        if (ALT_CONNECTORS.has(t)) neg.alt = true;
        else if (!NEG_CONNECTORS.has(t)) neg = null;
      }
      i++;
    }
    return { foods, taken, negated };
  }

  // Quantity groups from the words that are not part of a food name.
  function findQuantities(tokens, taken) {
    const groups = [];
    let i = 0;
    const free = (k) => tokens[k] !== undefined && !taken[k] && tokens[k] !== BREAK;
    // "and a half" at k: how many words it takes (0 = none): "וחצי", "ونصف" (one word), "y medio", "et demi" (two)
    const halfAt = (k) => {
      if (!free(k)) return 0;
      if (ANDHALF.has(tokens[k])) return 1;
      const seconds = ANDHALF_PAIRS.get(tokens[k]);
      return seconds && free(k + 1) && seconds.has(tokens[k + 1]) ? 2 : 0;
    };
    while (i < tokens.length) {
      if (taken[i] || tokens[i] === BREAK) { i++; continue; }
      const tok = tokens[i];
      if (tok === PAREN) {
        const v = numberOf(tokens[i + 1] || '');
        const u = unitOf(tokens[i + 2] || '');
        if (v !== null && WEIGHT_UNITS.has(u)) { groups.push({ start: i, end: i + 3, value: v, unit: u, paren: true }); i += 3; } else i++;
        continue;
      }
      if (i > 0 && taken[i - 1] && (tok === 'וחצי' || (!HEBREW.test(tok) && halfAt(i) && !taken[i + halfAt(i)]))) { const h = halfAt(i) || 1; groups.push({ start: i, end: i + h, value: 1.5, afterOnly: true }); i += h; continue; }
      const bare = Object.hasOwn(NUMBER_WORDS, tok) ? tok : ((tok[0] === 'ו' && tok.length > 2) || (tok[0] === 'و' && tok.length > 3) ? tok.slice(1) : tok);
      // "לא הרבה X" is a small amount, not a negation
      if (NOT_WORDS.has(tok) && free(i + 1) && amountOf(tokens[i + 1]) === 'lot') { groups.push({ start: i, end: i + 2, amount: 'little' }); i += 2; continue; }
      let amount = amountOf(tok);
      if (amount === 'lot') {
        // "ज़्यादा चावल नहीं": a food between a "much" word and a negation written after it is "not much"
        let k = i + 1;
        while (k < tokens.length && tokens[k] !== BREAK && !NEG_POST.has(tokens[k]) && (taken[k] || FILLER.has(tokens[k]))) k++;
        if (k > i + 1 && NEG_POST.has(tokens[k])) amount = 'little';
      }
      if (amount) {
        // "כמה ביסים", "קצת חלב": the amount word may lead a unit
        const u = free(i + 1) ? unitOf(tokens[i + 1]) : undefined;
        if (amount === 'few' && u) { groups.push({ start: i, end: i + 2, value: LEX.fewPieces, unit: u, assumed: true }); i += 2; continue; }
        groups.push({ start: i, end: i + 1, amount }); i++; continue;
      }
      let value = numberOf(tok);
      let isWord = false;
      const pair = free(i + 1) ? NUMBER_PAIRS[`${bare} ${tokens[i + 1]}`] : undefined;
      let p = i;
      if (pair !== undefined) { value = pair; isWord = true; p = i + 2; } else {
        if (value === null && NUMBER_WORDS[bare] !== undefined && !WEAK_NUMBER_WORDS.has(bare)) { value = NUMBER_WORDS[bare]; isWord = true; }
        if (value === null && WEAK_NUMBER_WORDS.has(tok) && free(i + 1) && unitOf(tokens[i + 1])) { value = 1; isWord = true; }
        if (value !== null) p = i + 1;
      }
      if (value !== null) {
        if (!isWord && free(p) && /^\d+\u0002\d+$/.test(tokens[p]) && Number.isInteger(value)) { value += numberOf(tokens[p]); p++; }
        const h0 = halfAt(p);
        if (h0) { value += 0.5; p += h0; }
        let unit = null; let heaped = false;
        if (free(p) && FILLER.has(tokens[p]) && free(p + 1) && unitOf(tokens[p + 1])) p++; // "a cup of", "half a pita" handled below
        if (free(p) && (tokens[p] === 'a' || tokens[p] === 'an') && free(p + 1)) p++;
        const u = free(p) ? unitOf(tokens[p]) : undefined;
        if (u) {
          unit = u; p++;
          if (free(p) && HEAPED.has(tokens[p])) { heaped = true; p++; }
          // "una taza y media", "一杯半", "2 cups and a half": a half after the measure (not for Hebrew: "2 כוסות וחצי" keeps its reading)
          const h1 = HEBREW.test(tokens[p] || '') ? 0 : halfAt(p);
          if (h1) { value += 0.5; p += h1; }
        }
        groups.push({ start: i, end: p, value, unit, heaped, word: isWord });
        i = p;
        continue;
      }
      const u = unitOf(tok);
      if (u && u !== 'piece' && !NEEDS_NUMBER.has(u)) {
        // "כף טחינה", "פחית קולה", "צלחת אורז", "ופרוסת לחם" = one of them; "כוס וחצי" = one and a half
        let end = i + 1; let v = 1; let heaped = false;
        if (HEAPED.has(tokens[end]) && free(end)) { heaped = true; end++; }
        const h2 = halfAt(end);
        if (h2) { v = 1.5; end += h2; }
        groups.push({ start: i, end, value: v, unit: u, heaped });
        i = end;
        continue;
      }
      // "פיתה וחצי": a lone "וחצי" right after a food adds half to it
      if (ANDHALF.has(tok)) { groups.push({ start: i, end: i + 1, value: 1.5, afterOnly: true }); i++; continue; }
      i++;
    }
    return groups;
  }

  // Sizes and states written next to a food ("בננה קטנה", "large coffee", "חזה עוף מטוגן").
  function findModifiers(foods, tokens, taken) {
    for (const f of foods) {
      for (const k of [f.end, f.end + 1, f.start - 1]) {
        if (k < 0 || k >= tokens.length || taken[k] || tokens[k] === BREAK) continue;
        if (k === f.end + 1 && !(DESCRIPTOR_WORDS.has(tokens[f.end]) || FRIED.has(tokens[f.end]))) continue;
        const s = sizeOf(tokens[k]);
        if (s && !f.size) { f.size = s; f.sizeAt = k; }
        if (FRIED.has(tokens[k]) && k >= f.start - 1) f.fried = true;
      }
    }
  }

  // Each quantity belongs to at most one food, in the same clause: the one right after it ("200 גרם חזה עוף");
  // a food with nothing in front takes the quantity right behind it ("אורז 150 גרם"). When EVERY food of a
  // clause has a quantity right behind it, the clause is written food-first and those are used.
  function attach(foods, groups, tokens) {
    const clauseOf = []; let c = 0;
    for (let k = 0; k < tokens.length; k++) { if (tokens[k] === BREAK) c++; clauseOf.push(c); }
    const used = new Set();
    const skippable = (w) => w === 'a' || w === 'an' || FILLER.has(w) || DESCRIPTOR_WORDS.has(w) || FRIED.has(w) || !!sizeOf(w);
    const gapOk = (from, to) => {
      if (to < from) return false;
      if (to - from > 2) return false;
      for (let k = from; k < to; k++) if (!skippable(tokens[k])) return false;
      return true;
    };
    const same = (g, f) => clauseOf[g.start] === clauseOf[f.start];
    const beforeOf = (f) => groups.findIndex((x, gi) => !used.has(gi) && !x.afterOnly && same(x, f) && x.end <= f.start && gapOk(x.end, f.start));
    const afterOf = (f) => groups.findIndex((x, gi) => !used.has(gi) && same(x, f) && x.start >= f.end && gapOk(f.end, x.start));
    const take = (f, gi) => { if (gi >= 0) { used.add(gi); f.qty = groups[gi]; } };
    // a weight in brackets belongs to the food it follows; the measure written in front of that food is the same amount
    groups.forEach((g, gi) => {
      if (!g.paren) return;
      const f = [...foods].reverse().find((x) => same(g, x) && x.end <= g.start);
      if (!f || f.qty) return;
      take(f, gi);
      const front = beforeOf(f);
      if (front >= 0) used.add(front);
    });
    const clauses = [...new Set(foods.map((f) => clauseOf[f.start]))];
    for (const cl of clauses) {
      const fs = foods.filter((f) => clauseOf[f.start] === cl);
      const behind = fs.map((f) => groups.findIndex((x) => same(x, f) && x.start >= f.end && gapOk(f.end, x.start)));
      const foodFirst = fs.length > 1 && behind.every((gi) => gi >= 0) && new Set(behind).size === behind.length;
      for (const f of fs) if (!f.qty) take(f, foodFirst ? afterOf(f) : beforeOf(f));
      for (const f of fs) if (!f.qty) { if (foodFirst) take(f, beforeOf(f)); else take(f, afterOf(f)); }
    }
    return used;
  }

  // quantity + the food's measures → grams
  //   assumed  the amount (or the size of the measure) was not written; basis says where the grams came from:
  //   'written' · 'unit' · 'measure' · 'serving' · 'default' · 'count-ignored' · 'grams-implied' · 'estimate'
  function toGrams(qty, ei, size) {
    const S = specOf[ei] || {};
    const M = measuresOf[ei];
    const serving = servingFor[ei];
    const unitW = S.unit || M.unit || (M.small && M.large ? (M.small + M.large) / 2 : M.small || M.large || null);
    const measure = (grams, known) => ({ grams, assumed: !known, basis: 'measure' });
    const plain = () => (serving ? { grams: serving, assumed: true, basis: 'serving' } : { grams: 100, assumed: true, basis: 'default' });
    let r;
    if (qty && qty.paren) return { grams: qty.value * GRAMS_PER[qty.unit], assumed: false, basis: 'written' };
    if (!qty) r = plain();
    else if (qty.amount) {
      const base = plain();
      r = qty.amount === 'few' ? (unitW ? { grams: LEX.fewPieces * unitW, assumed: true, basis: 'estimate' } : { ...base, basis: 'estimate' })
        : { grams: base.grams * LEX.amountFactor[qty.amount], assumed: true, basis: 'estimate' };
    } else {
      const v = qty.value;
      const cup = S.cup || M.cup;
      const tbsp = S.tbsp || M.tbsp || (S.tsp || M.tsp ? (S.tsp || M.tsp) * 3 : null);
      const tsp = S.tsp || M.tsp || (tbsp ? tbsp / 3 : null);
      const sv = serving || null;
      switch (qty.unit) {
        case 'g': case 'kg': case 'ml': case 'l': case 'oz': case 'floz': case 'lb': r = { grams: v * GRAMS_PER[qty.unit], assumed: false, basis: 'written' }; break;
        case 'tbsp': r = tbsp ? measure(v * tbsp, true) : measure(v * 15, false); break;
        case 'tsp': r = tsp ? measure(v * tsp, true) : measure(v * 5, false); break;
        case 'cup': r = cup ? measure(v * cup, true) : measure(v * 240, false); break;
        case 'slice': { const sl = S.slice || M.slice; r = sl ? measure(v * sl, true) : measure(v * (unitW || 30), false); break; }
        case 'cube': r = S.cube ? measure(v * S.cube, true) : measure(v * 5, false); break;
        case 'handful': r = measure(v * 30, false); break;
        case 'scoop': r = S.scoop ? measure(v * S.scoop, true) : { ...plain(), basis: 'count-ignored' }; break;
        case 'plate': r = measure(v * (M.servingLarge || (sv ? sv * 2 : 300)), false); break;
        case 'bowl': r = measure(v * (sv ? sv * 1.5 : 300), false); break;
        case 'serving': r = sv ? measure(v * sv, !!(M.servingMedium || M.default || S.serving)) : measure(v * 100, false); break;
        case 'can': r = M.can ? measure(v * M.can, true) : measure(v * 330, false); break;
        case 'bottle': r = M.bottle ? measure(v * M.bottle, true) : measure(v * 500, false); break;
        case 'bag': r = M.bag ? measure(v * M.bag, true) : measure(v * (sv || 50), false); break;
        case 'pack': r = M.pack || M.bag ? measure(v * (M.pack || M.bag), true) : measure(v * (sv || 100), false); break;
        case 'bite': r = measure(v * 15, false); break;
        case 'sip': r = measure(v * 30, false); break;
        default:
          // "200 חזה עוף": 200 whole breasts is not what anyone means; a count that would weigh over 1.5 kg is grams
          if (unitW && !(v >= 20 && !qty.word && v * unitW > 1500)) r = { grams: v * unitW, assumed: !!qty.assumed || (!S.unit && !M.unit), basis: 'unit' };
          // a bare number of 20 or more for a food that is not counted in pieces is grams ("150 אורז")
          else if (v >= 20 && !qty.word) r = { grams: v, assumed: false, basis: 'grams-implied' };
          else r = { ...plain(), basis: 'count-ignored' };
      }
      if (qty.heaped) r = { grams: r.grams * 1.5, assumed: true, basis: r.basis };
      if (qty.assumed) r.assumed = true;
    }
    if (size && size !== 'medium') {
      const bySource = size === 'small' ? M.small || M.servingSmall : size === 'large' ? M.large || M.servingLarge : null;
      if (bySource && (!qty || (qty.value && !qty.unit))) r = { grams: bySource * (qty && qty.value ? qty.value : 1), assumed: !qty, basis: 'measure' };
      else r = { grams: r.grams * LEX.sizeFactor[size], assumed: true, basis: r.basis };
    }
    return r;
  }

  function parse(text) {
    let norm = ` ${normalizeText(markBracketWeights(text))} `;
    for (const id of IDIOMS) norm = norm.split(` ${id} `).join(' ');
    for (const p of UNIT_PHRASES) {
      norm = norm.split(` ${p} `).join(` ${p.replace(/ /g, '_')} `);
      if (/^[؀-ۿ]/.test(p)) norm = norm.split(` و${p} `).join(` و ${p.replace(/ /g, '_')} `);
    }
    let tokens = [];
    for (const w of norm.split(' ')) if (w && !(w === BREAK && (!tokens.length || tokens[tokens.length - 1] === BREAK))) tokens.push(w);
    while (tokens.length && tokens[tokens.length - 1] === BREAK) tokens.pop();
    if (segmentHan) tokens = tokens.flatMap((w) => (RE_HAN.test(w) ? segmentHan(w) : [w]));
    if (!tokens.length) return { foods: [], unmatched: [], without: [] };
    const { foods, taken, negated } = findFoods(tokens, notNegatorsFor(tokens));
    const without = negated.map((f) => tokens.slice(f.start, f.end).join(' '));
    if (!foods.length) return { foods: [], unmatched: [], without };
    const groups = findQuantities(tokens, taken);
    findModifiers(foods, tokens, taken);
    attach(foods, groups, tokens);

    const inGroup = new Set();
    for (const g of groups) for (let k = g.start; k < g.end; k++) inGroup.add(k);
    for (const f of foods) if (f.sizeAt !== undefined) inGroup.add(f.sizeAt);
    const unmatched = tokens.filter((w, k) => w !== BREAK && w !== PAREN && !taken[k] && !inGroup.has(k) && (RE_HAN.test(w) ? w.length >= 2 : w.length >= 3)
      && numberOf(w) === null && !/^\d/.test(w) && !unitOf(w) && !STOPWORDS.has(w) && !FILLER.has(w) && !NEGATORS.has(w)
      && !NEG_POST.has(w) && !WEAK_NUMBER_WORDS.has(w) && !SANDWICH_WORDS.has(w) && !DESCRIPTOR_WORDS.has(w) && !FRIED.has(w) && !HEAPED.has(w) && !isLexicon(w) && !isCommon(w));

    let kept = foods;
    if (eggEntry !== undefined && foods.some((f) => f.ei === eggEntry)) kept = foods.filter((f) => !omeletteEntries.has(f.ei));

    const out = kept.map((f) => {
      let g = toGrams(f.qty, f.ei, f.size);
      // "קפה עם חלב": milk in a coffee or tea, with no amount written, is a dash, not a glass
      if (!f.qty && milkEis.has(f.ei)) {
        const before = kept.some((o) => o !== f && o.end <= f.start && drinkEis.has(o.ei)) || (WITH_POST.has(tokens[f.end]) && kept.some((o) => o.start >= f.end && drinkEis.has(o.ei)));
        // (Arabic glues "with the" to the food: "شاي بالحليب")
        const withWord = WITH_WORDS.has(tokens[f.start - 1]) || (WITH_POST.has(tokens[f.end]) && kept.some((o) => o.start >= f.end && drinkEis.has(o.ei))) || tokens[f.start].startsWith('ו') === false && /^עם/.test(tokens[f.start - 1] || '')
          || /^بال.{2,}$/u.test(tokens[f.start]);
        if (before && withWord) g = { grams: LEX.milkInDrink.grams, assumed: true, basis: 'estimate' };
      }
      return { entry: db[f.ei], ei: f.ei, fried: f.fried, grams: Math.round(g.grams * 10) / 10, quantityAssumed: g.assumed, basis: g.basis, fuzzy: f.fuzzy, written: f.written, name: tokens.slice(f.start, f.end).join(' ') };
    });

    // "חזה עוף מטוגן": a fried food whose own name is not the fried version gets frying oil, assumed
    if (fryOilEi !== undefined && !kept.some((f) => oilEis.has(f.ei))) {
      for (const f of out.filter((x) => x.fried && !/מטוגן|fried|שניצל|schnitzel/.test(x.entry.keys.join(' ')))) {
        out.push({ entry: db[fryOilEi], ei: fryOilEi, grams: Math.round(f.grams * LEX.fryingOil.share * 10) / 10, quantityAssumed: true, basis: 'estimate', fuzzy: false, written: null, name: '' });
      }
    }

    // "סנדוויץ׳ טונה" is the filling between bread: two slices are added (assumed) unless a bread is named or the
    // food is itself a sandwich ("כריך טונה", "tuna sandwich").
    if (breadEi !== undefined && tokens.some((t) => SANDWICH_WORDS.has(t)) && !kept.some((f) => breadEntries.has(f.ei) || sandwichEntries.has(f.ei))) {
      const slice = (specOf[breadEi] && specOf[breadEi].slice) || 30;
      out.push({ entry: db[breadEi], ei: breadEi, grams: 2 * slice, quantityAssumed: true, basis: 'default', fuzzy: false, written: null, name: '' });
    }
    for (const o of out) { delete o.ei; delete o.fried; }
    return { unmatched, foods: out, without };
  }

  const englishNameOf = (entry) => entry.keys.find((k) => /^[a-zA-Z0-9 %'\-\/().]+$/.test(k)) || null;

  function estimate(text) {
    const { foods, unmatched, without } = parse(text);
    if (!foods.length) return null;
    const total = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    for (const f of foods) {
      const k = f.grams / 100;
      total.calories += f.entry.cal * k;
      total.protein += f.entry.p * k;
      total.carbs += f.entry.c * k;
      total.fat += f.entry.f * k;
      total.fiber += (f.entry.fb || 0) * k;
    }
    return {
      calories: Math.round(total.calories),
      protein: Math.round(total.protein),
      carbs: Math.round(total.carbs),
      fat: Math.round(total.fat),
      fiber: Math.round(total.fiber),
      source: 'database',
      englishName: foods.map((f) => englishNameOf(f.entry)).filter(Boolean).join(' + ') || null,
      items: foods.map((f) => ({
        name: englishNameOf(f.entry) || f.entry.keys[0], nameHe: f.entry.keys[0], grams: f.grams, quantityAssumed: f.quantityAssumed, basis: f.basis,
        ...(f.fuzzy ? { fuzzy: true, written: f.written } : {}),
      })),
      quantityAssumed: foods.some((f) => f.quantityAssumed),
      unmatched: [...new Set(unmatched)],
      ...(without && without.length ? { without } : {}),
    };
  }

  function measureGrams(id, kind) {
    const ei = idToEi.get(id);
    if (ei === undefined) return null;
    const S = specOf[ei] || {};
    const M = measuresOf[ei];
    if (kind === 'unit') return S.unit || M.unit || (M.small && M.large ? (M.small + M.large) / 2 : M.small || M.large || null);
    if (kind === 'tbsp') return S.tbsp || M.tbsp || (S.tsp || M.tsp ? (S.tsp || M.tsp) * 3 : null);
    if (kind === 'tsp') return S.tsp || M.tsp || (S.tbsp || M.tbsp ? (S.tbsp || M.tbsp) / 3 : null);
    if (kind === 'slice') return S.slice || M.slice || null;
    if (kind === 'cup') return S.cup || M.cup || null;
    if (kind === 'scoop') return S.scoop || null;
    return null;
  }

  return { parse, estimate, tokenize, measureGrams, portionOf: (entry) => { const ei = db.indexOf(entry); if (ei < 0) return null; const s = specOf[ei]; const sv = servingFor[ei]; return s || sv ? { ...(s || {}), serving: (s && s.serving) || sv || undefined } : null; } };
}

function levenshtein(a, b) {
  const m = a.length; const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);
    prev = cur;
  }
  return prev[n];
}

module.exports = { createEstimator, normalizeText, tokenize, morphVariants, DESCRIPTOR_WORDS, levenshtein };
