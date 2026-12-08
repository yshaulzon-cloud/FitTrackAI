// Daily meal plans organised by calorie ranges (30 plans × 5 meals).
//
// Since Dec 2026 (task 15) every meal is written as foods with explicit weights, and its calories, protein,
// carbs and fat are COMPUTED from the food database (data/foods, via utils/foodText.js) when this module loads.
// Nothing is typed by hand: the old hand-typed totals were more than 15% away from the database in 119 of 150
// meals. A part is [grams, Hebrew name, English name] or [millilitres, Hebrew, English, 'ml'] for a drink; the
// Hebrew name must be the name of ONE food in the database (utils/menus.test.js checks every part). When a plan
// leaves its calorie range, the grams are changed, never the numbers.
// The grams are not what the user reads: a counted or measured food is shown as such ("2 ביצים", "כוס חלב"), so its
// grams must be a whole number of units, or halves and quarters where allowed (data/menuMeasures.js; menus.test.js).
const { estimator } = require('../utils/calculations');
const { writePart } = require('../utils/menuLine');

const B = 'breakfast'; const S = 'snack'; const L = 'lunch'; const D = 'dinner';
const meal = (type, ...parts) => ({ type, parts });
const plan = (id, ...meals) => ({ id, meals });

const plansByRange = {
  '1000-1500': [
    plan(1,
      meal(B, [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [30, 'לחם מלא', 'whole wheat bread']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%'], [12, 'שקדים', 'almonds']),
      meal(L, [150, 'חזה עוף', 'chicken breast'], [200, 'סלט ירקות', 'vegetable salad'], [9, 'שמן זית', 'olive oil']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [356, 'מים', 'water', 'ml']),
      meal(D, [150, 'דג אמנון', 'tilapia'], [150, 'ברוקולי', 'broccoli'])),
    plan(2,
      meal(B, [250, 'שקשוקה', 'shakshuka'], [30, 'לחם מלא', 'whole wheat bread']),
      meal(S, [170, 'יוגורט יווני', 'Greek yogurt'], [21, 'דבש', 'honey']),
      meal(L, [150, 'טונה במים', 'canned tuna in water'], [100, 'אורז מלא', 'brown rice'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [53, 'חטיף חלבון', 'protein bar']),
      meal(D, [120, 'חזה הודו', 'turkey breast'], [200, 'ירקות', 'vegetables'])),
    plan(3,
      meal(B, [99, 'חלבון ביצה', 'egg whites'], [50, 'ביצים', 'egg'], [100, 'ירקות', 'vegetables']),
      meal(S, [180, 'תפוח עץ', 'apple'], [32, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [130, 'חזה עוף', 'chicken breast'], [90, 'קינואה', 'quinoa']),
      meal(S, [30, 'גבינת שמנת 5%', 'cream cheese 5%'], [150, 'מלפפון', 'cucumber']),
      meal(D, [120, 'סלמון', 'salmon'], [150, 'אספרגוס', 'asparagus'])),
    plan(4,
      meal(B, [40, 'שיבולת שועל', 'oats'], [30, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana']),
      meal(S, [120, 'גזר', 'carrots'], [45, 'חומוס', 'hummus']),
      meal(L, [150, 'שווארמה הודו', 'turkey shawarma'], [100, 'פיתה', 'pita'], [100, 'סלט ירקות', 'vegetable salad']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato']),
      meal(D, [130, 'סיבאס', 'sea bass'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(5,
      meal(B, [60, 'לחם מלא', 'whole wheat bread'], [40, 'גבינה צהובה 9%', 'yellow cheese 9%'], [123, 'עגבנייה', 'tomato'], [100, 'מלפפון', 'cucumber']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [15, 'שיבולת שועל', 'oats']),
      meal(L, [150, 'חזה הודו', 'turkey breast'], [130, 'בטטה', 'sweet potato'], [150, 'ירקות', 'vegetables']),
      meal(S, [18, 'שקדים', 'almonds'], [150, 'מלפפון', 'cucumber']),
      meal(D, [120, 'טונה במים', 'canned tuna in water'], [150, 'ירקות', 'vegetables'], [9, 'שמן זית', 'olive oil'])),
    plan(6,
      meal(B, [100, 'ביצים', 'eggs'], [150, 'קישוא', 'zucchini'], [30, 'לחם מלא', 'whole wheat bread'], [100, 'יוגורט', 'yogurt']),
      meal(S, [20, "זרעי צ'יה", 'chia seeds'], [197, 'חלב שקדים', 'almond milk', 'ml']),
      meal(L, [180, 'קציצות בשר', 'meatballs'], [80, 'אורז מלא', 'brown rice'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [150, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables']),
      meal(D, [130, 'דג אמנון', 'tilapia'], [200, 'ירקות בתנור', 'roasted vegetables'])),
    plan(7,
      meal(B, [100, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables'], [30, 'לחם שיפון', 'rye bread']),
      meal(S, [101, 'אבוקדו', 'avocado'], [10, 'מיץ לימון', 'lemon juice']),
      meal(L, [130, 'חזה עוף', 'chicken breast'], [150, 'ירקות', 'vegetables'], [100, 'אטריות אורז', 'rice noodles']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%']),
      meal(D, [300, 'מרק עוף', 'chicken soup'], [80, 'חזה עוף', 'chicken breast'])),
    plan(8,
      meal(B, [38, 'פנקייק', 'pancake'], [30, 'אבקת חלבון', 'protein powder'], [90, 'אוכמניות', 'blueberries']),
      meal(S, [150, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [20, 'גרנולה', 'granola']),
      meal(L, [130, 'חזה עוף', 'chicken breast'], [65, 'לחמנייה', 'bread roll'], [130, 'סלט ירקות', 'vegetable salad']),
      meal(S, [25, 'אגוזי מלך', 'walnuts']),
      meal(D, [130, 'סלמון', 'salmon'], [130, 'ברוקולי', 'broccoli'], [10, 'מיץ לימון', 'lemon juice'])),
    // ── added Dec 2026 ──
    plan(9,
      meal(B, [66, 'חלבון ביצה', 'egg whites'], [50, 'ביצים', 'eggs'], [80, 'פטריות', 'mushrooms'], [34, 'לחם קל', 'light bread'], [20, 'גבינה צהובה 9%', 'yellow cheese 9%']),
      meal(S, [140, 'יוגורט יווני', 'Greek yogurt'], [7, 'דבש', 'honey']),
      meal(L, [90, 'כבד עוף', 'chicken liver'], [100, 'פתיתים', 'ptitim'], [100, 'סלט ירקות', 'vegetable salad'], [5, 'שמן זית', 'olive oil']),
      meal(S, [150, 'מלון', 'melon'], [100, "קוטג' 5%", 'cottage cheese 5%']),
      meal(D, [90, 'פרגית', 'chicken thigh'], [100, 'ירקות', 'vegetables'], [120, 'בטטה', 'sweet potato'])),
    plan(10,
      meal(B, [150, 'יוגורט חלבון', 'protein yogurt'], [30, 'שיבולת שועל', 'oats'], [178, 'אגס', 'pear'], [10, 'אגוזי מלך', 'walnuts']),
      meal(S, [110, 'גזר', 'carrots'], [30, 'חומוס', 'hummus'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(L, [110, 'נסיכת הנילוס', 'Nile perch'], [100, 'כוסמת', 'buckwheat'], [150, 'פטריות', 'mushrooms'], [5, 'שמן זית', 'olive oil']),
      meal(S, [80, 'ענבים', 'grapes'], [10, 'פיסטוקים', 'pistachios'], [80, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(D, [100, "קוטג' 5%", 'cottage cheese 5%'], [50, 'ביצים', 'eggs'], [180, 'ירקות', 'vegetables'], [34, 'לחם קל', 'light bread'])),
    plan(11,
      meal(B, [30, 'לחם מלא', 'whole wheat bread'], [80, 'גבינה לבנה 5%', 'white cheese 5%'], [110, 'ירקות', 'vegetables'], [11, 'זיתים', 'olives']),
      meal(S, [120, 'סלט פירות', 'fruit salad'], [150, 'יוגורט חלבון', 'protein yogurt'], [20, 'גרנולה', 'granola']),
      meal(L, [80, 'טונה במים', 'canned tuna in water'], [100, 'פסטה מלאה', 'whole wheat pasta'], [60, 'תירס', 'corn'], [123, 'עגבנייה', 'tomato'], [5, 'שמן זית', 'olive oil']),
      meal(S, [100, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato'], [34, 'לחם קל', 'light bread']),
      meal(D, [270, 'מרק עדשים', 'lentil soup'], [30, 'לחם מלא', 'whole wheat bread'], [50, 'ביצים', 'eggs'], [100, 'סלט ירקות', 'vegetable salad'])),
    plan(12,
      meal(B, [60, 'סלט ביצים', 'egg salad'], [30, 'לחם מלא', 'whole wheat bread'], [110, 'פלפל', 'bell pepper'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [24, 'תמר', 'dates'], [10, 'אגוזי מלך', 'walnuts'], [150, 'יוגורט', 'yogurt']),
      meal(L, [100, 'אנטריקוט', 'entrecote'], [120, 'תפוח אדמה', 'potato'], [150, 'ברוקולי', 'broccoli']),
      meal(S, [30, 'לאבנה', 'labneh'], [150, 'מלפפון', 'cucumber'], [100, 'פלפל', 'bell pepper'], [30, 'לחם מלא', 'whole wheat bread']),
      meal(D, [60, 'סרדינים', 'sardines'], [30, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(13,
      meal(B, [183, 'חלב', 'milk', 'ml'], [15, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats'], [10, 'שקדים', 'almonds']),
      meal(S, [20, 'גבינה צהובה 9%', 'yellow cheese 9%'], [34, 'לחם קל', 'light bread'], [123, 'עגבנייה', 'tomato']),
      meal(L, [84, 'קבב', 'kebab'], [100, 'בורגול', 'bulgur'], [100, 'חצילים', 'eggplant'], [15, 'טחינה', 'tahini']),
      meal(S, [147, 'אפרסק', 'peach'], [80, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(D, [80, 'טונה במים', 'canned tuna in water'], [60, 'סלט ביצים', 'egg salad'], [50, 'חסה', 'lettuce'], [30, 'לחם שיפון', 'rye bread'], [100, 'מלפפון', 'cucumber'])),
  ],
  '1500-2500': [
    plan(71,
      meal(B, [100, 'ביצים', 'eggs'], [60, 'לחם מלא', 'whole wheat bread'], [50, 'אבוקדו', 'avocado'], [120, 'ירקות', 'vegetables']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [16, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [160, 'חזה עוף', 'chicken breast'], [160, 'אורז מלא', 'brown rice'], [160, 'סלט ירקות', 'vegetable salad']),
      meal(S, [120, "קוטג' 5%", 'cottage cheese 5%'], [120, 'סלט פירות', 'fruit salad'], [10, 'שקדים', 'almonds']),
      meal(D, [140, 'סלמון', 'salmon'], [120, 'קינואה', 'quinoa'], [160, 'ירקות בתנור', 'roasted vegetables'])),
    plan(72,
      meal(B, [50, 'שיבולת שועל', 'oats'], [30, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [15, 'אגוזים', 'nuts']),
      meal(S, [60, 'לחם מלא', 'whole wheat bread'], [53, 'חומוס', 'hummus'], [100, 'ירקות', 'vegetables']),
      meal(L, [180, 'שווארמה הודו', 'turkey shawarma'], [100, 'פיתה', 'pita'], [150, 'סלט ירקות', 'vegetable salad'], [23, 'טחינה', 'tahini']),
      meal(S, [170, 'יוגורט יווני', 'Greek yogurt'], [30, 'גרנולה', 'granola']),
      meal(D, [150, 'סינטה בקר', 'lean beef sirloin'], [200, 'בטטה', 'sweet potato'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(73,
      meal(B, [60, 'לחם מלא', 'whole wheat bread'], [50, 'אבוקדו', 'avocado'], [100, 'ביצים', 'eggs'], [25, 'גבינה צהובה', 'yellow cheese']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [356, 'מים', 'water', 'ml'], [40, 'שיבולת שועל', 'oats'], [16, 'חמאת שקדים', 'almond butter']),
      meal(L, [200, 'שניצל', 'chicken schnitzel'], [150, 'אורז', 'rice'], [200, 'סלט ישראלי', 'Israeli salad']),
      meal(S, [150, "קוטג'", 'cottage cheese'], [150, 'סלט פירות', 'fruit salad'], [20, 'אגוזים', 'nuts']),
      meal(D, [200, 'סיבאס', 'sea bass'], [200, 'תפוח אדמה', 'potato'], [150, 'ירקות', 'vegetables'])),
    plan(74,
      meal(B, [300, 'שקשוקה', 'shakshuka'], [60, 'לחם מלא', 'whole wheat bread']),
      meal(S, [53, 'חטיף חלבון', 'protein bar'], [180, 'תפוח עץ', 'apple']),
      meal(L, [170, 'חזה עוף', 'chicken breast'], [150, 'בורגול', 'bulgur'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [100, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables'], [16, 'זיתים', 'olives']),
      meal(D, [150, 'טונה', 'tuna'], [200, 'ירקות', 'vegetables'])),
    plan(75,
      meal(B, [40, 'גרנולה', 'granola'], [170, 'יוגורט יווני', 'Greek yogurt'], [150, 'סלט פירות', 'fruit salad'], [21, 'דבש', 'honey']),
      meal(S, [100, 'טונה במים', 'canned tuna in water'], [30, 'קרקרים', 'crackers']),
      meal(L, [200, 'עוף', 'chicken'], [150, 'קוסקוס', 'couscous'], [150, 'ירקות', 'vegetables']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [356, 'מים', 'water', 'ml'], [115, 'בננה', 'banana']),
      meal(D, [170, 'סלמון', 'salmon'], [150, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(76,
      meal(B, [100, 'ביצים', 'eggs'], [25, 'גבינה צהובה', 'yellow cheese'], [120, 'ירקות', 'vegetables'], [60, 'לחם', 'bread']),
      meal(S, [120, "קוטג' 5%", 'cottage cheese 5%'], [25, 'גרנולה', 'granola'], [11, 'דבש', 'honey']),
      meal(L, [150, 'המבורגר', 'beef burger'], [55, 'לחמנייה', 'bread roll'], [160, 'תפוח אדמה', 'potato']),
      meal(S, [25, 'שקדים', 'almonds'], [180, 'תפוח עץ', 'apple']),
      meal(D, [150, 'חזה הודו', 'turkey breast'], [120, 'פסטה מלאה', 'whole wheat pasta'], [80, 'רוטב עגבניות', 'tomato sauce'])),
    plan(77,
      meal(B, [76, 'פנקייק', 'pancake'], [30, 'אבקת חלבון', 'protein powder'], [30, 'סירופ מייפל', 'maple syrup'], [75, 'אוכמניות', 'blueberries'], [10, 'אגוזים', 'nuts']),
      meal(S, [60, 'לחם מלא', 'whole wheat bread'], [24, 'חמאת בוטנים', 'peanut butter'], [115, 'בננה', 'banana']),
      meal(L, [150, 'עוף', 'chicken'], [130, 'אורז', 'rice'], [120, 'ירקות', 'vegetables'], [45, 'חומוס', 'hummus']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats']),
      meal(D, [150, 'סינטה בקר', 'beef sirloin'], [150, 'בטטה', 'sweet potato'], [120, 'סלט ירקות', 'vegetable salad'], [9, 'שמן זית', 'olive oil'])),
    plan(78,
      meal(B, [40, 'שיבולת שועל', 'oats'], [183, 'חלב', 'milk', 'ml'], [30, 'אבקת חלבון', 'protein powder'], [48, 'תמר', 'dates'], [10, 'שקדים', 'almonds']),
      meal(S, [120, 'כריך טונה', 'tuna sandwich'], [85, 'ירקות', 'vegetables']),
      meal(L, [170, 'שניצל', 'schnitzel'], [170, 'בטטה', 'sweet potato'], [120, 'סלט ירקות', 'vegetable salad']),
      meal(S, [140, 'יוגורט יווני', 'Greek yogurt'], [120, 'סלט פירות', 'fruit salad'], [15, 'אגוזי מלך', 'walnuts']),
      meal(D, [150, 'סלמון', 'salmon'], [120, 'קינואה', 'quinoa'], [120, 'ירקות', 'vegetables'])),
    // ── added Dec 2026 ──
    plan(79,
      meal(B, [30, 'לחם שיפון', 'rye bread'], [60, 'סרדינים', 'sardines'], [100, 'מלפפון', 'cucumber'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [15, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana']),
      meal(L, [140, 'טופו', 'tofu'], [100, 'אטריות אורז', 'rice noodles'], [200, 'ירקות', 'vegetables'], [10, 'בוטנים', 'peanuts']),
      meal(S, [100, 'פיתה', 'pita'], [80, 'טונה במים', 'canned tuna in water'], [100, 'מלפפון', 'cucumber']),
      meal(D, [150, 'יוגורט יווני', 'Greek yogurt'], [20, 'גרנולה', 'granola'], [120, 'סלט פירות', 'fruit salad'], [15, 'אבקת חלבון', 'protein powder'])),
    plan(80,
      meal(B, [50, 'ביצים', 'eggs'], [50, 'אבוקדו', 'avocado'], [30, 'לחם שיפון', 'rye bread'], [123, 'עגבנייה', 'tomato']),
      meal(S, [178, 'אגס', 'pear'], [10, 'גרעיני דלעת', 'pumpkin seeds'], [150, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(L, [150, 'לוקוס', 'grouper'], [110, 'אורז מלא', 'brown rice'], [180, 'כרובית', 'cauliflower'], [5, 'שמן זית', 'olive oil']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [15, 'אבקת חלבון', 'protein powder']),
      meal(D, [88, 'פסטרמה', 'turkey pastrami'], [30, 'לחם שיפון', 'rye bread'], [180, 'סלט ירקות', 'vegetable salad'], [100, 'ביצה קשה', 'hard-boiled egg'])),
    plan(81,
      meal(B, [100, 'פיתה', 'pita'], [30, 'חומוס', 'hummus'], [50, 'ביצה קשה', 'hard-boiled egg'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [160, 'יוגורט חלבון', 'protein yogurt'], [150, 'תותים', 'strawberries']),
      meal(L, [120, 'סלמון', 'salmon'], [120, 'בטטה', 'sweet potato'], [150, 'שעועית ירוקה', 'green beans']),
      meal(S, [30, 'לחם מלא', 'whole wheat bread'], [44, 'פסטרמה', 'turkey pastrami'], [123, 'עגבנייה', 'tomato']),
      meal(D, [40, 'מוצרלה', 'mozzarella'], [246, 'עגבנייה', 'tomato'], [30, 'לחם מלא', 'whole wheat bread'], [50, 'ביצה קשה', 'hard-boiled egg'])),
    plan(82,
      meal(B, [60, 'לחמנייה', 'bread roll'], [100, 'ביצים', 'eggs'], [40, 'גבינה צהובה 9%', 'yellow cheese 9%'], [60, 'חסה', 'lettuce'], [123, 'עגבנייה', 'tomato']),
      meal(S, [34, 'לחם קל', 'light bread'], [66, 'פסטרמה', 'turkey pastrami'], [100, 'מלפפון', 'cucumber']),
      meal(L, [130, 'בורי', 'mullet'], [120, 'אורז', 'rice'], [180, 'ירקות', 'vegetables'], [5, 'שמן זית', 'olive oil']),
      meal(S, [15, 'קשיו', 'cashews'], [148, 'קלמנטינה', 'clementine'], [170, 'אשל', 'eshel']),
      meal(D, [130, 'חזה הודו', 'turkey breast'], [150, 'כרוב', 'cabbage'], [30, 'לחם מלא', 'whole wheat bread'], [30, 'חומוס', 'hummus'])),
    plan(83,
      meal(B, [76, 'פנקייק', 'pancake'], [15, 'אבקת חלבון', 'protein powder'], [20, 'סירופ מייפל', 'maple syrup'], [120, 'תותים', 'strawberries']),
      meal(S, [53, 'חטיף חלבון', 'protein bar'], [74, 'קלמנטינה', 'clementine']),
      meal(L, [120, 'בקלה', 'cod'], [120, 'תפוח אדמה', 'potato'], [60, 'אפונה', 'peas'], [5, 'שמן זית', 'olive oil']),
      meal(S, [180, 'תפוח עץ', 'apple'], [11, 'חמאת בוטנים', 'peanut butter'], [150, 'יוגורט חלבון', 'protein yogurt']),
      meal(D, [84, 'קבב', 'kebab'], [140, 'סלט ירקות', 'vegetable salad'], [30, 'חומוס', 'hummus'], [100, 'פיתה', 'pita'])),
    plan(84,
      meal(B, [50, 'ביצים', 'eggs'], [150, 'סלט ירקות', 'vegetable salad'], [30, 'לחם מלא', 'whole wheat bread'], [100, "קוטג' 5%", 'cottage cheese 5%']),
      meal(S, [16, 'שקדים', 'almonds'], [131, 'תפוז', 'orange'], [150, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(L, [300, 'מרק עדשים', 'lentil soup'], [120, 'חזה עוף', 'chicken breast'], [30, 'לחם מלא', 'whole wheat bread']),
      meal(S, [100, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [14, 'זיתים', 'olives']),
      meal(D, [150, 'לוקוס', 'grouper'], [180, 'סלט ירקות', 'vegetable salad'], [120, 'בורגול', 'bulgur'], [15, 'טחינה', 'tahini'])),
    plan(85,
      meal(B, [160, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [30, 'שיבולת שועל', 'oats'], [150, 'מנגו', 'mango'], [10, 'גרעיני דלעת', 'pumpkin seeds']),
      meal(S, [20, 'גבינה צהובה 9%', 'yellow cheese 9%'], [34, 'לחם קל', 'light bread'], [123, 'עגבנייה', 'tomato']),
      meal(L, [120, 'קציצות בשר', 'meatballs'], [80, 'אורז', 'rice'], [120, 'שעועית ירוקה', 'green beans'], [80, 'רוטב עגבניות', 'tomato sauce'], [80, 'חזה עוף', 'chicken breast']),
      meal(S, [120, 'סלט פירות', 'fruit salad'], [150, 'יוגורט חלבון', 'protein yogurt'], [20, 'גרנולה', 'granola']),
      meal(D, [140, 'דג אמנון', 'tilapia'], [150, 'ברוקולי', 'broccoli'], [120, 'תפוח אדמה', 'potato'], [5, 'שמן זית', 'olive oil'])),
    plan(86,
      meal(B, [30, 'לחם מלא', 'whole wheat bread'], [11, 'חמאת בוטנים', 'peanut butter'], [20, 'ריבה', 'jam'], [244, 'חלב', 'milk', 'ml'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [256, 'שייק חלבון', 'protein shake'], [10, 'בוטנים', 'peanuts']),
      meal(L, [100, 'חזה עוף', 'chicken breast'], [80, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'], [5, 'שמן זית', 'olive oil']),
      meal(S, [300, 'אבטיח', 'watermelon'], [40, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%']),
      meal(D, [100, 'סלמון', 'salmon'], [220, 'ירקות בתנור', 'roasted vegetables'], [90, 'קינואה', 'quinoa'])),
    plan(87,
      meal(B, [90, 'טונה במים', 'canned tuna in water'], [30, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [50, 'אבוקדו', 'avocado']),
      meal(S, [100, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [14, 'זיתים', 'olives']),
      meal(L, [140, 'חזה עוף', 'chicken breast'], [200, 'בטטה', 'sweet potato'], [150, 'אספרגוס', 'asparagus'], [7, 'שמן זית', 'olive oil']),
      meal(S, [16, 'שקדים', 'almonds'], [131, 'תפוז', 'orange'], [150, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(D, [180, 'טופו', 'tofu'], [150, 'פטריות', 'mushrooms'], [120, 'פלפל', 'bell pepper'], [120, 'קינואה', 'quinoa'])),
    plan(88,
      meal(B, [40, 'שיבולת שועל', 'oats'], [197, 'חלב שקדים', 'almond milk', 'ml'], [15, 'אבקת חלבון', 'protein powder'], [48, 'תמר', 'dates'], [15, 'אגוזים', 'nuts']),
      meal(S, [34, 'לחם קל', 'light bread'], [88, 'פסטרמה', 'turkey pastrami'], [100, 'מלפפון', 'cucumber']),
      meal(L, [160, 'דג אמנון', 'tilapia'], [160, 'קוסקוס', 'couscous'], [150, 'קישוא', 'zucchini'], [7, 'שמן זית', 'olive oil']),
      meal(S, [180, 'יוגורט חלבון', 'protein yogurt'], [150, 'תותים', 'strawberries']),
      meal(D, [150, 'סיבאס', 'sea bass'], [180, 'כרובית', 'cauliflower'], [130, 'אורז', 'rice'], [5, 'שמן זית', 'olive oil'])),
    plan(89,
      meal(B, [30, 'לחם מלא', 'whole wheat bread'], [25, 'גבינה צהובה', 'yellow cheese'], [50, 'ביצה קשה', 'hard-boiled egg'], [123, 'עגבנייה', 'tomato'], [100, 'מלפפון', 'cucumber']),
      meal(S, [300, 'אבטיח', 'watermelon'], [50, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%']),
      meal(L, [140, 'עוף', 'chicken'], [100, 'אורז', 'rice'], [60, 'אפונה', 'peas'], [120, 'סלט ירקות', 'vegetable salad']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [15, 'אבקת חלבון', 'protein powder']),
      meal(D, [120, 'חזה עוף', 'chicken breast'], [200, 'סלט ירקות', 'vegetable salad'], [15, 'טחינה', 'tahini'], [100, 'פיתה', 'pita'])),
    plan(90,
      meal(B, [170, 'יוגורט יווני', 'Greek yogurt'], [20, 'גרנולה', 'granola'], [90, 'אוכמניות', 'blueberries'], [11, 'דבש', 'honey']),
      meal(S, [147, 'אפרסק', 'peach'], [130, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [120, 'בשר טחון', 'ground beef'], [150, 'פסטה', 'pasta'], [110, 'רוטב עגבניות', 'tomato sauce'], [120, 'סלט ירקות', 'vegetable salad']),
      meal(S, [53, 'חטיף חלבון', 'protein bar'], [148, 'קלמנטינה', 'clementine']),
      meal(D, [150, 'נסיכת הנילוס', 'Nile perch'], [150, 'חצילים', 'eggplant'], [100, 'קוסקוס', 'couscous'], [30, 'מטבוחה', 'matbucha'])),
    plan(91,
      meal(B, [180, "קוטג' 5%", 'cottage cheese 5%'], [34, 'לחם קל', 'light bread'], [150, 'מלפפון', 'cucumber'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [150, 'יוגורט יווני', 'Greek yogurt'], [11, 'דבש', 'honey']),
      meal(L, [130, 'פרגית', 'chicken thigh'], [150, 'קוסקוס', 'couscous'], [200, 'ירקות בתנור', 'roasted vegetables'], [5, 'שמן זית', 'olive oil']),
      meal(S, [24, 'תמר', 'dates'], [10, 'אגוזי מלך', 'walnuts'], [150, 'יוגורט', 'yogurt']),
      meal(D, [180, 'בקלה', 'cod'], [150, 'שעועית ירוקה', 'green beans'], [160, 'תפוח אדמה', 'potato'], [7, 'שמן זית', 'olive oil'])),
    plan(92,
      meal(B, [60, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [300, 'אבטיח', 'watermelon'], [30, 'לחם מלא', 'whole wheat bread'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [180, 'תפוח עץ', 'apple'], [11, 'חמאת בוטנים', 'peanut butter'], [150, 'יוגורט חלבון', 'protein yogurt']),
      meal(L, [140, 'סינטה בקר', 'beef sirloin'], [100, 'פסטה', 'pasta'], [120, 'פלפל', 'bell pepper'], [100, 'פטריות', 'mushrooms']),
      meal(S, [100, 'פיתה', 'pita'], [80, 'טונה במים', 'canned tuna in water'], [100, 'מלפפון', 'cucumber']),
      meal(D, [250, 'שקשוקה', 'shakshuka'], [30, 'לחם שיפון', 'rye bread'], [120, 'סלט ירקות', 'vegetable salad'])),
    plan(93,
      meal(B, [30, 'שיבולת שועל', 'oats'], [15, 'אבקת חלבון', 'protein powder'], [183, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [11, 'חמאת בוטנים', 'peanut butter']),
      meal(S, [230, 'מלון', 'melon'], [100, "קוטג' 5%", 'cottage cheese 5%']),
      meal(L, [100, 'שניצל', 'schnitzel'], [100, 'פתיתים', 'ptitim'], [140, 'סלט ירקות', 'vegetable salad'], [5, 'שמן זית', 'olive oil'], [80, 'חזה עוף', 'chicken breast']),
      meal(S, [178, 'אגס', 'pear'], [10, 'גרעיני דלעת', 'pumpkin seeds'], [150, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(D, [80, 'טונה במים', 'canned tuna in water'], [50, 'ביצה קשה', 'hard-boiled egg'], [180, 'סלט ירקות', 'vegetable salad'], [30, 'לחם מלא', 'whole wheat bread'], [5, 'שמן זית', 'olive oil'])),
    plan(94,
      meal(B, [30, 'קורנפלקס', 'cornflakes'], [244, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [180, 'יוגורט חלבון', 'protein yogurt']),
      meal(S, [256, 'שייק חלבון', 'protein shake'], [10, 'בוטנים', 'peanuts']),
      meal(L, [140, 'עדשים', 'lentils'], [100, 'קינואה', 'quinoa'], [50, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [110, 'טופו', 'tofu'], [7, 'שמן זית', 'olive oil']),
      meal(S, [50, 'לאבנה', 'labneh'], [150, 'מלפפון', 'cucumber'], [100, 'פלפל', 'bell pepper'], [30, 'לחם מלא', 'whole wheat bread']),
      meal(D, [130, 'אנטריקוט', 'entrecote'], [100, 'חסה', 'lettuce'], [120, 'פטריות', 'mushrooms'], [150, 'תפוח אדמה', 'potato'])),
    plan(95,
      meal(B, [50, 'לאבנה', 'labneh'], [100, 'פיתה', 'pita'], [50, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [14, 'זיתים', 'olives']),
      meal(S, [110, 'ענבים', 'grapes'], [15, 'פיסטוקים', 'pistachios'], [90, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [150, 'המבורגר', 'beef burger'], [70, 'לחמנייה', 'bread roll'], [150, 'סלט ירקות', 'vegetable salad'], [120, 'תפוח אדמה', 'potato']),
      meal(S, [30, 'לחם מלא', 'whole wheat bread'], [66, 'פסטרמה', 'turkey pastrami'], [123, 'עגבנייה', 'tomato']),
      meal(D, [300, 'מרק עוף', 'chicken soup'], [110, 'חזה עוף', 'chicken breast'], [30, 'לחם מלא', 'whole wheat bread'])),
    plan(96,
      meal(B, [230, 'שקשוקה', 'shakshuka'], [30, 'לחם מלא', 'whole wheat bread'], [15, 'טחינה', 'tahini']),
      meal(S, [120, 'גזר', 'carrots'], [38, 'חומוס', 'hummus'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(L, [170, 'שווארמה הודו', 'turkey shawarma'], [100, 'פיתה', 'pita'], [38, 'חומוס', 'hummus'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [140, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato'], [34, 'לחם קל', 'light bread']),
      meal(D, [70, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [100, 'ביצים', 'eggs'], [180, 'ירקות', 'vegetables'], [100, 'פיתה', 'pita'])),
    plan(97,
      meal(B, [132, 'חלבון ביצה', 'egg whites'], [50, 'ביצים', 'eggs'], [100, 'פטריות', 'mushrooms'], [34, 'לחם קל', 'light bread'], [40, 'גבינה צהובה 9%', 'yellow cheese 9%']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana']),
      meal(L, [150, 'חזה הודו', 'turkey breast'], [190, 'בורגול', 'bulgur'], [15, 'טחינה', 'tahini'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [20, 'קשיו', 'cashews'], [148, 'קלמנטינה', 'clementine'], [190, 'אשל', 'eshel']),
      meal(D, [140, 'חזה עוף', 'chicken breast'], [200, 'סלט ירקות', 'vegetable salad'], [15, 'טחינה', 'tahini'], [100, 'פיתה', 'pita'])),
    plan(98,
      meal(B, [230, 'שקשוקה', 'shakshuka'], [30, 'לחם מלא', 'whole wheat bread'], [15, 'טחינה', 'tahini']),
      meal(S, [130, 'ענבים', 'grapes'], [20, 'פיסטוקים', 'pistachios'], [90, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [170, 'סיבאס', 'sea bass'], [160, 'בורגול', 'bulgur'], [180, 'ירקות בתנור', 'roasted vegetables'], [15, 'טחינה', 'tahini']),
      meal(S, [40, 'גבינה צהובה 9%', 'yellow cheese 9%'], [34, 'לחם קל', 'light bread'], [123, 'עגבנייה', 'tomato']),
      meal(D, [100, 'ביצה קשה', 'hard-boiled egg'], [60, 'לאבנה', 'labneh'], [200, 'סלט ירקות', 'vegetable salad'], [60, 'לחם מלא', 'whole wheat bread'], [110, "קוטג' 5%", 'cottage cheese 5%'])),
    plan(99,
      meal(B, [190, 'אשל', 'eshel'], [30, 'קורנפלקס', 'cornflakes'], [131, 'תפוז', 'orange'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [300, 'אבטיח', 'watermelon'], [60, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%']),
      meal(L, [210, "מג'דרה", 'mujadara'], [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'סלט ירקות', 'vegetable salad'], [15, 'טחינה', 'tahini'], [100, 'טופו', 'tofu']),
      meal(S, [170, 'יוגורט יווני', 'Greek yogurt'], [14, 'דבש', 'honey']),
      meal(D, [60, 'מוצרלה', 'mozzarella'], [246, 'עגבנייה', 'tomato'], [60, 'לחם מלא', 'whole wheat bread'], [100, 'ביצה קשה', 'hard-boiled egg'])),
    plan(100,
      meal(B, [200, 'אשל', 'eshel'], [30, 'קורנפלקס', 'cornflakes'], [131, 'תפוז', 'orange'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [100, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [16, 'זיתים', 'olives']),
      meal(L, [140, 'טונה במים', 'canned tuna in water'], [220, 'פסטה מלאה', 'whole wheat pasta'], [80, 'תירס', 'corn'], [123, 'עגבנייה', 'tomato'], [9, 'שמן זית', 'olive oil']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato'], [34, 'לחם קל', 'light bread']),
      meal(D, [150, 'אנטריקוט', 'entrecote'], [100, 'חסה', 'lettuce'], [120, 'פטריות', 'mushrooms'], [180, 'תפוח אדמה', 'potato'])),
    plan(101,
      meal(B, [100, 'פיתה', 'pita'], [53, 'חומוס', 'hummus'], [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [53, 'חטיף חלבון', 'protein bar'], [148, 'קלמנטינה', 'clementine']),
      meal(L, [160, 'חזה עוף', 'chicken breast'], [220, 'בטטה', 'sweet potato'], [150, 'אספרגוס', 'asparagus'], [9, 'שמן זית', 'olive oil']),
      meal(S, [190, 'יוגורט חלבון', 'protein yogurt'], [150, 'תותים', 'strawberries']),
      meal(D, [120, 'טונה במים', 'canned tuna in water'], [100, 'ביצה קשה', 'hard-boiled egg'], [200, 'סלט ירקות', 'vegetable salad'], [30, 'לחם מלא', 'whole wheat bread'], [5, 'שמן זית', 'olive oil'])),
    plan(102,
      meal(B, [90, 'לחמנייה', 'bread roll'], [100, 'ביצים', 'eggs'], [40, 'גבינה צהובה 9%', 'yellow cheese 9%'], [60, 'חסה', 'lettuce'], [123, 'עגבנייה', 'tomato']),
      meal(S, [20, 'קשיו', 'cashews'], [148, 'קלמנטינה', 'clementine'], [200, 'אשל', 'eshel']),
      meal(L, [200, 'טופו', 'tofu'], [180, 'אטריות אורז', 'rice noodles'], [200, 'ירקות', 'vegetables'], [10, 'בוטנים', 'peanuts']),
      meal(S, [147, 'אפרסק', 'peach'], [150, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(D, [100, 'ביצה קשה', 'hard-boiled egg'], [60, 'לאבנה', 'labneh'], [200, 'סלט ירקות', 'vegetable salad'], [60, 'לחם מלא', 'whole wheat bread'], [120, "קוטג' 5%", 'cottage cheese 5%'])),
    plan(103,
      meal(B, [90, 'לחם מלא', 'whole wheat bread'], [170, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables'], [19, 'זיתים', 'olives']),
      meal(S, [256, 'שייק חלבון', 'protein shake'], [20, 'בוטנים', 'peanuts']),
      meal(L, [180, 'חזה הודו', 'turkey breast'], [250, 'בורגול', 'bulgur'], [23, 'טחינה', 'tahini'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [30, 'אבקת חלבון', 'protein powder']),
      meal(D, [190, 'סיבאס', 'sea bass'], [180, 'כרובית', 'cauliflower'], [180, 'אורז', 'rice'], [7, 'שמן זית', 'olive oil'])),
    plan(104,
      meal(B, [80, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [300, 'אבטיח', 'watermelon'], [90, 'לחם מלא', 'whole wheat bread'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [180, 'תפוח עץ', 'apple'], [24, 'חמאת בוטנים', 'peanut butter'], [160, 'יוגורט חלבון', 'protein yogurt']),
      meal(L, [180, 'קציצות בשר', 'meatballs'], [170, 'אורז', 'rice'], [120, 'שעועית ירוקה', 'green beans'], [80, 'רוטב עגבניות', 'tomato sauce'], [80, 'חזה עוף', 'chicken breast']),
      meal(S, [30, 'לחם מלא', 'whole wheat bread'], [66, 'פסטרמה', 'turkey pastrami'], [123, 'עגבנייה', 'tomato']),
      meal(D, [210, 'יוגורט יווני', 'Greek yogurt'], [40, 'גרנולה', 'granola'], [160, 'סלט פירות', 'fruit salad'], [30, 'אבקת חלבון', 'protein powder'])),
    plan(105,
      meal(B, [100, 'ביצים', 'eggs'], [150, 'סלט ירקות', 'vegetable salad'], [60, 'לחם מלא', 'whole wheat bread'], [100, "קוטג' 5%", 'cottage cheese 5%']),
      meal(S, [18, 'שקדים', 'almonds'], [131, 'תפוז', 'orange'], [150, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(L, [220, "מג'דרה", 'mujadara'], [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'סלט ירקות', 'vegetable salad'], [15, 'טחינה', 'tahini'], [100, 'טופו', 'tofu']),
      meal(S, [120, 'גזר', 'carrots'], [45, 'חומוס', 'hummus'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(D, [150, 'חזה הודו', 'turkey breast'], [150, 'כרוב', 'cabbage'], [60, 'לחם מלא', 'whole wheat bread'], [45, 'חומוס', 'hummus'])),
    plan(106,
      meal(B, [90, 'לחם שיפון', 'rye bread'], [60, 'סרדינים', 'sardines'], [100, 'מלפפון', 'cucumber'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [60, 'לאבנה', 'labneh'], [150, 'מלפפון', 'cucumber'], [100, 'פלפל', 'bell pepper'], [60, 'לחם מלא', 'whole wheat bread']),
      meal(L, [160, 'חזה עוף', 'chicken breast'], [200, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'], [9, 'שמן זית', 'olive oil']),
      meal(S, [48, 'תמר', 'dates'], [15, 'אגוזי מלך', 'walnuts'], [160, 'יוגורט', 'yogurt']),
      meal(D, [167, 'קבב', 'kebab'], [180, 'סלט ירקות', 'vegetable salad'], [45, 'חומוס', 'hummus'], [100, 'פיתה', 'pita'])),
    plan(107,
      meal(B, [100, 'טונה במים', 'canned tuna in water'], [90, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [50, 'אבוקדו', 'avocado']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana']),
      meal(L, [160, 'שניצל', 'schnitzel'], [190, 'פתיתים', 'ptitim'], [150, 'סלט ירקות', 'vegetable salad'], [5, 'שמן זית', 'olive oil'], [80, 'חזה עוף', 'chicken breast']),
      meal(S, [160, 'סלט פירות', 'fruit salad'], [160, 'יוגורט חלבון', 'protein yogurt'], [20, 'גרנולה', 'granola']),
      meal(D, [80, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [100, 'ביצים', 'eggs'], [180, 'ירקות', 'vegetables'], [100, 'פיתה', 'pita'])),
    plan(108,
      meal(B, [110, 'סלט ביצים', 'egg salad'], [90, 'לחם מלא', 'whole wheat bread'], [120, 'פלפל', 'bell pepper'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [250, 'מלון', 'melon'], [170, "קוטג' 5%", 'cottage cheese 5%']),
      meal(L, [180, 'בורי', 'mullet'], [220, 'אורז', 'rice'], [180, 'ירקות', 'vegetables'], [5, 'שמן זית', 'olive oil']),
      meal(S, [178, 'אגס', 'pear'], [25, 'גרעיני דלעת', 'pumpkin seeds'], [190, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(D, [220, 'בקלה', 'cod'], [150, 'שעועית ירוקה', 'green beans'], [240, 'תפוח אדמה', 'potato'], [14, 'שמן זית', 'olive oil'])),
  ],
  '2500-3500': [
    plan(141,
      meal(B, [150, 'ביצים', 'eggs'], [60, 'לחם מלא', 'whole wheat bread'], [50, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats'], [11, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [190, 'חזה עוף', 'chicken breast'], [180, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'], [45, 'חומוס', 'hummus']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%'], [30, 'גרנולה', 'granola'], [115, 'בננה', 'banana'], [15, 'אגוזים', 'nuts']),
      meal(D, [150, 'סלמון', 'salmon'], [150, 'פסטה מלאה', 'whole wheat pasta'], [9, 'שמן זית', 'olive oil'], [110, 'ירקות', 'vegetables'])),
    plan(142,
      meal(B, [45, 'שיבולת שועל', 'oats'], [50, 'ביצים', 'eggs'], [183, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [11, 'חמאת שקדים', 'almond butter'], [11, 'דבש', 'honey']),
      meal(S, [75, 'חזה עוף', 'chicken breast'], [60, 'לחם מלא', 'whole wheat bread'], [50, 'ביצה קשה', 'hard-boiled egg'], [75, 'ירקות', 'vegetables']),
      meal(L, [180, 'סינטה בקר', 'beef sirloin'], [220, 'בטטה', 'sweet potato'], [150, 'סלט ירקות', 'vegetable salad'], [5, 'שמן זית', 'olive oil']),
      meal(S, [15, 'אבקת חלבון', 'protein powder'], [30, 'שיבולת שועל', 'oats'], [24, 'חמאת בוטנים', 'peanut butter'], [244, 'חלב', 'milk', 'ml']),
      meal(D, [150, 'עוף', 'chicken'], [150, 'אורז', 'rice'], [150, 'ירקות', 'vegetables'], [23, 'טחינה', 'tahini'])),
    plan(143,
      meal(B, [76, 'פנקייק', 'pancake'], [30, 'אבקת חלבון', 'protein powder'], [150, 'סלט פירות', 'fruit salad'], [30, 'סירופ מייפל', 'maple syrup'], [15, 'אגוזים', 'nuts']),
      meal(S, [170, 'יוגורט יווני', 'Greek yogurt'], [30, 'גרנולה', 'granola'], [14, 'דבש', 'honey'], [16, 'שקדים', 'almonds']),
      meal(L, [220, 'שווארמה הודו', 'turkey shawarma'], [100, 'פיתה', 'pita'], [60, 'חומוס', 'hummus'], [150, 'סלט ירקות', 'vegetable salad'], [23, 'טחינה', 'tahini']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [356, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [16, 'חמאת בוטנים', 'peanut butter']),
      meal(D, [200, 'דג סול', 'sole'], [150, 'אורז', 'rice'], [200, 'ירקות בתנור', 'roasted vegetables'])),
    plan(144,
      meal(B, [150, 'ביצים', 'eggs'], [50, 'אבוקדו', 'avocado'], [60, 'לחם', 'bread'], [25, 'גבינה צהובה', 'yellow cheese']),
      meal(S, [183, 'חלב', 'milk', 'ml'], [15, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats'], [11, 'חמאת שקדים', 'almond butter']),
      meal(L, [200, 'חזה עוף', 'chicken breast'], [230, 'אורז', 'rice'], [140, 'סלט ירקות', 'vegetable salad'], [45, 'חומוס', 'hummus']),
      meal(S, [130, 'כריך טונה', 'tuna sandwich'], [50, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese']),
      meal(D, [160, 'סינטה בקר', 'beef sirloin'], [180, 'פסטה', 'pasta'], [110, 'ירקות', 'vegetables'], [5, 'שמן זית', 'olive oil'])),
    plan(145,
      meal(B, [55, 'שיבולת שועל', 'oats'], [100, 'ביצים', 'eggs'], [183, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [24, 'תמר', 'dates']),
      meal(S, [70, 'חזה הודו', 'turkey breast'], [30, 'לחם מלא', 'whole wheat bread'], [50, 'אבוקדו', 'avocado'], [50, 'ביצה קשה', 'hard-boiled egg'], [70, 'ירקות', 'vegetables']),
      meal(L, [210, 'עוף', 'chicken'], [220, 'אורז', 'rice'], [53, 'חומוס', 'hummus'], [210, 'סלט ירקות', 'vegetable salad']),
      meal(S, [45, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats'], [16, 'חמאת בוטנים', 'peanut butter']),
      meal(D, [170, 'סלמון', 'salmon'], [210, 'בטטה', 'sweet potato'], [100, 'ירקות', 'vegetables'], [23, 'טחינה', 'tahini'])),
    plan(146,
      meal(B, [120, 'לחם', 'bread'], [150, 'ביצים', 'eggs'], [50, 'אבוקדו', 'avocado'], [123, 'עגבנייה', 'tomato']),
      meal(S, [200, "קוטג' 5%", 'cottage cheese 5%'], [150, 'סלט פירות', 'fruit salad'], [30, 'גרנולה', 'granola'], [20, 'אגוזים', 'nuts']),
      meal(L, [180, 'קציצות בשר', 'beef meatballs'], [200, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'], [30, 'טחינה', 'tahini']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [356, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [16, 'חמאת שקדים', 'almond butter']),
      meal(D, [200, 'חזה הודו', 'turkey breast'], [200, 'פסטה מלאה', 'whole wheat pasta'], [150, 'ירקות', 'vegetables'], [9, 'שמן זית', 'olive oil'])),
    // ── added Dec 2026 ──
    plan(147,
      meal(B, [90, 'לחם מלא', 'whole wheat bread'], [16, 'חמאת בוטנים', 'peanut butter'], [20, 'ריבה', 'jam'], [244, 'חלב', 'milk', 'ml'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [160, 'ענבים', 'grapes'], [20, 'פיסטוקים', 'pistachios'], [110, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [160, 'כבד עוף', 'chicken liver'], [220, 'פתיתים', 'ptitim'], [150, 'סלט ירקות', 'vegetable salad'], [5, 'שמן זית', 'olive oil']),
      meal(S, [68, 'לחם קל', 'light bread'], [88, 'פסטרמה', 'turkey pastrami'], [100, 'מלפפון', 'cucumber']),
      meal(D, [190, 'דג אמנון', 'tilapia'], [150, 'ברוקולי', 'broccoli'], [220, 'תפוח אדמה', 'potato'], [5, 'שמן זית', 'olive oil'])),
    plan(148,
      meal(B, [244, 'חלב', 'milk', 'ml'], [30, 'אבקת חלבון', 'protein powder'], [230, 'בננה', 'banana'], [50, 'שיבולת שועל', 'oats'], [14, 'שקדים', 'almonds']),
      meal(S, [100, 'פיתה', 'pita'], [90, 'טונה במים', 'canned tuna in water'], [100, 'מלפפון', 'cucumber']),
      meal(L, [190, 'אנטריקוט', 'entrecote'], [290, 'תפוח אדמה', 'potato'], [150, 'ברוקולי', 'broccoli']),
      meal(S, [68, 'לחם קל', 'light bread'], [88, 'פסטרמה', 'turkey pastrami'], [100, 'מלפפון', 'cucumber']),
      meal(D, [190, 'נסיכת הנילוס', 'Nile perch'], [150, 'חצילים', 'eggplant'], [150, 'קוסקוס', 'couscous'], [50, 'מטבוחה', 'matbucha'])),
    plan(149,
      meal(B, [70, 'קורנפלקס', 'cornflakes'], [244, 'חלב', 'milk', 'ml'], [230, 'בננה', 'banana'], [240, 'יוגורט חלבון', 'protein yogurt']),
      meal(S, [210, 'יוגורט יווני', 'Greek yogurt'], [21, 'דבש', 'honey']),
      meal(L, [220, 'דג אמנון', 'tilapia'], [290, 'קוסקוס', 'couscous'], [150, 'קישוא', 'zucchini'], [14, 'שמן זית', 'olive oil']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [30, 'אבקת חלבון', 'protein powder']),
      meal(D, [120, 'סרדינים', 'sardines'], [90, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(150,
      meal(B, [220, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [50, 'שיבולת שועל', 'oats'], [150, 'מנגו', 'mango'], [20, 'גרעיני דלעת', 'pumpkin seeds']),
      meal(S, [180, 'תפוח עץ', 'apple'], [24, 'חמאת בוטנים', 'peanut butter'], [170, 'יוגורט חלבון', 'protein yogurt']),
      meal(L, [190, 'עוף', 'chicken'], [210, 'אורז', 'rice'], [120, 'אפונה', 'peas'], [120, 'סלט ירקות', 'vegetable salad']),
      meal(S, [60, 'לחם מלא', 'whole wheat bread'], [66, 'פסטרמה', 'turkey pastrami'], [123, 'עגבנייה', 'tomato']),
      meal(D, [220, 'טופו', 'tofu'], [150, 'פטריות', 'mushrooms'], [120, 'פלפל', 'bell pepper'], [170, 'קינואה', 'quinoa'])),
    plan(151,
      meal(B, [80, 'שיבולת שועל', 'oats'], [197, 'חלב שקדים', 'almond milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [72, 'תמר', 'dates'], [25, 'אגוזים', 'nuts']),
      meal(S, [250, 'יוגורט חלבון', 'protein yogurt'], [150, 'תותים', 'strawberries']),
      meal(L, [220, 'נסיכת הנילוס', 'Nile perch'], [300, 'כוסמת', 'buckwheat'], [150, 'פטריות', 'mushrooms'], [14, 'שמן זית', 'olive oil']),
      meal(S, [250, 'מלון', 'melon'], [190, "קוטג' 5%", 'cottage cheese 5%']),
      meal(D, [370, 'שקשוקה', 'shakshuka'], [90, 'לחם שיפון', 'rye bread'], [120, 'סלט ירקות', 'vegetable salad'])),
    plan(152,
      meal(B, [100, 'ביצים', 'eggs'], [101, 'אבוקדו', 'avocado'], [120, 'לחם שיפון', 'rye bread'], [123, 'עגבנייה', 'tomato']),
      meal(S, [120, 'גזר', 'carrots'], [68, 'חומוס', 'hummus'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(L, [300, 'מרק עדשים', 'lentil soup'], [170, 'חזה עוף', 'chicken breast'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(S, [230, 'סלט פירות', 'fruit salad'], [180, 'יוגורט חלבון', 'protein yogurt'], [30, 'גרנולה', 'granola']),
      meal(D, [210, 'לוקוס', 'grouper'], [180, 'סלט ירקות', 'vegetable salad'], [210, 'בורגול', 'bulgur'], [23, 'טחינה', 'tahini'])),
    plan(153,
      meal(B, [250, 'יוגורט חלבון', 'protein yogurt'], [70, 'שיבולת שועל', 'oats'], [178, 'אגס', 'pear'], [25, 'אגוזי מלך', 'walnuts']),
      meal(S, [147, 'אפרסק', 'peach'], [190, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [251, 'קבב', 'kebab'], [310, 'בורגול', 'bulgur'], [150, 'חצילים', 'eggplant'], [23, 'טחינה', 'tahini']),
      meal(S, [30, 'קשיו', 'cashews'], [148, 'קלמנטינה', 'clementine'], [250, 'אשל', 'eshel']),
      meal(D, [300, 'מרק עוף', 'chicken soup'], [170, 'חזה עוף', 'chicken breast'], [90, 'לחם מלא', 'whole wheat bread'])),
    plan(154,
      meal(B, [90, 'לחם מלא', 'whole wheat bread'], [75, 'גבינה צהובה', 'yellow cheese'], [50, 'ביצה קשה', 'hard-boiled egg'], [123, 'עגבנייה', 'tomato'], [100, 'מלפפון', 'cucumber']),
      meal(S, [70, 'לאבנה', 'labneh'], [150, 'מלפפון', 'cucumber'], [100, 'פלפל', 'bell pepper'], [60, 'לחם מלא', 'whole wheat bread']),
      meal(L, [260, 'עדשים', 'lentils'], [180, 'קינואה', 'quinoa'], [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [150, 'טופו', 'tofu'], [14, 'שמן זית', 'olive oil']),
      meal(S, [26, 'שקדים', 'almonds'], [131, 'תפוז', 'orange'], [180, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(D, [180, 'פרגית', 'chicken thigh'], [200, 'ירקות', 'vegetables'], [260, 'בטטה', 'sweet potato'])),
    plan(155,
      meal(B, [152, 'פנקייק', 'pancake'], [45, 'אבקת חלבון', 'protein powder'], [30, 'סירופ מייפל', 'maple syrup'], [150, 'תותים', 'strawberries']),
      meal(S, [256, 'שייק חלבון', 'protein shake'], [25, 'בוטנים', 'peanuts']),
      meal(L, [220, 'לוקוס', 'grouper'], [270, 'אורז מלא', 'brown rice'], [180, 'כרובית', 'cauliflower'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [230, 'בננה', 'banana']),
      meal(D, [250, "קוטג' 5%", 'cottage cheese 5%'], [100, 'ביצים', 'eggs'], [180, 'ירקות', 'vegetables'], [102, 'לחם קל', 'light bread'])),
    plan(156,
      meal(B, [250, 'יוגורט יווני', 'Greek yogurt'], [60, 'גרנולה', 'granola'], [90, 'אוכמניות', 'blueberries'], [21, 'דבש', 'honey']),
      meal(S, [178, 'אגס', 'pear'], [30, 'גרעיני דלעת', 'pumpkin seeds'], [210, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(L, [250, 'בקלה', 'cod'], [360, 'תפוח אדמה', 'potato'], [140, 'אפונה', 'peas'], [14, 'שמן זית', 'olive oil']),
      meal(S, [72, 'תמר', 'dates'], [20, 'אגוזי מלך', 'walnuts'], [180, 'יוגורט', 'yogurt']),
      meal(D, [132, 'פסטרמה', 'turkey pastrami'], [90, 'לחם שיפון', 'rye bread'], [180, 'סלט ירקות', 'vegetable salad'], [150, 'ביצה קשה', 'hard-boiled egg'])),
    plan(157,
      meal(B, [70, 'שיבולת שועל', 'oats'], [45, 'אבקת חלבון', 'protein powder'], [244, 'חלב', 'milk', 'ml'], [230, 'בננה', 'banana'], [24, 'חמאת בוטנים', 'peanut butter']),
      meal(S, [180, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato'], [68, 'לחם קל', 'light bread']),
      meal(L, [200, 'סלמון', 'salmon'], [310, 'בטטה', 'sweet potato'], [150, 'שעועית ירוקה', 'green beans']),
      meal(S, [100, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [22, 'זיתים', 'olives']),
      meal(D, [160, 'טונה במים', 'canned tuna in water'], [90, 'סלט ביצים', 'egg salad'], [80, 'חסה', 'lettuce'], [90, 'לחם שיפון', 'rye bread'], [150, 'מלפפון', 'cucumber'])),
    plan(158,
      meal(B, [220, "קוטג' 5%", 'cottage cheese 5%'], [68, 'לחם קל', 'light bread'], [150, 'מלפפון', 'cucumber'], [50, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [106, 'חטיף חלבון', 'protein bar'], [148, 'קלמנטינה', 'clementine']),
      meal(L, [190, 'המבורגר', 'beef burger'], [100, 'לחמנייה', 'bread roll'], [150, 'סלט ירקות', 'vegetable salad'], [180, 'תפוח אדמה', 'potato']),
      meal(S, [100, 'פיתה', 'pita'], [90, 'טונה במים', 'canned tuna in water'], [100, 'מלפפון', 'cucumber']),
      meal(D, [350, 'מרק עדשים', 'lentil soup'], [60, 'לחם מלא', 'whole wheat bread'], [100, 'ביצים', 'eggs'], [120, 'סלט ירקות', 'vegetable salad'])),
    plan(159,
      meal(B, [80, 'לאבנה', 'labneh'], [200, 'פיתה', 'pita'], [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [22, 'זיתים', 'olives']),
      meal(S, [300, 'אבטיח', 'watermelon'], [70, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%']),
      meal(L, [220, 'סיבאס', 'sea bass'], [260, 'בורגול', 'bulgur'], [180, 'ירקות בתנור', 'roasted vegetables'], [23, 'טחינה', 'tahini'], [90, 'לחם', 'bread']),
      meal(S, [220, 'סלט פירות', 'fruit salad'], [190, 'יוגורט חלבון', 'protein yogurt'], [30, 'גרנולה', 'granola']),
      meal(D, [190, 'אנטריקוט', 'entrecote'], [100, 'חסה', 'lettuce'], [120, 'פטריות', 'mushrooms'], [260, 'תפוח אדמה', 'potato'])),
    plan(160,
      meal(B, [260, 'יוגורט יווני', 'Greek yogurt'], [60, 'גרנולה', 'granola'], [90, 'אוכמניות', 'blueberries'], [21, 'דבש', 'honey']),
      meal(S, [60, 'גבינה צהובה 9%', 'yellow cheese 9%'], [102, 'לחם קל', 'light bread'], [123, 'עגבנייה', 'tomato']),
      meal(L, [230, 'שווארמה הודו', 'turkey shawarma'], [200, 'פיתה', 'pita'], [68, 'חומוס', 'hummus'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [45, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [230, 'בננה', 'banana']),
      meal(D, [190, 'סלמון', 'salmon'], [220, 'ירקות בתנור', 'roasted vegetables'], [150, 'קינואה', 'quinoa'])),
    plan(161,
      meal(B, [120, 'לחם שיפון', 'rye bread'], [80, 'סרדינים', 'sardines'], [100, 'מלפפון', 'cucumber'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [384, 'שייק חלבון', 'protein shake'], [25, 'בוטנים', 'peanuts']),
      meal(L, [180, 'בשר טחון', 'ground beef'], [300, 'פסטה', 'pasta'], [110, 'רוטב עגבניות', 'tomato sauce'], [120, 'סלט ירקות', 'vegetable salad']),
      meal(S, [30, 'קשיו', 'cashews'], [148, 'קלמנטינה', 'clementine'], [250, 'אשל', 'eshel']),
      meal(D, [132, 'פסטרמה', 'turkey pastrami'], [90, 'לחם שיפון', 'rye bread'], [180, 'סלט ירקות', 'vegetable salad'], [150, 'ביצה קשה', 'hard-boiled egg'])),
    plan(162,
      meal(B, [200, 'פיתה', 'pita'], [90, 'חומוס', 'hummus'], [150, 'ביצה קשה', 'hard-boiled egg'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [102, 'לחם קל', 'light bread'], [110, 'פסטרמה', 'turkey pastrami'], [100, 'מלפפון', 'cucumber']),
      meal(L, [220, 'סינטה בקר', 'beef sirloin'], [280, 'פסטה', 'pasta'], [120, 'פלפל', 'bell pepper'], [100, 'פטריות', 'mushrooms']),
      meal(S, [220, 'יוגורט יווני', 'Greek yogurt'], [21, 'דבש', 'honey']),
      meal(D, [220, 'סיבאס', 'sea bass'], [180, 'כרובית', 'cauliflower'], [230, 'אורז', 'rice'], [7, 'שמן זית', 'olive oil'])),
    plan(163,
      meal(B, [100, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [300, 'אבטיח', 'watermelon'], [90, 'לחם מלא', 'whole wheat bread'], [150, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [190, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato'], [34, 'לחם קל', 'light bread']),
      meal(L, [200, 'חזה הודו', 'turkey breast'], [300, 'בורגול', 'bulgur'], [23, 'טחינה', 'tahini'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [120, 'גזר', 'carrots'], [68, 'חומוס', 'hummus'], [150, 'ביצה קשה', 'hard-boiled egg']),
      meal(D, [251, 'קבב', 'kebab'], [180, 'סלט ירקות', 'vegetable salad'], [68, 'חומוס', 'hummus'], [200, 'פיתה', 'pita'])),
    plan(164,
      meal(B, [130, 'טונה במים', 'canned tuna in water'], [120, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [101, 'אבוקדו', 'avocado'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [300, 'אבטיח', 'watermelon'], [80, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%']),
      meal(L, [190, 'פרגית', 'chicken thigh'], [270, 'קוסקוס', 'couscous'], [200, 'ירקות בתנור', 'roasted vegetables'], [7, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [60, 'לחם מלא', 'whole wheat bread'], [88, 'פסטרמה', 'turkey pastrami'], [123, 'עגבנייה', 'tomato']),
      meal(D, [190, 'חזה הודו', 'turkey breast'], [150, 'כרוב', 'cabbage'], [90, 'לחם מלא', 'whole wheat bread'], [68, 'חומוס', 'hummus'], [101, 'אבוקדו', 'avocado'])),
    plan(165,
      meal(B, [80, 'לאבנה', 'labneh'], [200, 'פיתה', 'pita'], [150, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [22, 'זיתים', 'olives']),
      meal(S, [147, 'אפרסק', 'peach'], [200, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [190, 'פרגית', 'chicken thigh'], [270, 'קוסקוס', 'couscous'], [200, 'ירקות בתנור', 'roasted vegetables'], [7, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder']),
      meal(D, [250, "קוטג' 5%", 'cottage cheese 5%'], [150, 'ביצים', 'eggs'], [180, 'ירקות', 'vegetables'], [102, 'לחם קל', 'light bread'])),
    plan(166,
      meal(B, [150, 'ביצים', 'eggs'], [50, 'אבוקדו', 'avocado'], [120, 'לחם שיפון', 'rye bread'], [123, 'עגבנייה', 'tomato']),
      meal(S, [106, 'חטיף חלבון', 'protein bar'], [148, 'קלמנטינה', 'clementine']),
      meal(L, [210, 'סלמון', 'salmon'], [330, 'בטטה', 'sweet potato'], [150, 'שעועית ירוקה', 'green beans'], [90, 'לחם', 'bread']),
      meal(S, [260, 'יוגורט חלבון', 'protein yogurt'], [150, 'תותים', 'strawberries']),
      meal(D, [80, 'מוצרלה', 'mozzarella'], [246, 'עגבנייה', 'tomato'], [90, 'לחם מלא', 'whole wheat bread'], [150, 'ביצה קשה', 'hard-boiled egg'], [50, 'אבוקדו', 'avocado'])),
    plan(167,
      meal(B, [120, 'לחם מלא', 'whole wheat bread'], [75, 'גבינה צהובה', 'yellow cheese'], [100, 'ביצה קשה', 'hard-boiled egg'], [123, 'עגבנייה', 'tomato'], [100, 'מלפפון', 'cucumber']),
      meal(S, [180, 'תפוח עץ', 'apple'], [32, 'חמאת בוטנים', 'peanut butter'], [190, 'יוגורט חלבון', 'protein yogurt']),
      meal(L, [180, 'בשר טחון', 'ground beef'], [320, 'פסטה', 'pasta'], [110, 'רוטב עגבניות', 'tomato sauce'], [120, 'סלט ירקות', 'vegetable salad']),
      meal(S, [80, 'לאבנה', 'labneh'], [150, 'מלפפון', 'cucumber'], [100, 'פלפל', 'bell pepper'], [60, 'לחם מלא', 'whole wheat bread']),
      meal(D, [260, 'בקלה', 'cod'], [150, 'שעועית ירוקה', 'green beans'], [310, 'תפוח אדמה', 'potato'], [14, 'שמן זית', 'olive oil'])),
    plan(168,
      meal(B, [250, "קוטג' 5%", 'cottage cheese 5%'], [136, 'לחם קל', 'light bread'], [150, 'מלפפון', 'cucumber'], [100, 'ביצה קשה', 'hard-boiled egg']),
      meal(S, [178, 'אגס', 'pear'], [30, 'גרעיני דלעת', 'pumpkin seeds'], [220, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(L, [230, 'לוקוס', 'grouper'], [280, 'אורז מלא', 'brown rice'], [180, 'כרובית', 'cauliflower'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [230, 'ענבים', 'grapes'], [30, 'פיסטוקים', 'pistachios'], [130, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(D, [190, 'פרגית', 'chicken thigh'], [200, 'ירקות', 'vegetables'], [270, 'בטטה', 'sweet potato'], [90, 'לחם', 'bread'])),
    plan(169,
      meal(B, [152, 'פנקייק', 'pancake'], [45, 'אבקת חלבון', 'protein powder'], [30, 'סירופ מייפל', 'maple syrup'], [150, 'תותים', 'strawberries'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [150, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [24, 'זיתים', 'olives']),
      meal(L, [200, 'חזה עוף', 'chicken breast'], [350, 'בטטה', 'sweet potato'], [150, 'אספרגוס', 'asparagus'], [14, 'שמן זית', 'olive oil'], [120, 'לחם', 'bread']),
      meal(S, [28, 'שקדים', 'almonds'], [131, 'תפוז', 'orange'], [190, 'יוגורט יווני 0%', 'Greek yogurt 0%']),
      meal(D, [220, 'לוקוס', 'grouper'], [180, 'סלט ירקות', 'vegetable salad'], [210, 'בורגול', 'bulgur'], [23, 'טחינה', 'tahini'], [90, 'לחם', 'bread'])),
  ],
  '3500-4500': [
    plan(211,
      meal(B, [150, 'ביצים', 'eggs'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese'], [183, 'חלב', 'milk', 'ml']),
      meal(S, [183, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [35, 'שיבולת שועל', 'oats'], [16, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [200, 'חזה עוף', 'chicken breast'], [260, 'אורז', 'rice'], [53, 'חומוס', 'hummus'], [130, 'סלט ירקות', 'vegetable salad'], [9, 'שמן זית', 'olive oil']),
      meal(S, [200, 'כריך טונה', 'tuna sandwich'], [50, 'אבוקדו', 'avocado'], [50, 'ביצים', 'egg']),
      meal(D, [160, 'סינטה בקר', 'beef sirloin'], [200, 'פסטה', 'pasta'], [100, 'ירקות', 'vegetables'], [23, 'טחינה', 'tahini'])),
    plan(212,
      meal(B, [65, 'שיבולת שועל', 'oats'], [150, 'ביצים', 'eggs'], [183, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [24, 'תמר', 'dates'], [16, 'שקדים', 'almonds']),
      meal(S, [95, 'חזה עוף', 'chicken breast'], [90, 'לחם מלא', 'whole wheat bread'], [50, 'ביצה קשה', 'hard-boiled egg'], [50, 'אבוקדו', 'avocado']),
      meal(L, [190, 'שניצל', 'schnitzel'], [310, 'אורז', 'rice'], [130, 'סלט ירקות', 'vegetable salad'], [53, 'חומוס', 'hummus']),
      meal(S, [45, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [35, 'שיבולת שועל', 'oats'], [11, 'חמאת שקדים', 'almond butter'], [183, 'חלב', 'milk', 'ml']),
      meal(D, [180, 'סלמון', 'salmon'], [190, 'בטטה', 'sweet potato'], [95, 'ירקות', 'vegetables'], [23, 'טחינה', 'tahini'], [30, 'לחם', 'bread'])),
    plan(213,
      meal(B, [150, 'ביצים', 'eggs'], [60, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese'], [186, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [150, "קוטג'", 'cottage cheese'], [30, 'גרנולה', 'granola'], [110, 'סלט פירות', 'fruit salad'], [15, 'אגוזים', 'nuts'], [14, 'דבש', 'honey']),
      meal(L, [210, 'עוף', 'chicken'], [220, 'פסטה', 'pasta'], [110, 'רוטב עגבניות', 'tomato sauce'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [15, 'אבקת חלבון', 'protein powder'], [244, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [24, 'חמאת בוטנים', 'peanut butter'], [30, 'שיבולת שועל', 'oats']),
      meal(D, [190, 'בשר טחון', 'ground beef'], [150, 'אורז', 'rice'], [110, 'שעועית', 'beans'], [110, 'ירקות', 'vegetables'], [9, 'שמן זית', 'olive oil'])),
    plan(214,
      meal(B, [76, 'פנקייק', 'pancake'], [45, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [30, 'סירופ מייפל', 'maple syrup'], [100, 'ביצים', 'eggs']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [40, 'שיבולת שועל', 'oats'], [115, 'בננה', 'banana'], [16, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [240, 'עוף', 'chicken'], [330, 'אורז', 'rice'], [53, 'חומוס', 'hummus'], [140, 'סלט ירקות', 'vegetable salad'], [23, 'טחינה', 'tahini']),
      meal(S, [90, 'לחם', 'bread'], [50, 'ביצים', 'eggs'], [50, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese']),
      meal(D, [210, 'סטייק', 'steak'], [140, 'בטטה', 'sweet potato'], [140, 'אורז', 'rice'], [100, 'ירקות', 'vegetables'], [9, 'שמן זית', 'olive oil'])),
    plan(215,
      meal(B, [75, 'שיבולת שועל', 'oats'], [100, 'ביצים', 'eggs'], [183, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [24, 'תמר', 'dates'], [10, 'אגוזים', 'nuts'], [14, 'דבש', 'honey']),
      meal(S, [95, 'חזה הודו', 'turkey breast'], [90, 'לחם מלא', 'whole wheat bread'], [50, 'ביצה קשה', 'hard-boiled egg'], [50, 'אבוקדו', 'avocado'], [38, 'חומוס', 'hummus']),
      meal(L, [220, 'שניצל', 'schnitzel'], [290, 'אורז', 'rice'], [120, 'סלט ירקות', 'vegetable salad'], [53, 'חומוס', 'hummus'], [23, 'טחינה', 'tahini']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [244, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [16, 'חמאת שקדים', 'almond butter'], [35, 'שיבולת שועל', 'oats']),
      meal(D, [190, 'סלמון', 'salmon'], [220, 'פסטה', 'pasta'], [120, 'ירקות בתנור', 'roasted vegetables'], [9, 'שמן זית', 'olive oil'])),
    // ── added Dec 2026 ──
    plan(216,
      meal(B, [260, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [60, 'שיבולת שועל', 'oats'], [150, 'מנגו', 'mango'], [25, 'גרעיני דלעת', 'pumpkin seeds']),
      meal(S, [60, 'לחם מלא', 'whole wheat bread'], [88, 'פסטרמה', 'turkey pastrami'], [123, 'עגבנייה', 'tomato']),
      meal(L, [330, "מג'דרה", 'mujadara'], [150, 'ביצה קשה', 'hard-boiled egg'], [150, 'סלט ירקות', 'vegetable salad'], [23, 'טחינה', 'tahini'], [130, 'טופו', 'tofu'], [90, 'לחם', 'bread']),
      meal(S, [120, 'גזר', 'carrots'], [60, 'חומוס', 'hummus'], [150, 'ביצה קשה', 'hard-boiled egg']),
      meal(D, [190, 'סלמון', 'salmon'], [220, 'ירקות בתנור', 'roasted vegetables'], [150, 'קינואה', 'quinoa'])),
    plan(217,
      meal(B, [90, 'לחם מלא', 'whole wheat bread'], [200, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables'], [22, 'זיתים', 'olives'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [72, 'תמר', 'dates'], [20, 'אגוזי מלך', 'walnuts'], [190, 'יוגורט', 'yogurt']),
      meal(L, [220, 'אנטריקוט', 'entrecote'], [380, 'תפוח אדמה', 'potato'], [150, 'ברוקולי', 'broccoli'], [90, 'לחם', 'bread']),
      meal(S, [60, 'גבינה צהובה 9%', 'yellow cheese 9%'], [102, 'לחם קל', 'light bread'], [123, 'עגבנייה', 'tomato'], [230, 'בננה', 'banana']),
      meal(D, [130, 'סרדינים', 'sardines'], [90, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [150, 'סלט ירקות', 'vegetable salad'], [101, 'אבוקדו', 'avocado'])),
    plan(218,
      meal(B, [70, 'שיבולת שועל', 'oats'], [30, 'אבקת חלבון', 'protein powder'], [244, 'חלב', 'milk', 'ml'], [230, 'בננה', 'banana'], [24, 'חמאת בוטנים', 'peanut butter']),
      meal(S, [100, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [22, 'זיתים', 'olives']),
      meal(L, [260, 'עדשים', 'lentils'], [170, 'קינואה', 'quinoa'], [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [150, 'טופו', 'tofu'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [200, 'פיתה', 'pita'], [100, 'טונה במים', 'canned tuna in water'], [100, 'מלפפון', 'cucumber']),
      meal(D, [300, 'מרק עוף', 'chicken soup'], [160, 'חזה עוף', 'chicken breast'], [90, 'לחם מלא', 'whole wheat bread'])),
    plan(219,
      meal(B, [260, 'יוגורט חלבון', 'protein yogurt'], [70, 'שיבולת שועל', 'oats'], [178, 'אגס', 'pear'], [25, 'אגוזי מלך', 'walnuts'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [147, 'אפרסק', 'peach'], [190, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [260, 'טופו', 'tofu'], [270, 'אטריות אורז', 'rice noodles'], [200, 'ירקות', 'vegetables'], [15, 'בוטנים', 'peanuts'], [90, 'לחם', 'bread']),
      meal(S, [250, 'מלון', 'melon'], [190, "קוטג' 5%", 'cottage cheese 5%'], [230, 'בננה', 'banana']),
      meal(D, [230, 'דג אמנון', 'tilapia'], [150, 'ברוקולי', 'broccoli'], [300, 'תפוח אדמה', 'potato'], [7, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'])),
    plan(220,
      meal(B, [150, 'ביצים', 'eggs'], [150, 'סלט ירקות', 'vegetable salad'], [120, 'לחם מלא', 'whole wheat bread'], [130, "קוטג' 5%", 'cottage cheese 5%']),
      meal(S, [230, 'סלט פירות', 'fruit salad'], [190, 'יוגורט חלבון', 'protein yogurt'], [40, 'גרנולה', 'granola']),
      meal(L, [190, 'שניצל', 'schnitzel'], [280, 'פתיתים', 'ptitim'], [150, 'סלט ירקות', 'vegetable salad'], [7, 'שמן זית', 'olive oil'], [110, 'חזה עוף', 'chicken breast']),
      meal(S, [30, 'קשיו', 'cashews'], [148, 'קלמנטינה', 'clementine'], [250, 'אשל', 'eshel']),
      meal(D, [380, 'שקשוקה', 'shakshuka'], [120, 'לחם שיפון', 'rye bread'], [120, 'סלט ירקות', 'vegetable salad'])),
    plan(221,
      meal(B, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [60, 'שיבולת שועל', 'oats'], [17, 'שקדים', 'almonds'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [60, 'גבינה צהובה 9%', 'yellow cheese 9%'], [102, 'לחם קל', 'light bread'], [123, 'עגבנייה', 'tomato']),
      meal(L, [190, 'כבד עוף', 'chicken liver'], [300, 'פתיתים', 'ptitim'], [150, 'סלט ירקות', 'vegetable salad'], [7, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [80, 'לאבנה', 'labneh'], [150, 'מלפפון', 'cucumber'], [100, 'פלפל', 'bell pepper'], [60, 'לחם מלא', 'whole wheat bread']),
      meal(D, [100, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [150, 'ביצים', 'eggs'], [180, 'ירקות', 'vegetables'], [200, 'פיתה', 'pita'], [50, 'אבוקדו', 'avocado'])),
    plan(222,
      meal(B, [165, 'חלבון ביצה', 'egg whites'], [100, 'ביצים', 'eggs'], [100, 'פטריות', 'mushrooms'], [136, 'לחם קל', 'light bread'], [60, 'גבינה צהובה 9%', 'yellow cheese 9%'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [102, 'לחם קל', 'light bread'], [110, 'פסטרמה', 'turkey pastrami'], [100, 'מלפפון', 'cucumber']),
      meal(L, [240, 'קציצות בשר', 'meatballs'], [240, 'אורז', 'rice'], [120, 'שעועית ירוקה', 'green beans'], [80, 'רוטב עגבניות', 'tomato sauce'], [100, 'חזה עוף', 'chicken breast'], [90, 'לחם', 'bread']),
      meal(S, [300, 'אבטיח', 'watermelon'], [80, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [230, 'בננה', 'banana']),
      meal(D, [150, 'ביצה קשה', 'hard-boiled egg'], [80, 'לאבנה', 'labneh'], [200, 'סלט ירקות', 'vegetable salad'], [90, 'לחם מלא', 'whole wheat bread'], [150, "קוטג' 5%", 'cottage cheese 5%'], [50, 'אבוקדו', 'avocado'])),
    plan(223,
      meal(B, [320, 'שקשוקה', 'shakshuka'], [90, 'לחם מלא', 'whole wheat bread'], [23, 'טחינה', 'tahini'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder']),
      meal(L, [220, 'עוף', 'chicken'], [250, 'אורז', 'rice'], [150, 'אפונה', 'peas'], [120, 'סלט ירקות', 'vegetable salad'], [90, 'לחם', 'bread']),
      meal(S, [190, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato'], [68, 'לחם קל', 'light bread'], [230, 'בננה', 'banana']),
      meal(D, [150, 'טונה במים', 'canned tuna in water'], [150, 'ביצה קשה', 'hard-boiled egg'], [200, 'סלט ירקות', 'vegetable salad'], [90, 'לחם מלא', 'whole wheat bread'], [7, 'שמן זית', 'olive oil'], [101, 'אבוקדו', 'avocado'])),
    plan(224,
      meal(B, [90, 'לחם מלא', 'whole wheat bread'], [24, 'חמאת בוטנים', 'peanut butter'], [30, 'ריבה', 'jam'], [244, 'חלב', 'milk', 'ml'], [150, 'ביצה קשה', 'hard-boiled egg'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [220, 'ענבים', 'grapes'], [30, 'פיסטוקים', 'pistachios'], [130, 'גבינה לבנה 5%', 'white cheese 5%']),
      meal(L, [230, 'דג אמנון', 'tilapia'], [280, 'קוסקוס', 'couscous'], [150, 'קישוא', 'zucchini'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [45, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [230, 'בננה', 'banana'], [72, 'תמר', 'dates']),
      meal(D, [260, 'טופו', 'tofu'], [150, 'פטריות', 'mushrooms'], [120, 'פלפל', 'bell pepper'], [210, 'קינואה', 'quinoa'], [90, 'לחם', 'bread'])),
    plan(225,
      meal(B, [250, 'אשל', 'eshel'], [70, 'קורנפלקס', 'cornflakes'], [131, 'תפוז', 'orange'], [150, 'ביצה קשה', 'hard-boiled egg'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [384, 'שייק חלבון', 'protein shake'], [20, 'בוטנים', 'peanuts'], [72, 'תמר', 'dates']),
      meal(L, [230, 'שווארמה הודו', 'turkey shawarma'], [200, 'פיתה', 'pita'], [68, 'חומוס', 'hummus'], [150, 'סלט ירקות', 'vegetable salad'], [50, 'אבוקדו', 'avocado'], [24, 'זיתים', 'olives']),
      meal(S, [260, 'יוגורט חלבון', 'protein yogurt'], [150, 'תותים', 'strawberries'], [230, 'בננה', 'banana']),
      meal(D, [220, 'נסיכת הנילוס', 'Nile perch'], [150, 'חצילים', 'eggplant'], [200, 'קוסקוס', 'couscous'], [60, 'מטבוחה', 'matbucha'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'])),
    plan(226,
      meal(B, [130, 'סלט ביצים', 'egg salad'], [90, 'לחם מלא', 'whole wheat bread'], [120, 'פלפל', 'bell pepper'], [100, 'ביצה קשה', 'hard-boiled egg'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [220, 'יוגורט יווני', 'Greek yogurt'], [21, 'דבש', 'honey'], [72, 'תמר', 'dates']),
      meal(L, [210, 'בורי', 'mullet'], [270, 'אורז', 'rice'], [180, 'ירקות', 'vegetables'], [7, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'], [68, 'חומוס', 'hummus']),
      meal(S, [26, 'שקדים', 'almonds'], [131, 'תפוז', 'orange'], [190, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [115, 'בננה', 'banana']),
      meal(D, [190, 'חזה עוף', 'chicken breast'], [200, 'סלט ירקות', 'vegetable salad'], [23, 'טחינה', 'tahini'], [200, 'פיתה', 'pita'], [101, 'אבוקדו', 'avocado'])),
    plan(227,
      meal(B, [130, 'לחמנייה', 'bread roll'], [150, 'ביצים', 'eggs'], [60, 'גבינה צהובה 9%', 'yellow cheese 9%'], [60, 'חסה', 'lettuce'], [123, 'עגבנייה', 'tomato'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [178, 'אגס', 'pear'], [30, 'גרעיני דלעת', 'pumpkin seeds'], [230, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [72, 'תמר', 'dates']),
      meal(L, [190, 'טונה במים', 'canned tuna in water'], [330, 'פסטה מלאה', 'whole wheat pasta'], [120, 'תירס', 'corn'], [123, 'עגבנייה', 'tomato'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread']),
      meal(S, [180, 'תפוח עץ', 'apple'], [24, 'חמאת בוטנים', 'peanut butter'], [210, 'יוגורט חלבון', 'protein yogurt'], [230, 'בננה', 'banana']),
      meal(D, [350, 'מרק עדשים', 'lentil soup'], [90, 'לחם מלא', 'whole wheat bread'], [150, 'ביצים', 'eggs'], [120, 'סלט ירקות', 'vegetable salad'], [50, 'אבוקדו', 'avocado'])),
    plan(228,
      meal(B, [70, 'קורנפלקס', 'cornflakes'], [244, 'חלב', 'milk', 'ml'], [230, 'בננה', 'banana'], [300, 'יוגורט חלבון', 'protein yogurt'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [100, 'פיתה', 'pita'], [180, 'טונה במים', 'canned tuna in water'], [100, 'מלפפון', 'cucumber'], [24, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [251, 'קבב', 'kebab'], [310, 'בורגול', 'bulgur'], [150, 'חצילים', 'eggplant'], [23, 'טחינה', 'tahini'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado']),
      meal(S, [72, 'תמר', 'dates'], [20, 'אגוזי מלך', 'walnuts'], [250, 'יוגורט', 'yogurt'], [35, 'קשיו', 'cashews']),
      meal(D, [250, "קוטג' 5%", 'cottage cheese 5%'], [200, 'ביצים', 'eggs'], [180, 'ירקות', 'vegetables'], [102, 'לחם קל', 'light bread'], [50, 'אבוקדו', 'avocado'])),
    plan(229,
      meal(B, [70, 'שיבולת שועל', 'oats'], [197, 'חלב שקדים', 'almond milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [72, 'תמר', 'dates'], [20, 'אגוזים', 'nuts'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [60, 'גרנולה', 'granola']),
      meal(S, [106, 'חטיף חלבון', 'protein bar'], [148, 'קלמנטינה', 'clementine'], [35, 'קשיו', 'cashews']),
      meal(L, [190, 'חזה עוף', 'chicken breast'], [260, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'], [60, 'חומוס', 'hummus']),
      meal(S, [80, 'לאבנה', 'labneh'], [150, 'מלפפון', 'cucumber'], [100, 'פלפל', 'bell pepper'], [30, 'לחם מלא', 'whole wheat bread'], [115, 'בננה', 'banana']),
      meal(D, [160, 'טונה במים', 'canned tuna in water'], [80, 'סלט ביצים', 'egg salad'], [80, 'חסה', 'lettuce'], [90, 'לחם שיפון', 'rye bread'], [150, 'מלפפון', 'cucumber'], [50, 'אבוקדו', 'avocado'], [60, 'חומוס', 'hummus'])),
    plan(230,
      meal(B, [90, 'לחם שיפון', 'rye bread'], [80, 'סרדינים', 'sardines'], [100, 'מלפפון', 'cucumber'], [50, 'ביצה קשה', 'hard-boiled egg'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [200, 'פיתה', 'pita'], [100, 'טונה במים', 'canned tuna in water'], [100, 'מלפפון', 'cucumber'], [72, 'תמר', 'dates']),
      meal(L, [220, 'המבורגר', 'beef burger'], [130, 'לחמנייה', 'bread roll'], [150, 'סלט ירקות', 'vegetable salad'], [230, 'תפוח אדמה', 'potato'], [68, 'חומוס', 'hummus'], [101, 'אבוקדו', 'avocado']),
      meal(S, [260, 'יוגורט חלבון', 'protein yogurt'], [150, 'תותים', 'strawberries'], [230, 'בננה', 'banana']),
      meal(D, [190, 'חזה הודו', 'turkey breast'], [150, 'כרוב', 'cabbage'], [90, 'לחם מלא', 'whole wheat bread'], [68, 'חומוס', 'hummus'], [50, 'אבוקדו', 'avocado'], [24, 'זיתים', 'olives'])),
    plan(231,
      meal(B, [100, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [300, 'אבטיח', 'watermelon'], [120, 'לחם מלא', 'whole wheat bread'], [150, 'ביצה קשה', 'hard-boiled egg'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts']),
      meal(S, [250, 'מלון', 'melon'], [190, "קוטג' 5%", 'cottage cheese 5%'], [72, 'תמר', 'dates']),
      meal(L, [300, 'מרק עדשים', 'lentil soup'], [180, 'חזה עוף', 'chicken breast'], [90, 'לחם מלא', 'whole wheat bread'], [60, 'חומוס', 'hummus'], [50, 'אבוקדו', 'avocado']),
      meal(S, [30, 'קשיו', 'cashews'], [148, 'קלמנטינה', 'clementine'], [250, 'אשל', 'eshel'], [230, 'בננה', 'banana'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(D, [250, 'יוגורט יווני', 'Greek yogurt'], [60, 'גרנולה', 'granola'], [230, 'סלט פירות', 'fruit salad'], [45, 'אבקת חלבון', 'protein powder'], [101, 'אבוקדו', 'avocado'], [60, 'חומוס', 'hummus'])),
    plan(232,
      meal(B, [250, 'אשל', 'eshel'], [70, 'קורנפלקס', 'cornflakes'], [131, 'תפוז', 'orange'], [150, 'ביצה קשה', 'hard-boiled egg'], [372, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [120, 'גזר', 'carrots'], [68, 'חומוס', 'hummus'], [150, 'ביצה קשה', 'hard-boiled egg'], [72, 'תמר', 'dates']),
      meal(L, [220, 'סינטה בקר', 'beef sirloin'], [270, 'פסטה', 'pasta'], [120, 'פלפל', 'bell pepper'], [100, 'פטריות', 'mushrooms'], [90, 'לחם', 'bread']),
      meal(S, [147, 'אפרסק', 'peach'], [190, 'גבינה לבנה 5%', 'white cheese 5%'], [230, 'בננה', 'banana']),
      meal(D, [190, 'חזה עוף', 'chicken breast'], [200, 'סלט ירקות', 'vegetable salad'], [23, 'טחינה', 'tahini'], [200, 'פיתה', 'pita'], [50, 'אבוקדו', 'avocado'])),
    plan(233,
      meal(B, [280, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [60, 'שיבולת שועל', 'oats'], [150, 'מנגו', 'mango'], [20, 'גרעיני דלעת', 'pumpkin seeds'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts']),
      meal(S, [210, "קוטג' 5%", 'cottage cheese 5%'], [123, 'עגבנייה', 'tomato'], [34, 'לחם קל', 'light bread'], [35, 'קשיו', 'cashews']),
      meal(L, [280, 'בקלה', 'cod'], [380, 'תפוח אדמה', 'potato'], [150, 'אפונה', 'peas'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'], [68, 'חומוס', 'hummus']),
      meal(S, [72, 'תמר', 'dates'], [20, 'אגוזי מלך', 'walnuts'], [210, 'יוגורט', 'yogurt'], [230, 'בננה', 'banana'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(D, [140, 'סרדינים', 'sardines'], [90, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [150, 'סלט ירקות', 'vegetable salad'], [50, 'אבוקדו', 'avocado'], [68, 'חומוס', 'hummus'])),
  ],
  '4500-6000': [
    plan(281,
      meal(B, [200, 'ביצים', 'eggs'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese'], [183, 'חלב', 'milk', 'ml'], [186, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [60, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'bananas'], [40, 'שיבולת שועל', 'oats'], [16, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [260, 'עוף', 'chicken'], [320, 'אורז', 'rice'], [53, 'חומוס', 'hummus'], [130, 'סלט ירקות', 'vegetable salad'], [9, 'שמן זית', 'olive oil'], [30, 'לחם', 'bread']),
      meal(S, [200, 'כריך טונה', 'tuna sandwich'], [50, 'ביצים', 'eggs'], [50, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese'], [256, 'שייק חלבון', 'protein shake']),
      meal(D, [230, 'סטייק', 'steak'], [200, 'בטטה', 'sweet potato'], [130, 'אורז', 'rice'], [100, 'ירקות', 'vegetables'], [23, 'טחינה', 'tahini'], [30, 'לחם', 'bread'])),
    plan(282,
      meal(B, [85, 'שיבולת שועל', 'oats'], [200, 'ביצים', 'eggs'], [183, 'חלב', 'milk', 'ml'], [115, 'בננה', 'bananas'], [15, 'אגוזים', 'nuts'], [14, 'דבש', 'honey']),
      meal(S, [110, 'חזה עוף', 'chicken breast'], [90, 'לחם מלא', 'whole wheat bread'], [50, 'ביצה קשה', 'hard-boiled egg'], [50, 'אבוקדו', 'avocado'], [38, 'חומוס', 'hummus']),
      meal(L, [250, 'שניצל', 'schnitzel'], [260, 'פסטה', 'pasta'], [110, 'רוטב עגבניות', 'tomato sauce'], [140, 'סלט ירקות', 'vegetable salad'], [30, 'לחם', 'bread']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [53, 'חטיף חלבון', 'protein bar'], [110, 'סלט פירות', 'fruit salad']),
      meal(D, [210, 'סלמון', 'salmon'], [220, 'אורז', 'rice'], [140, 'בטטה', 'sweet potato'], [110, 'ירקות', 'vegetables'], [23, 'טחינה', 'tahini'], [30, 'לחם', 'bread'])),
    plan(283,
      meal(B, [114, 'פנקייק', 'pancake'], [150, 'ביצים', 'eggs'], [20, 'סירופ מייפל', 'maple syrup'], [115, 'בננה', 'banana'], [183, 'חלב', 'milk', 'ml'], [186, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [366, 'חלב', 'milk', 'ml'], [60, 'אבקת חלבון', 'protein powder'], [55, 'שיבולת שועל', 'oats'], [30, 'לחם', 'bread'], [16, 'חמאת בוטנים', 'peanut butter'], [115, 'בננה', 'banana']),
      meal(L, [290, 'עוף', 'chicken'], [410, 'אורז', 'rice'], [53, 'חומוס', 'hummus'], [130, 'סלט ירקות', 'vegetable salad'], [9, 'שמן זית', 'olive oil'], [30, 'לחם', 'bread'], [23, 'טחינה', 'tahini']),
      meal(S, [90, 'לחם', 'bread'], [50, 'ביצים', 'eggs'], [25, 'גבינה צהובה', 'yellow cheese'], [50, 'אבוקדו', 'avocado'], [256, 'שייק חלבון', 'protein shake']),
      meal(D, [250, 'סינטה בקר', 'beef sirloin'], [220, 'פסטה', 'pasta'], [95, 'ירקות', 'vegetables'], [9, 'שמן זית', 'olive oil'], [30, 'לחם', 'bread'])),
    // ── added Dec 2026 ──
    plan(284,
      meal(B, [290, 'יוגורט יווני', 'Greek yogurt'], [60, 'גרנולה', 'granola'], [90, 'אוכמניות', 'blueberries'], [21, 'דבש', 'honey'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts']),
      meal(S, [178, 'אגס', 'pear'], [30, 'גרעיני דלעת', 'pumpkin seeds'], [240, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [72, 'תמר', 'dates'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(L, [260, 'סיבאס', 'sea bass'], [270, 'בורגול', 'bulgur'], [180, 'ירקות בתנור', 'roasted vegetables'], [23, 'טחינה', 'tahini'], [90, 'לחם', 'bread'], [101, 'אבוקדו', 'avocado']),
      meal(S, [150, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [22, 'זיתים', 'olives'], [115, 'בננה', 'banana'], [35, 'קשיו', 'cashews']),
      meal(D, [90, 'מוצרלה', 'mozzarella'], [246, 'עגבנייה', 'tomato'], [90, 'לחם מלא', 'whole wheat bread'], [150, 'ביצה קשה', 'hard-boiled egg'], [50, 'אבוקדו', 'avocado'], [60, 'חומוס', 'hummus'])),
    plan(285,
      meal(B, [90, 'לחם מלא', 'whole wheat bread'], [24, 'חמאת בוטנים', 'peanut butter'], [30, 'ריבה', 'jam'], [244, 'חלב', 'milk', 'ml'], [200, 'ביצה קשה', 'hard-boiled egg'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts']),
      meal(S, [26, 'שקדים', 'almonds'], [131, 'תפוז', 'orange'], [230, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [72, 'תמר', 'dates']),
      meal(L, [280, 'נסיכת הנילוס', 'Nile perch'], [310, 'כוסמת', 'buckwheat'], [150, 'פטריות', 'mushrooms'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'], [68, 'חומוס', 'hummus']),
      meal(S, [230, 'ענבים', 'grapes'], [30, 'פיסטוקים', 'pistachios'], [160, 'גבינה לבנה 5%', 'white cheese 5%'], [115, 'בננה', 'banana']),
      meal(D, [350, 'מרק עדשים', 'lentil soup'], [90, 'לחם מלא', 'whole wheat bread'], [200, 'ביצים', 'eggs'], [120, 'סלט ירקות', 'vegetable salad'], [50, 'אבוקדו', 'avocado'], [68, 'חומוס', 'hummus'])),
    plan(286,
      meal(B, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [230, 'בננה', 'banana'], [70, 'שיבולת שועל', 'oats'], [18, 'שקדים', 'almonds'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts']),
      meal(S, [250, 'מלון', 'melon'], [200, "קוטג' 5%", 'cottage cheese 5%'], [40, 'קשיו', 'cashews']),
      meal(L, [230, 'סיבאס', 'sea bass'], [280, 'בורגול', 'bulgur'], [180, 'ירקות בתנור', 'roasted vegetables'], [23, 'טחינה', 'tahini'], [120, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [96, 'תמר', 'dates'], [120, 'לחם מלא', 'whole wheat bread']),
      meal(D, [230, 'דג אמנון', 'tilapia'], [150, 'ברוקולי', 'broccoli'], [300, 'תפוח אדמה', 'potato'], [7, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'])),
    plan(287,
      meal(B, [260, 'יוגורט חלבון', 'protein yogurt'], [60, 'שיבולת שועל', 'oats'], [178, 'אגס', 'pear'], [20, 'אגוזי מלך', 'walnuts'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts'], [60, 'גרנולה', 'granola']),
      meal(S, [384, 'שייק חלבון', 'protein shake'], [20, 'בוטנים', 'peanuts'], [72, 'תמר', 'dates'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(L, [210, 'חזה עוף', 'chicken breast'], [340, 'בטטה', 'sweet potato'], [150, 'אספרגוס', 'asparagus'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'], [60, 'חומוס', 'hummus'], [50, 'אבוקדו', 'avocado']),
      meal(S, [30, 'לחם מלא', 'whole wheat bread'], [88, 'פסטרמה', 'turkey pastrami'], [123, 'עגבנייה', 'tomato'], [230, 'בננה', 'banana'], [35, 'קשיו', 'cashews']),
      meal(D, [150, 'טונה במים', 'canned tuna in water'], [150, 'ביצה קשה', 'hard-boiled egg'], [200, 'סלט ירקות', 'vegetable salad'], [90, 'לחם מלא', 'whole wheat bread'], [7, 'שמן זית', 'olive oil'], [50, 'אבוקדו', 'avocado'], [60, 'חומוס', 'hummus'], [22, 'זיתים', 'olives'])),
    plan(288,
      meal(B, [130, 'טונה במים', 'canned tuna in water'], [120, 'לחם מלא', 'whole wheat bread'], [123, 'עגבנייה', 'tomato'], [101, 'אבוקדו', 'avocado'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts']),
      meal(S, [180, 'תפוח עץ', 'apple'], [24, 'חמאת בוטנים', 'peanut butter'], [190, 'יוגורט חלבון', 'protein yogurt'], [72, 'תמר', 'dates'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(L, [220, 'המבורגר', 'beef burger'], [130, 'לחמנייה', 'bread roll'], [150, 'סלט ירקות', 'vegetable salad'], [230, 'תפוח אדמה', 'potato'], [68, 'חומוס', 'hummus'], [101, 'אבוקדו', 'avocado']),
      meal(S, [102, 'לחם קל', 'light bread'], [110, 'פסטרמה', 'turkey pastrami'], [100, 'מלפפון', 'cucumber'], [230, 'בננה', 'banana'], [35, 'קשיו', 'cashews']),
      meal(D, [220, 'נסיכת הנילוס', 'Nile perch'], [150, 'חצילים', 'eggplant'], [200, 'קוסקוס', 'couscous'], [60, 'מטבוחה', 'matbucha'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'])),
    plan(289,
      meal(B, [165, 'חלבון ביצה', 'egg whites'], [100, 'ביצים', 'eggs'], [100, 'פטריות', 'mushrooms'], [102, 'לחם קל', 'light bread'], [80, 'גבינה צהובה 9%', 'yellow cheese 9%'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts'], [60, 'גרנולה', 'granola']),
      meal(S, [300, 'אבטיח', 'watermelon'], [90, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [35, 'קשיו', 'cashews'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(L, [330, "מג'דרה", 'mujadara'], [150, 'ביצה קשה', 'hard-boiled egg'], [150, 'סלט ירקות', 'vegetable salad'], [23, 'טחינה', 'tahini'], [150, 'טופו', 'tofu'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'], [22, 'זיתים', 'olives']),
      meal(S, [45, 'אבקת חלבון', 'protein powder'], [237, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [72, 'תמר', 'dates'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(D, [150, 'ביצה קשה', 'hard-boiled egg'], [90, 'לאבנה', 'labneh'], [200, 'סלט ירקות', 'vegetable salad'], [90, 'לחם מלא', 'whole wheat bread'], [180, "קוטג' 5%", 'cottage cheese 5%'], [50, 'אבוקדו', 'avocado'], [68, 'חומוס', 'hummus'], [22, 'זיתים', 'olives'])),
    plan(290,
      meal(B, [400, 'שקשוקה', 'shakshuka'], [60, 'לחם מלא', 'whole wheat bread'], [15, 'טחינה', 'tahini'], [248, 'מיץ תפוזים', 'orange juice', 'ml'], [25, 'אגוזים', 'nuts'], [50, 'גרנולה', 'granola']),
      meal(S, [80, 'גבינה צהובה 9%', 'yellow cheese 9%'], [102, 'לחם קל', 'light bread'], [123, 'עגבנייה', 'tomato'], [72, 'תמר', 'dates'], [24, 'חמאת בוטנים', 'peanut butter'], [220, 'ענבים', 'grapes']),
      meal(L, [260, 'סלמון', 'salmon'], [330, 'בטטה', 'sweet potato'], [150, 'שעועית ירוקה', 'green beans'], [90, 'לחם', 'bread'], [60, 'חומוס', 'hummus'], [50, 'אבוקדו', 'avocado']),
      meal(S, [200, 'ביצה קשה', 'hard-boiled egg'], [120, 'פלפל', 'bell pepper'], [22, 'זיתים', 'olives'], [115, 'בננה', 'banana'], [35, 'קשיו', 'cashews'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(D, [300, 'מרק עוף', 'chicken soup'], [250, 'חזה עוף', 'chicken breast'], [90, 'לחם מלא', 'whole wheat bread'], [50, 'אבוקדו', 'avocado'], [60, 'חומוס', 'hummus'], [22, 'זיתים', 'olives'])),
    plan(291,
      meal(B, [90, 'לחם מלא', 'whole wheat bread'], [230, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables'], [24, 'זיתים', 'olives'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts']),
      meal(S, [220, 'סלט פירות', 'fruit salad'], [230, 'יוגורט חלבון', 'protein yogurt'], [30, 'גרנולה', 'granola'], [72, 'תמר', 'dates'], [90, 'לחם מלא', 'whole wheat bread'], [24, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [260, 'עוף', 'chicken'], [250, 'אורז', 'rice'], [150, 'אפונה', 'peas'], [120, 'סלט ירקות', 'vegetable salad'], [90, 'לחם', 'bread'], [60, 'חומוס', 'hummus'], [50, 'אבוקדו', 'avocado']),
      meal(S, [260, 'יוגורט יווני', 'Greek yogurt'], [21, 'דבש', 'honey'], [115, 'בננה', 'banana'], [35, 'קשיו', 'cashews'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(D, [230, 'פרגית', 'chicken thigh'], [200, 'ירקות', 'vegetables'], [270, 'בטטה', 'sweet potato'], [90, 'לחם', 'bread'], [50, 'אבוקדו', 'avocado'], [60, 'חומוס', 'hummus'])),
    plan(292,
      meal(B, [152, 'פנקייק', 'pancake'], [45, 'אבקת חלבון', 'protein powder'], [30, 'סירופ מייפל', 'maple syrup'], [150, 'תותים', 'strawberries'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts'], [60, 'גרנולה', 'granola']),
      meal(S, [106, 'חטיף חלבון', 'protein bar'], [148, 'קלמנטינה', 'clementine'], [72, 'תמר', 'dates'], [90, 'לחם מלא', 'whole wheat bread'], [24, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [260, 'נסיכת הנילוס', 'Nile perch'], [300, 'כוסמת', 'buckwheat'], [150, 'פטריות', 'mushrooms'], [14, 'שמן זית', 'olive oil'], [90, 'לחם', 'bread'], [68, 'חומוס', 'hummus'], [50, 'אבוקדו', 'avocado']),
      meal(S, [147, 'אפרסק', 'peach'], [220, 'גבינה לבנה 5%', 'white cheese 5%'], [115, 'בננה', 'banana'], [35, 'קשיו', 'cashews'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(D, [132, 'פסטרמה', 'turkey pastrami'], [90, 'לחם שיפון', 'rye bread'], [180, 'סלט ירקות', 'vegetable salad'], [150, 'ביצה קשה', 'hard-boiled egg'], [50, 'אבוקדו', 'avocado'], [68, 'חומוס', 'hummus'], [22, 'זיתים', 'olives'])),
    plan(293,
      meal(B, [150, 'ביצים', 'eggs'], [50, 'אבוקדו', 'avocado'], [90, 'לחם שיפון', 'rye bread'], [123, 'עגבנייה', 'tomato'], [372, 'מיץ תפוזים', 'orange juice', 'ml'], [30, 'אגוזים', 'nuts'], [60, 'גרנולה', 'granola']),
      meal(S, [244, 'חלב', 'milk', 'ml'], [45, 'אבקת חלבון', 'protein powder'], [72, 'תמר', 'dates'], [90, 'לחם מלא', 'whole wheat bread'], [24, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [240, 'סינטה בקר', 'beef sirloin'], [270, 'פסטה', 'pasta'], [120, 'פלפל', 'bell pepper'], [100, 'פטריות', 'mushrooms'], [90, 'לחם', 'bread'], [68, 'חומוס', 'hummus'], [50, 'אבוקדו', 'avocado']),
      meal(S, [300, 'אבטיח', 'watermelon'], [90, 'גבינה בולגרית 5%', 'Bulgarian cheese 5%'], [230, 'בננה', 'banana'], [35, 'קשיו', 'cashews'], [90, 'לחם מלא', 'whole wheat bread']),
      meal(D, [190, 'טונה במים', 'canned tuna in water'], [90, 'סלט ביצים', 'egg salad'], [80, 'חסה', 'lettuce'], [90, 'לחם שיפון', 'rye bread'], [150, 'מלפפון', 'cucumber'], [50, 'אבוקדו', 'avocado'], [68, 'חומוס', 'hummus'], [22, 'זיתים', 'olives'])),
  ],
};

// A part is data: which food and how many grams (or ml). Its numbers come from the food database, the same reading as
// the meal log; its words (a household amount, or a measure with the weight) come from utils/menuLine.js.
const readPart = ([amount, he, en, unit]) => {
  const foods = estimator.parse(`${amount} ${unit === 'ml' ? 'מ״ל' : 'גרם'} ${he}`).foods;
  return { foods, part: { id: foods.length ? foods[0].entry.id : null, amount, unit: unit === 'ml' ? 'ml' : 'g', he, en } };
};
const r1 = (x) => Math.round(x);
function computeMeal(m) {
  const sum = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  // `parts`: the same meal as data, so the line can be written in any language (utils/mealText.js) and split into
  // items (utils/mealItems.js); `he` and `en` are the lines the apps show
  const parts = m.parts.map((raw) => {
    const { foods, part } = readPart(raw);
    for (const f of foods) {
      const k = f.grams / 100;
      sum.calories += f.entry.cal * k; sum.protein += f.entry.p * k; sum.carbs += f.entry.c * k; sum.fat += f.entry.f * k;
    }
    return part;
  });
  return {
    type: m.type,
    he: parts.map((p) => writePart(p, 'he').text).join(' + '),
    en: parts.map((p) => writePart(p, 'en').text).join(' + '),
    parts,
    calories: r1(sum.calories), protein: r1(sum.protein), carbs: r1(sum.carbs), fat: r1(sum.fat),
  };
}

const mealPlans = Object.fromEntries(Object.entries(plansByRange).map(([range, list]) => [range, list.map((p) => {
  const meals = p.meals.map(computeMeal);
  const sum = (k) => meals.reduce((a, x) => a + x[k], 0);
  return { id: p.id, totalCalories: sum('calories'), totalProtein: sum('protein'), totalCarbs: sum('carbs'), totalFat: sum('fat'), meals };
})]));


// Find the right calorie range for a target
function getCalorieRange(target) {
  if (target <= 1500) return '1000-1500';
  if (target <= 2500) return '1500-2500';
  if (target <= 3500) return '2500-3500';
  if (target <= 4500) return '3500-4500';
  return '4500-6000';
}

// A plan's totals are always the sum of its meals. The numbers typed in the data
// file once drifted away from the meals (25 of 30 menus were off in calories, up
// to 500 kcal), so nothing downstream reads the typed totals any more.
function withTotals(plan) {
  const sum = (k) => plan.meals.reduce((a, m) => a + (m[k] || 0), 0);
  return { ...plan, totalCalories: sum('calories'), totalProtein: sum('protein'), totalCarbs: sum('carbs'), totalFat: sum('fat') };
}

// Get a menu within ±200 kcal of the day's target. Inside that window the menus
// are ranked by how close they come to ALL the targets — calories, protein, carbs
// and fat — and one of the best five is picked at random for day-to-day variety.
//   proteinTarget / macroTargets ({ carbs, fat }) are optional.
//   excludeId  a menu that must not come back (the one on screen).
//   seen       ids already shown this round: they are used again only when every
//              fitting menu was shown, and then the result says `newRound: true`.
// The result says how far it is: `gapKcal` = |menu total − target|, and
// `approximate: true` when no menu fits the window and this is only the closest.
const CALORIE_WINDOW = 200;

const allMenus = () => Object.values(mealPlans).flat().map(withTotals);

const describeMenu = (plan, calorieTarget, approximate) => ({
  ...plan,
  range: getCalorieRange(plan.totalCalories),
  approximate,
  gapKcal: Math.abs(plan.totalCalories - calorieTarget),
});

// The best fitting menu of `pool`, or null when none is inside the window
function pickFitting(pool, calorieTarget, proteinTarget, macroTargets, seen) {
  // Hard constraint: only menus within ±200 kcal of the target.
  const candidates = pool.filter(p => Math.abs(p.totalCalories - calorieTarget) <= CALORIE_WINDOW);
  if (candidates.length === 0) return null;
  const fresh = candidates.filter(p => !seen.has(p.id));
  const from = fresh.length ? fresh : candidates;

  // Relative distance from each target; protein and calories weigh double.
  const rel = (actual, target) => (target > 0 ? Math.abs(actual - target) / target : 0);
  const ranked = from.map(plan => {
    let score = 2 * rel(plan.totalCalories, calorieTarget) + 2 * rel(plan.totalProtein, proteinTarget);
    if (macroTargets) score += rel(plan.totalCarbs, macroTargets.carbs) + rel(plan.totalFat, macroTargets.fat);
    return { plan, score };
  });
  ranked.sort((a, b) => a.score - b.score);

  const topN = Math.min(5, ranked.length);
  const idx = Math.floor(Math.random() * topN);
  const picked = describeMenu(ranked[idx].plan, calorieTarget, false);
  return fresh.length || seen.size === 0 ? picked : { ...picked, newRound: true };
}

function getRandomMenu(calorieTarget, excludeId = null, proteinTarget = null, macroTargets = null, seen = []) {
  const allPlans = allMenus();
  const pool = excludeId ? allPlans.filter(p => p.id !== excludeId) : allPlans;
  if (pool.length === 0) return null;

  const picked = pickFitting(pool, calorieTarget, proteinTarget, macroTargets, new Set(seen));
  if (picked) return picked;

  // Fallback: no menu fits the window (the target sits in a gap, or above every
  // menu). Return the closest by calories, marked approximate, so the user still
  // gets a suggestion — and is told it is not a fit.
  const closest = pool
    .map(p => ({ plan: p, calDiff: Math.abs(p.totalCalories - calorieTarget) }))
    .sort((a, b) => a.calDiff - b.calDiff)[0];
  return describeMenu(closest.plan, calorieTarget, true);
}

// Find an alternative meal of the same type with similar calories.
// Tolerance is ±15% of current calories (with a 50 kcal floor for tiny snacks).
// With `ctx = { dayTotal, target }` (the day's current total and its target) the
// swap also respects the day's budget: a replacement that would push the day over
// 110% of the target is not offered while any other fits, and among the rest the
// ones that leave the day closest to the target come first.
// `excludeText` is the line of the meal being replaced. It is compared by the foods it names too, so a line the app
// kept from before a change of wording (or in another language) still excludes that meal.
function swapMeal(type, currentCalories, excludeText = null, ctx = null) {
  const foodsOf = (ids) => [...new Set(ids)].sort().join(',');
  const excluded = excludeText ? foodsOf(estimator.parse(excludeText).foods.map((f) => f.entry.id)) : '';
  const isCurrent = (m) => m.he === excludeText || (!!excluded && foodsOf(m.parts.map((x) => x.id)) === excluded);
  const allOfType = [];
  for (const range of Object.values(mealPlans)) {
    for (const plan of range) {
      for (const meal of plan.meals) {
        if (meal.type === type) allOfType.push(meal);
      }
    }
  }
  if (allOfType.length === 0) return null;

  const tolerance = Math.max(50, currentCalories * 0.15);
  let pool = allOfType.filter(m =>
    Math.abs(m.calories - currentCalories) <= tolerance &&
    !isCurrent(m)
  );

  // If the window is too tight, fall back to the 5 closest by calories.
  if (pool.length === 0) {
    pool = allOfType
      .filter(m => !isCurrent(m))
      .sort((a, b) => Math.abs(a.calories - currentCalories) - Math.abs(b.calories - currentCalories))
      .slice(0, 5);
  }
  if (pool.length === 0) return null;

  if (ctx && Number.isFinite(ctx.dayTotal) && Number.isFinite(ctx.target) && ctx.target > 0) {
    const resulting = (m) => ctx.dayTotal - currentCalories + m.calories;
    const limit = ctx.target * 1.10;
    let usable = pool.filter(m => resulting(m) <= limit);
    if (usable.length === 0) {
      // Nothing near the current meal fits the budget: look at every meal of this
      // type that does, the lightest change first.
      usable = allOfType
        .filter(m => !isCurrent(m) && resulting(m) <= limit)
        .sort((a, b) => Math.abs(a.calories - currentCalories) - Math.abs(b.calories - currentCalories))
        .slice(0, 5);
    }
    if (usable.length === 0) usable = pool; // every option overshoots: take the ones nearest the target
    usable = [...usable].sort((a, b) => Math.abs(resulting(a) - ctx.target) - Math.abs(resulting(b) - ctx.target));
    const top = usable.slice(0, 3);
    return top[Math.floor(Math.random() * top.length)];
  }

  return pool[Math.floor(Math.random() * pool.length)];
}

// Build a 7-day menu: seven different menus when enough of them fit each day's
// target, and never the same one two days in a row. `seen` (the ids of earlier
// weeks) are used only when no other fitting menu is left.
// `calorieTarget` / `proteinTarget` / `macroTargets` ({ carbs, fat }) may each be
// one value for all seven days or an array with one per day (training and rest
// days differ).
function getWeeklyMenu(calorieTarget, proteinTarget = null, macroTargets = null, seen = []) {
  const days = [];
  const used = new Set();
  const earlier = new Set(seen);
  const allPlans = allMenus();
  let prevId = null;
  const forDay = (v, i) => (Array.isArray(v) ? v[i] : v);
  for (let i = 0; i < 7; i++) {
    const unused = allPlans.filter(p => !used.has(p.id));
    const dayMenu = pickFitting(unused, forDay(calorieTarget, i), forDay(proteinTarget, i), forDay(macroTargets, i), earlier)
      || getRandomMenu(forDay(calorieTarget, i), prevId, forDay(proteinTarget, i), forDay(macroTargets, i));
    if (!dayMenu) continue;
    days.push(dayMenu);
    used.add(dayMenu.id);
    prevId = dayMenu.id;
  }
  return days;
}

module.exports = { mealPlans, getRandomMenu, getWeeklyMenu, getCalorieRange, swapMeal };
