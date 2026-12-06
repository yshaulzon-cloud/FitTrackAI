// Daily meal plans organised by calorie ranges (30 plans × 5 meals).
//
// Since Dec 2026 (task 15) every meal is written as foods with explicit weights, and its calories, protein,
// carbs and fat are COMPUTED from the food database (data/foods, via utils/foodText.js) when this module loads.
// Nothing is typed by hand: the old hand-typed totals were more than 15% away from the database in 119 of 150
// meals. A part is [grams, Hebrew name, English name] or [millilitres, Hebrew, English, 'ml'] for a drink; the
// Hebrew name must be the name of ONE food in the database (utils/menus.test.js checks every part). When a plan
// leaves its calorie range, the grams are changed, never the numbers.
const { estimator } = require('../utils/calculations');

const B = 'breakfast'; const S = 'snack'; const L = 'lunch'; const D = 'dinner';
const meal = (type, ...parts) => ({ type, parts });
const plan = (id, ...meals) => ({ id, meals });

const plansByRange = {
  '1000-1500': [
    plan(1,
      meal(B, [100, 'ביצה קשה', 'hard-boiled egg'], [150, 'ירקות', 'vegetables'], [30, 'לחם מלא', 'whole wheat bread']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%'], [12, 'שקדים', 'almonds']),
      meal(L, [150, 'חזה עוף', 'chicken breast'], [200, 'סלט ירקות', 'vegetable salad'], [10, 'שמן זית', 'olive oil']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [300, 'מים', 'water', 'ml']),
      meal(D, [150, 'דג אמנון', 'tilapia'], [150, 'ברוקולי', 'broccoli'])),
    plan(2,
      meal(B, [250, 'שקשוקה', 'shakshuka'], [30, 'לחם מלא', 'whole wheat bread']),
      meal(S, [170, 'יוגורט יווני', 'Greek yogurt'], [21, 'דבש', 'honey']),
      meal(L, [150, 'טונה במים', 'canned tuna in water'], [100, 'אורז מלא', 'brown rice'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [53, 'חטיף חלבון', 'protein bar']),
      meal(D, [120, 'חזה הודו', 'turkey breast'], [200, 'ירקות', 'stir-fried vegetables'])),
    plan(3,
      meal(B, [100, 'חלבון ביצה', 'egg whites'], [50, 'ביצים', 'egg'], [100, 'ירקות', 'vegetables']),
      meal(S, [180, 'תפוח עץ', 'apple'], [32, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [130, 'חזה עוף', 'chicken breast'], [90, 'קינואה', 'quinoa']),
      meal(S, [30, 'גבינת שמנת 5%', 'cream cheese 5%'], [150, 'מלפפון', 'cucumber']),
      meal(D, [120, 'סלמון', 'salmon'], [150, 'אספרגוס', 'asparagus'])),
    plan(4,
      meal(B, [40, 'שיבולת שועל', 'oats'], [30, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana']),
      meal(S, [120, 'גזר', 'carrots'], [45, 'חומוס', 'hummus']),
      meal(L, [150, 'שווארמה הודו', 'turkey shawarma'], [100, 'פיתה', 'pita'], [100, 'סלט ירקות', 'vegetable salad']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%'], [120, 'עגבנייה', 'tomato']),
      meal(D, [130, 'סיבאס', 'sea bass'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(5,
      meal(B, [60, 'לחם מלא', 'whole wheat bread'], [30, 'גבינה צהובה 9%', 'yellow cheese 9%'], [120, 'עגבנייה', 'tomato'], [100, 'מלפפון', 'cucumber']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [15, 'שיבולת שועל', 'oats']),
      meal(L, [150, 'חזה הודו', 'turkey breast'], [130, 'בטטה', 'sweet potato'], [150, 'ירקות', 'vegetables']),
      meal(S, [18, 'שקדים', 'almonds'], [150, 'מלפפון', 'cucumber']),
      meal(D, [120, 'טונה במים', 'canned tuna in water'], [150, 'ירקות', 'vegetables'], [10, 'שמן זית', 'olive oil'])),
    plan(6,
      meal(B, [100, 'ביצים', 'eggs'], [150, 'קישוא', 'zucchini'], [30, 'לחם מלא', 'whole wheat bread'], [100, 'יוגורט', 'yogurt']),
      meal(S, [20, "זרעי צ'יה", 'chia seeds'], [200, 'חלב שקדים', 'almond milk', 'ml']),
      meal(L, [150, 'קציצות בשר', 'meatballs'], [100, 'אורז מלא', 'brown rice'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [150, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables']),
      meal(D, [130, 'דג אמנון', 'tilapia'], [200, 'ירקות בתנור', 'roasted vegetables'])),
    plan(7,
      meal(B, [100, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables'], [30, 'לחם שיפון', 'rye bread']),
      meal(S, [100, 'אבוקדו', 'avocado'], [10, 'מיץ לימון', 'lemon juice']),
      meal(L, [130, 'חזה עוף', 'chicken breast'], [150, 'ירקות', 'vegetables'], [100, 'אטריות אורז', 'rice noodles']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%']),
      meal(D, [300, 'מרק עוף', 'chicken soup'], [80, 'חזה עוף', 'chicken breast'])),
    plan(8,
      meal(B, [55, 'פנקייק', 'pancake'], [25, 'אבקת חלבון', 'protein powder'], [90, 'אוכמניות', 'blueberries']),
      meal(S, [150, 'יוגורט יווני 0%', 'Greek yogurt 0%'], [20, 'גרנולה', 'granola']),
      meal(L, [130, 'חזה עוף', 'chicken breast'], [65, 'לחמנייה', 'bread roll'], [130, 'סלט ירקות', 'vegetable salad']),
      meal(S, [25, 'אגוזי מלך', 'walnuts']),
      meal(D, [130, 'סלמון', 'salmon'], [130, 'ברוקולי', 'broccoli'], [10, 'מיץ לימון', 'lemon juice'])),
  ],
  '1500-2500': [
    plan(71,
      meal(B, [100, 'ביצים', 'eggs'], [50, 'לחם מלא', 'whole wheat bread'], [55, 'אבוקדו', 'avocado'], [120, 'ירקות', 'vegetables']),
      meal(S, [25, 'אבקת חלבון', 'protein powder'], [240, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [15, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [160, 'חזה עוף', 'chicken breast'], [160, 'אורז מלא', 'brown rice'], [160, 'סלט ירקות', 'vegetable salad']),
      meal(S, [120, "קוטג' 5%", 'cottage cheese 5%'], [120, 'סלט פירות', 'fruit salad'], [10, 'שקדים', 'almonds']),
      meal(D, [140, 'סלמון', 'salmon'], [120, 'קינואה', 'quinoa'], [160, 'ירקות בתנור', 'roasted vegetables'])),
    plan(72,
      meal(B, [50, 'שיבולת שועל', 'oats'], [30, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [15, 'אגוזים', 'nuts']),
      meal(S, [60, 'לחם מלא', 'whole wheat bread'], [50, 'חומוס', 'hummus'], [100, 'ירקות', 'vegetables']),
      meal(L, [180, 'שווארמה הודו', 'turkey shawarma'], [100, 'פיתה', 'pita'], [150, 'סלט ירקות', 'vegetable salad'], [20, 'טחינה', 'tahini']),
      meal(S, [170, 'יוגורט יווני', 'Greek yogurt'], [30, 'גרנולה', 'granola']),
      meal(D, [150, 'סינטה בקר', 'lean beef sirloin'], [200, 'בטטה', 'sweet potato'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(73,
      meal(B, [60, 'לחם מלא', 'whole wheat bread'], [70, 'אבוקדו', 'avocado'], [100, 'ביצים', 'eggs'], [25, 'גבינה צהובה', 'yellow cheese']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [300, 'מים', 'water', 'ml'], [40, 'שיבולת שועל', 'oats'], [16, 'חמאת שקדים', 'almond butter']),
      meal(L, [200, 'שניצל', 'chicken schnitzel'], [150, 'אורז', 'rice'], [200, 'סלט ישראלי', 'Israeli salad']),
      meal(S, [150, "קוטג'", 'cottage cheese'], [150, 'סלט פירות', 'fruit salad'], [20, 'אגוזים', 'nuts']),
      meal(D, [200, 'סיבאס', 'sea bass'], [200, 'תפוח אדמה', 'potato'], [150, 'ירקות', 'vegetables'])),
    plan(74,
      meal(B, [300, 'שקשוקה', 'shakshuka'], [60, 'לחם מלא', 'whole wheat bread']),
      meal(S, [53, 'חטיף חלבון', 'protein bar'], [180, 'תפוח עץ', 'apple']),
      meal(L, [170, 'חזה עוף', 'chicken breast'], [150, 'בורגול', 'bulgur'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [100, 'גבינה לבנה 5%', 'white cheese 5%'], [150, 'ירקות', 'vegetables'], [15, 'זיתים', 'olives']),
      meal(D, [150, 'טונה', 'tuna'], [200, 'ירקות', 'stir-fried vegetables'])),
    plan(75,
      meal(B, [40, 'גרנולה', 'granola'], [170, 'יוגורט יווני', 'Greek yogurt'], [150, 'סלט פירות', 'fruit salad'], [21, 'דבש', 'honey']),
      meal(S, [100, 'טונה במים', 'canned tuna in water'], [30, 'קרקרים', 'crackers']),
      meal(L, [200, 'עוף', 'chicken'], [150, 'קוסקוס', 'couscous'], [150, 'ירקות', 'vegetables']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [300, 'מים', 'water', 'ml'], [115, 'בננה', 'banana']),
      meal(D, [170, 'סלמון', 'salmon'], [150, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'])),
    plan(76,
      meal(B, [100, 'ביצים', 'eggs'], [20, 'גבינה צהובה', 'yellow cheese'], [120, 'ירקות', 'vegetables'], [50, 'לחם', 'bread']),
      meal(S, [120, "קוטג' 5%", 'cottage cheese 5%'], [25, 'גרנולה', 'granola'], [10, 'דבש', 'honey']),
      meal(L, [150, 'המבורגר', 'beef burger'], [55, 'לחמנייה', 'bread roll'], [160, 'תפוח אדמה', 'potato']),
      meal(S, [25, 'שקדים', 'almonds'], [150, 'תפוח עץ', 'apple']),
      meal(D, [150, 'חזה הודו', 'turkey breast'], [120, 'פסטה מלאה', 'whole wheat pasta'], [80, 'רוטב עגבניות', 'tomato sauce'])),
    plan(77,
      meal(B, [70, 'פנקייק', 'pancake'], [25, 'אבקת חלבון', 'protein powder'], [30, 'סירופ מייפל', 'maple syrup'], [75, 'אוכמניות', 'blueberries'], [10, 'אגוזים', 'nuts']),
      meal(S, [45, 'לחם מלא', 'whole wheat bread'], [25, 'חמאת בוטנים', 'peanut butter'], [115, 'בננה', 'banana']),
      meal(L, [150, 'עוף', 'chicken'], [150, 'אורז', 'rice'], [120, 'ירקות', 'vegetables'], [45, 'חומוס', 'hummus']),
      meal(S, [25, 'אבקת חלבון', 'protein powder'], [230, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats']),
      meal(D, [150, 'סינטה בקר', 'beef sirloin'], [150, 'בטטה', 'sweet potato'], [120, 'סלט ירקות', 'vegetable salad'], [10, 'שמן זית', 'olive oil'])),
    plan(78,
      meal(B, [40, 'שיבולת שועל', 'oats'], [170, 'חלב', 'milk', 'ml'], [25, 'אבקת חלבון', 'protein powder'], [40, 'תמר', 'dates'], [10, 'שקדים', 'almonds']),
      meal(S, [120, 'כריך טונה', 'tuna sandwich'], [85, 'ירקות', 'vegetables']),
      meal(L, [170, 'שניצל', 'schnitzel'], [170, 'בטטה', 'sweet potato'], [120, 'סלט ירקות', 'vegetable salad']),
      meal(S, [140, 'יוגורט יווני', 'Greek yogurt'], [120, 'סלט פירות', 'fruit salad'], [15, 'אגוזי מלך', 'walnuts']),
      meal(D, [150, 'סלמון', 'salmon'], [120, 'קינואה', 'quinoa'], [120, 'ירקות', 'vegetables'])),
  ],
  '2500-3500': [
    plan(141,
      meal(B, [150, 'ביצים', 'eggs'], [70, 'לחם מלא', 'whole wheat bread'], [75, 'אבוקדו', 'avocado'], [25, 'גבינה צהובה', 'yellow cheese']),
      meal(S, [25, 'אבקת חלבון', 'protein powder'], [220, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats'], [10, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [190, 'חזה עוף', 'chicken breast'], [180, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'], [45, 'חומוס', 'hummus']),
      meal(S, [150, "קוטג' 5%", 'cottage cheese 5%'], [30, 'גרנולה', 'granola'], [115, 'בננה', 'banana'], [15, 'אגוזים', 'nuts']),
      meal(D, [150, 'סלמון', 'salmon'], [150, 'פסטה מלאה', 'whole wheat pasta'], [10, 'שמן זית', 'olive oil'], [110, 'ירקות', 'vegetables'])),
    plan(142,
      meal(B, [45, 'שיבולת שועל', 'oats'], [50, 'ביצים', 'eggs'], [180, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [10, 'חמאת שקדים', 'almond butter'], [10, 'דבש', 'honey']),
      meal(S, [75, 'חזה עוף', 'chicken breast'], [45, 'לחם מלא', 'whole wheat bread'], [20, 'גבינה צהובה', 'yellow cheese'], [75, 'ירקות', 'vegetables']),
      meal(L, [180, 'סינטה בקר', 'beef sirloin'], [220, 'בטטה', 'sweet potato'], [150, 'סלט ירקות', 'vegetable salad'], [5, 'שמן זית', 'olive oil']),
      meal(S, [20, 'אבקת חלבון', 'protein powder'], [30, 'שיבולת שועל', 'oats'], [25, 'חמאת בוטנים', 'peanut butter'], [220, 'חלב', 'milk', 'ml']),
      meal(D, [150, 'עוף', 'chicken'], [150, 'אורז', 'rice'], [150, 'ירקות', 'stir-fried vegetables'], [20, 'טחינה', 'tahini'])),
    plan(143,
      meal(B, [90, 'פנקייק', 'pancake'], [30, 'אבקת חלבון', 'protein powder'], [150, 'סלט פירות', 'fruit salad'], [30, 'סירופ מייפל', 'maple syrup'], [15, 'אגוזים', 'nuts']),
      meal(S, [170, 'יוגורט יווני', 'Greek yogurt'], [30, 'גרנולה', 'granola'], [14, 'דבש', 'honey'], [15, 'שקדים', 'almonds']),
      meal(L, [220, 'שווארמה הודו', 'turkey shawarma'], [100, 'פיתה', 'pita'], [60, 'חומוס', 'hummus'], [150, 'סלט ירקות', 'vegetable salad'], [20, 'טחינה', 'tahini']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [300, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [16, 'חמאת בוטנים', 'peanut butter']),
      meal(D, [200, 'דג סול', 'sole'], [150, 'אורז', 'rice'], [200, 'ירקות בתנור', 'roasted vegetables'])),
    plan(144,
      meal(B, [150, 'ביצים', 'eggs'], [70, 'אבוקדו', 'avocado'], [65, 'לחם', 'bread'], [20, 'גבינה צהובה', 'yellow cheese']),
      meal(S, [210, 'חלב', 'milk', 'ml'], [20, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats'], [10, 'חמאת שקדים', 'almond butter']),
      meal(L, [200, 'חזה עוף', 'chicken breast'], [230, 'אורז', 'rice'], [140, 'סלט ירקות', 'vegetable salad'], [45, 'חומוס', 'hummus']),
      meal(S, [130, 'כריך טונה', 'tuna sandwich'], [50, 'אבוקדו', 'avocado'], [20, 'גבינה צהובה', 'yellow cheese']),
      meal(D, [160, 'סינטה בקר', 'beef sirloin'], [180, 'פסטה', 'pasta'], [110, 'ירקות', 'vegetables'], [5, 'שמן זית', 'olive oil'])),
    plan(145,
      meal(B, [55, 'שיבולת שועל', 'oats'], [100, 'ביצים', 'eggs'], [210, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [35, 'תמר', 'dates']),
      meal(S, [70, 'חזה הודו', 'turkey breast'], [40, 'לחם מלא', 'whole wheat bread'], [50, 'אבוקדו', 'avocado'], [20, 'גבינה צהובה', 'yellow cheese'], [70, 'ירקות', 'vegetables']),
      meal(L, [210, 'עוף', 'chicken'], [220, 'אורז', 'rice'], [55, 'חומוס', 'hummus'], [210, 'סלט ירקות', 'vegetable salad']),
      meal(S, [40, 'אבקת חלבון', 'protein powder'], [280, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [30, 'שיבולת שועל', 'oats'], [20, 'חמאת בוטנים', 'peanut butter']),
      meal(D, [170, 'סלמון', 'salmon'], [210, 'בטטה', 'sweet potato'], [100, 'ירקות', 'vegetables'], [20, 'טחינה', 'tahini'])),
    plan(146,
      meal(B, [120, 'לחם', 'bread'], [150, 'ביצים', 'eggs'], [70, 'אבוקדו', 'avocado'], [120, 'עגבנייה', 'tomato']),
      meal(S, [200, "קוטג' 5%", 'cottage cheese 5%'], [150, 'סלט פירות', 'fruit salad'], [30, 'גרנולה', 'granola'], [20, 'אגוזים', 'nuts']),
      meal(L, [180, 'קציצות בשר', 'beef meatballs'], [200, 'אורז', 'rice'], [150, 'סלט ירקות', 'vegetable salad'], [30, 'טחינה', 'tahini']),
      meal(S, [30, 'אבקת חלבון', 'protein powder'], [300, 'מים', 'water', 'ml'], [115, 'בננה', 'banana'], [16, 'חמאת שקדים', 'almond butter']),
      meal(D, [200, 'חזה הודו', 'turkey breast'], [200, 'פסטה מלאה', 'whole wheat pasta'], [150, 'ירקות', 'vegetables'], [10, 'שמן זית', 'olive oil'])),
  ],
  '3500-4500': [
    plan(211,
      meal(B, [150, 'ביצים', 'eggs'], [80, 'לחם', 'bread'], [65, 'אבוקדו', 'avocado'], [20, 'גבינה צהובה', 'yellow cheese'], [160, 'חלב', 'milk', 'ml']),
      meal(S, [200, 'חלב', 'milk', 'ml'], [40, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [35, 'שיבולת שועל', 'oats'], [20, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [200, 'חזה עוף', 'chicken breast'], [260, 'אורז', 'rice'], [50, 'חומוס', 'hummus'], [130, 'סלט ירקות', 'vegetable salad'], [10, 'שמן זית', 'olive oil']),
      meal(S, [200, 'כריך טונה', 'tuna sandwich'], [65, 'אבוקדו', 'avocado'], [50, 'ביצים', 'egg']),
      meal(D, [160, 'סינטה בקר', 'beef sirloin'], [200, 'פסטה', 'pasta'], [100, 'ירקות', 'vegetables'], [20, 'טחינה', 'tahini'])),
    plan(212,
      meal(B, [65, 'שיבולת שועל', 'oats'], [150, 'ביצים', 'eggs'], [190, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [30, 'תמר', 'dates'], [15, 'שקדים', 'almonds']),
      meal(S, [95, 'חזה עוף', 'chicken breast'], [75, 'לחם מלא', 'whole wheat bread'], [20, 'גבינה צהובה', 'yellow cheese'], [65, 'אבוקדו', 'avocado']),
      meal(L, [190, 'שניצל', 'schnitzel'], [310, 'אורז', 'rice'], [130, 'סלט ירקות', 'vegetable salad'], [55, 'חומוס', 'hummus']),
      meal(S, [40, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [35, 'שיבולת שועל', 'oats'], [10, 'חמאת שקדים', 'almond butter'], [190, 'חלב', 'milk', 'ml']),
      meal(D, [180, 'סלמון', 'salmon'], [190, 'בטטה', 'sweet potato'], [95, 'ירקות', 'vegetables'], [20, 'טחינה', 'tahini'], [40, 'לחם', 'bread'])),
    plan(213,
      meal(B, [150, 'ביצים', 'eggs'], [65, 'לחם', 'bread'], [75, 'אבוקדו', 'avocado'], [20, 'גבינה צהובה', 'yellow cheese'], [190, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [150, "קוטג'", 'cottage cheese'], [30, 'גרנולה', 'granola'], [110, 'סלט פירות', 'fruit salad'], [15, 'אגוזים', 'nuts'], [15, 'דבש', 'honey']),
      meal(L, [210, 'עוף', 'chicken'], [220, 'פסטה', 'pasta'], [110, 'רוטב עגבניות', 'tomato sauce'], [150, 'סלט ירקות', 'vegetable salad']),
      meal(S, [20, 'אבקת חלבון', 'protein powder'], [220, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [25, 'חמאת בוטנים', 'peanut butter'], [30, 'שיבולת שועל', 'oats']),
      meal(D, [190, 'בשר טחון', 'ground beef'], [150, 'אורז', 'rice'], [110, 'שעועית', 'beans'], [110, 'ירקות', 'vegetables'], [10, 'שמן זית', 'olive oil'])),
    plan(214,
      meal(B, [85, 'פנקייק', 'pancake'], [40, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'banana'], [30, 'סירופ מייפל', 'maple syrup'], [100, 'ביצים', 'eggs']),
      meal(S, [280, 'חלב', 'milk', 'ml'], [40, 'אבקת חלבון', 'protein powder'], [40, 'שיבולת שועל', 'oats'], [115, 'בננה', 'banana'], [20, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [240, 'עוף', 'chicken'], [330, 'אורז', 'rice'], [55, 'חומוס', 'hummus'], [140, 'סלט ירקות', 'vegetable salad'], [20, 'טחינה', 'tahini']),
      meal(S, [85, 'לחם', 'bread'], [50, 'ביצים', 'eggs'], [70, 'אבוקדו', 'avocado'], [20, 'גבינה צהובה', 'yellow cheese']),
      meal(D, [210, 'סטייק', 'steak'], [140, 'בטטה', 'sweet potato'], [140, 'אורז', 'rice'], [100, 'ירקות', 'vegetables'], [10, 'שמן זית', 'olive oil'])),
    plan(215,
      meal(B, [75, 'שיבולת שועל', 'oats'], [100, 'ביצים', 'eggs'], [190, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [30, 'תמר', 'dates'], [10, 'אגוזים', 'nuts'], [15, 'דבש', 'honey']),
      meal(S, [95, 'חזה הודו', 'turkey breast'], [75, 'לחם מלא', 'whole wheat bread'], [20, 'גבינה צהובה', 'yellow cheese'], [45, 'אבוקדו', 'avocado'], [35, 'חומוס', 'hummus']),
      meal(L, [220, 'שניצל', 'schnitzel'], [290, 'אורז', 'rice'], [120, 'סלט ירקות', 'vegetable salad'], [50, 'חומוס', 'hummus'], [20, 'טחינה', 'tahini']),
      meal(S, [35, 'אבקת חלבון', 'protein powder'], [250, 'חלב', 'milk', 'ml'], [115, 'בננה', 'banana'], [20, 'חמאת שקדים', 'almond butter'], [35, 'שיבולת שועל', 'oats']),
      meal(D, [190, 'סלמון', 'salmon'], [220, 'פסטה', 'pasta'], [120, 'ירקות בתנור', 'roasted vegetables'], [10, 'שמן זית', 'olive oil'])),
  ],
  '4500-6000': [
    plan(281,
      meal(B, [200, 'ביצים', 'eggs'], [80, 'לחם', 'bread'], [65, 'אבוקדו', 'avocado'], [20, 'גבינה צהובה', 'yellow cheese'], [160, 'חלב', 'milk', 'ml'], [160, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [260, 'חלב', 'milk', 'ml'], [60, 'אבקת חלבון', 'protein powder'], [115, 'בננה', 'bananas'], [40, 'שיבולת שועל', 'oats'], [20, 'חמאת בוטנים', 'peanut butter']),
      meal(L, [260, 'עוף', 'chicken'], [320, 'אורז', 'rice'], [55, 'חומוס', 'hummus'], [130, 'סלט ירקות', 'vegetable salad'], [10, 'שמן זית', 'olive oil'], [40, 'לחם', 'bread']),
      meal(S, [200, 'כריך טונה', 'tuna sandwich'], [50, 'ביצים', 'eggs'], [65, 'אבוקדו', 'avocado'], [20, 'גבינה צהובה', 'yellow cheese'], [256, 'שייק חלבון', 'protein shake']),
      meal(D, [230, 'סטייק', 'steak'], [200, 'בטטה', 'sweet potato'], [130, 'אורז', 'rice'], [100, 'ירקות', 'vegetables'], [20, 'טחינה', 'tahini'], [40, 'לחם', 'bread'])),
    plan(282,
      meal(B, [85, 'שיבולת שועל', 'oats'], [200, 'ביצים', 'eggs'], [210, 'חלב', 'milk', 'ml'], [115, 'בננה', 'bananas'], [15, 'אגוזים', 'nuts'], [15, 'דבש', 'honey']),
      meal(S, [110, 'חזה עוף', 'chicken breast'], [85, 'לחם מלא', 'whole wheat bread'], [20, 'גבינה צהובה', 'yellow cheese'], [70, 'אבוקדו', 'avocado'], [40, 'חומוס', 'hummus']),
      meal(L, [250, 'שניצל', 'schnitzel'], [260, 'פסטה', 'pasta'], [110, 'רוטב עגבניות', 'tomato sauce'], [140, 'סלט ירקות', 'vegetable salad'], [40, 'לחם', 'bread']),
      meal(S, [280, 'חלב', 'milk', 'ml'], [40, 'אבקת חלבון', 'protein powder'], [53, 'חטיף חלבון', 'protein bar'], [110, 'סלט פירות', 'fruit salad']),
      meal(D, [210, 'סלמון', 'salmon'], [220, 'אורז', 'rice'], [140, 'בטטה', 'sweet potato'], [110, 'ירקות', 'vegetables'], [20, 'טחינה', 'tahini'], [40, 'לחם', 'bread'])),
    plan(283,
      meal(B, [95, 'פנקייק', 'pancake'], [150, 'ביצים', 'eggs'], [25, 'סירופ מייפל', 'maple syrup'], [115, 'בננה', 'banana'], [170, 'חלב', 'milk', 'ml'], [170, 'מיץ תפוזים', 'orange juice', 'ml']),
      meal(S, [320, 'חלב', 'milk', 'ml'], [60, 'אבקת חלבון', 'protein powder'], [55, 'שיבולת שועל', 'oats'], [40, 'לחם', 'bread'], [20, 'חמאת בוטנים', 'peanut butter'], [115, 'בננה', 'banana']),
      meal(L, [290, 'עוף', 'chicken'], [410, 'אורז', 'rice'], [55, 'חומוס', 'hummus'], [130, 'סלט ירקות', 'vegetable salad'], [10, 'שמן זית', 'olive oil'], [40, 'לחם', 'bread'], [20, 'טחינה', 'tahini']),
      meal(S, [80, 'לחם', 'bread'], [50, 'ביצים', 'eggs'], [20, 'גבינה צהובה', 'yellow cheese'], [65, 'אבוקדו', 'avocado'], [256, 'שייק חלבון', 'protein shake']),
      meal(D, [250, 'סינטה בקר', 'beef sirloin'], [220, 'פסטה', 'pasta'], [95, 'ירקות', 'vegetables'], [10, 'שמן זית', 'olive oil'], [40, 'לחם', 'bread'])),
  ],
};

// A part as written in the menu line, and its foods as the engine reads them (the same reading as the meal log).
const partText = ([amount, he, en, unit]) => ({
  he: unit === 'ml' ? `${amount} מ״ל ${he}` : `${amount} גרם ${he}`,
  en: unit === 'ml' ? `${amount} ml ${en}` : `${amount} g ${en}`,
});
const r1 = (x) => Math.round(x);
function computeMeal(m) {
  const texts = m.parts.map(partText);
  const sum = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  // `parts`: the same meal as data — which food, how many grams (or ml) — so the line can be written in any language
  // from the food names of the database (utils/mealText.js); `he` and `en` stay as they were for the apps that read them
  const parts = [];
  m.parts.forEach((part, i) => {
    const foods = estimator.parse(texts[i].he).foods;
    for (const f of foods) {
      const k = f.grams / 100;
      sum.calories += f.entry.cal * k; sum.protein += f.entry.p * k; sum.carbs += f.entry.c * k; sum.fat += f.entry.f * k;
    }
    parts.push({ id: foods.length ? foods[0].entry.id : null, amount: part[0], unit: part[3] === 'ml' ? 'ml' : 'g' });
  });
  return {
    type: m.type,
    he: texts.map((t) => t.he).join(' + '),
    en: texts.map((t) => t.en).join(' + '),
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
// The result says how far it is: `gapKcal` = |menu total − target|, and
// `approximate: true` when no menu fits the window and this is only the closest.
const CALORIE_WINDOW = 200;

function getRandomMenu(calorieTarget, excludeId = null, proteinTarget = null, macroTargets = null) {
  const allPlans = Object.values(mealPlans).flat().map(withTotals);
  const pool = excludeId ? allPlans.filter(p => p.id !== excludeId) : allPlans;
  if (pool.length === 0) return null;

  const describe = (plan, approximate) => ({
    ...plan,
    range: getCalorieRange(plan.totalCalories),
    approximate,
    gapKcal: Math.abs(plan.totalCalories - calorieTarget),
  });

  // Hard constraint: only menus within ±200 kcal of the target.
  const candidates = pool.filter(p => Math.abs(p.totalCalories - calorieTarget) <= CALORIE_WINDOW);

  // Fallback: no menu fits the window (the target sits in a gap, or above every
  // menu). Return the closest by calories, marked approximate, so the user still
  // gets a suggestion — and is told it is not a fit.
  if (candidates.length === 0) {
    const closest = pool
      .map(p => ({ plan: p, calDiff: Math.abs(p.totalCalories - calorieTarget) }))
      .sort((a, b) => a.calDiff - b.calDiff)[0];
    return describe(closest.plan, true);
  }

  // Relative distance from each target; protein and calories weigh double.
  const rel = (actual, target) => (target > 0 ? Math.abs(actual - target) / target : 0);
  const ranked = candidates.map(plan => {
    let score = 2 * rel(plan.totalCalories, calorieTarget) + 2 * rel(plan.totalProtein, proteinTarget);
    if (macroTargets) score += rel(plan.totalCarbs, macroTargets.carbs) + rel(plan.totalFat, macroTargets.fat);
    return { plan, score };
  });
  ranked.sort((a, b) => a.score - b.score);

  const topN = Math.min(5, ranked.length);
  const idx = Math.floor(Math.random() * topN);
  return describe(ranked[idx].plan, false);
}

// Find an alternative meal of the same type with similar calories.
// Tolerance is ±15% of current calories (with a 50 kcal floor for tiny snacks).
// With `ctx = { dayTotal, target }` (the day's current total and its target) the
// swap also respects the day's budget: a replacement that would push the day over
// 110% of the target is not offered while any other fits, and among the rest the
// ones that leave the day closest to the target come first.
function swapMeal(type, currentCalories, excludeText = null, ctx = null) {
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
    m.he !== excludeText
  );

  // If the window is too tight, fall back to the 5 closest by calories.
  if (pool.length === 0) {
    pool = allOfType
      .filter(m => m.he !== excludeText)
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
        .filter(m => m.he !== excludeText && resulting(m) <= limit)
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

// Build a 7-day menu by picking a fresh daily menu for each day, excluding
// the previous day's plan id so two consecutive days don't repeat.
// `calorieTarget` / `proteinTarget` / `macroTargets` ({ carbs, fat }) may each be
// one value for all seven days or an array with one per day (training and rest
// days differ).
function getWeeklyMenu(calorieTarget, proteinTarget = null, macroTargets = null) {
  const days = [];
  let prevId = null;
  const forDay = (v, i) => (Array.isArray(v) ? v[i] : v);
  for (let i = 0; i < 7; i++) {
    const dayMenu = getRandomMenu(forDay(calorieTarget, i), prevId, forDay(proteinTarget, i), forDay(macroTargets, i));
    if (!dayMenu) continue;
    days.push(dayMenu);
    prevId = dayMenu.id;
  }
  return days;
}

module.exports = { mealPlans, getRandomMenu, getWeeklyMenu, getCalorieRange, swapMeal };
