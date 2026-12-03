# קורפוס הטקסט החופשי: נקודת הפתיחה (משימה 9, 2.12.2026)

המנוע כפי שהיה לפני שלב ה׳ (`utils/foodText.js`), מול `utils/foodText.corpus.json`. נוצר ב-`node scripts/food-corpus-report.js --md`.

170 מתוך 310 משפטים עוברים; 140 נכשלים.

| סוג | משפט | מה לא נכון |
|---|---|---|
| prompt | 200 חזה עוף 150 אורז | areto:chicken-breast: 100 g, expected 200; areto:chicken-breast: basis count-ignored, expected grams-implied; areto:rice: 100 g, expected 150; areto:rice: basis count-ignored, expected grams-implied |
| prompt | 200 גרם חזה עוף, 150 אורז, כף טחינה | areto:rice: 100 g, expected 150; areto:rice: basis count-ignored, expected grams-implied |
| prompt | זוג ביצים | areto:eggs: 50 g, expected 100; areto:eggs: marked assumed, but the amount was written |
| prompt | שלושת רבעי כוס אורז | areto:rice: 158 g, expected 118-119 |
| prompt | שתי משולשים של פיצה | areto:pizza: 100 g, expected 150-320 |
| prompt | נשנשתי קצת במבה וביסלי | areto:bamba: 100 g, expected 8-40; areto:bisli: 100 g, expected 8-40; not understood: נשנשתי, קצת |
| prompt | קפה עם חלב | areto:black-coffee: 100 g, expected 150-260; areto:milk: 244 g, expected 10-60 |
| prompt | חזה עוף מטוגן בשמן | missing areto:canola-oil |
| prompt | לא אכלתי לחם רק סלט | extra areto:bread (30 g); not understood: אכלתי |
| prompt | קורנפלקס עם חלבב ובננה | areto:cornflakes: 100 g, expected 20-60; missing areto:milk |
| prompt | הפוך גדול | areto:latte: 100 g, expected 300-480 |
| prompt | פד תאי | areto:pad-thai: 100 g, expected 150-450 |
| prompt | pho | areto:pho: 100 g, expected 200-700 |
| prompt | chicken tikka masala | areto:chicken-tikka-masala: 100 g, expected 150-450 |
| prompt | נס על חלב | areto:latte: 100 g, expected 150-300 |
| prompt | אכלתי היום בצהריים אצל אמא שלי צלחת אורז עם שניצל וקצת סלט | areto:rice: 100 g, expected 150-400; not understood: אכלתי, היום, בצהריים, אצל, אמא, שלי, צלחת, וקצת |
| prompt | בבוקר אכלתי 2 ביצים ופרוסת לחם, אחר כך קפה, בצהריים חזה עוף עם אורז ובערב יוגורט ובננה | areto:bread: marked assumed, but the amount was written; areto:black-coffee: 100 g, expected 150-260; not understood: בבוקר, אכלתי, ופרוסת, אחר, בצהריים, ובערב |
| prompt | i had like 2 eggs n toast then a coffee | areto:toast: 100 g, expected 20-60; areto:black-coffee: 100 g, expected 150-260; not understood: had, like, then |
| connectors | טוסט ועוד קפה | areto:toast: 100 g, expected 20-60; areto:black-coffee: 100 g, expected 150-260 |
| connectors | eggs & toast | areto:toast: 100 g, expected 20-60 |
| connectors | coffee w/ milk | areto:black-coffee: 100 g, expected 150-260; areto:milk: 244 g, expected 10-60 |
| connectors | burger n fries | missing areto:chips |
| connectors | לחם, חמאה, ריבה | areto:jam: 100 g, expected 10-30 |
| connectors | יוגורט עם גרנולה ופירות | missing areto:fruit-salad; extra areto:mashed-potatoes (100 g) |
| slang | דפקתי שניצל | not understood: דפקתי |
| slang | טחנתי פיצה | not understood: טחנתי |
| slang | זללתי שווארמה בפיתה | not understood: זללתי |
| slang | טרפתי חומוס | not understood: טרפתי |
| slang | נשנשתי פיצוחים | areto:nuts: 100 g, expected 15-60; not understood: נשנשתי |
| slang | גרעינים מול הטלוויזיה | areto:sunflower-seeds: 100 g, expected 15-60; extra areto:mussels (100 g) |
| slang | הזמנתי סושי | not understood: הזמנתי |
| slang | לקחתי שוקו | areto:chocolate-milk: 100 g, expected 200-300; not understood: לקחתי |
| slang | grabbed a burrito | areto:burrito: 100 g, expected 150-400; not understood: grabbed |
| slang | ate a banana | not understood: ate |
| verbs | שתיתי כוס חלב | not understood: שתיתי |
| verbs | אכלתי תפוח | not understood: אכלתי |
| verbs | הכנתי שקשוקה | areto:shakshuka: 100 g, expected 150-400; not understood: הכנתי |
| verbs | אני אוכל עכשיו פסטה | not understood: אני, אוכל, עכשיו |
| verbs | אכלנו פיצה | not understood: אכלנו |
| verbs | היום אכלתי בורקס | not understood: היום, אכלתי |
| verbs | בערב שתיתי בירה | areto:beer: 100 g, expected 300-550; not understood: בערב, שתיתי |
| verbs | I ate 2 apples | not understood: ate |
| verbs | had some rice | not understood: had, some |
| verbs | drank a glass of orange juice | areto:orange-juice: marked assumed, but the amount was written |
| spelling | קורנפלקס עם חלבב | areto:cornflakes: 100 g, expected 20-60; missing areto:milk |
| spelling | שניצלל | missing areto:schnitzel |
| spelling | bananna | missing areto:banana |
| spelling | chiken breast | missing areto:chicken-breast |
| vague | הרבה פסטה | areto:pasta: 100 g, expected 200-500 |
| vague | כמה זיתים | areto:olives: 100 g, expected 8-40 |
| vague | שלוק קולה | areto:cola: 330 g, expected 15-60 |
| vague | ביס מהעוגה | areto:cake: 100 g, expected 10-40 |
| vague | a bit of chocolate | areto:chocolate: 100 g, expected 5-30 |
| vague | lots of pasta | areto:pasta: 100 g, expected 200-500 |
| numbers | 150 אורז | areto:rice: 100 g, expected 150; areto:rice: basis count-ignored, expected grams-implied |
| numbers | אורז 150 | areto:rice: 100 g, expected 150; areto:rice: basis count-ignored, expected grams-implied |
| numbers | 300 שניצל | areto:schnitzel: 100 g, expected 300; areto:schnitzel: basis count-ignored, expected grams-implied |
| numbers | חזה עוף 180 | areto:chicken-breast: 100 g, expected 180; areto:chicken-breast: basis count-ignored, expected grams-implied |
| numbers | pasta 200 | areto:pasta: 100 g, expected 200; areto:pasta: basis count-ignored, expected grams-implied |
| fractions | half a pita | areto:pita: 100 g, expected 50; areto:pita: marked assumed, but the amount was written |
| fractions | שלושת רבעי פיתה | areto:pita: 100 g, expected 75; areto:pita: marked assumed, but the amount was written |
| negation | קפה בלי סוכר | areto:black-coffee: 100 g, expected 150-260 |
| negation | בלי סוכר ועוגה | missing areto:cake |
| negation | קפה בלי חלב וסוכר | areto:black-coffee: 100 g, expected 150-260 |
| negation | לא אכלתי לחם | extra areto:bread (30 g) |
| negation | סלט חוץ מהעגבניות | extra areto:tomato (123 g); "העגבניות" not reported as without |
| negation | I didn't have bread | extra areto:bread (30 g) |
| negation | salad except tomatoes | extra areto:tomato (123 g); "tomatoes" not reported as without |
| negation | tea with no sugar | areto:tea: 100 g, expected 150-260 |
| size | בננה קטנה | areto:banana: 115 g, expected 70-105 |
| size | בננה גדולה | areto:banana: 115 g, expected 125-170 |
| size | תפוח גדול | areto:apple: 180 g, expected 200-280 |
| size | פיצה ענקית | areto:pizza: 100 g, expected 200-800 |
| size | שווארמה XL | areto:shawarma: 100 g, expected 200-600 |
| size | large coffee | areto:black-coffee: 100 g, expected 300-500 |
| size | small apple | areto:apple: 180 g, expected 100-170 |
| size | פיתה קטנה | areto:pita: 100 g, expected 40-80 |
| state | חזה עוף צלוי 150 גרם | areto:chicken-breast: 100 g, expected 150; areto:chicken-breast: marked assumed, but the amount was written |
| list | חזה עוף 200 גרם, אורז 150 גרם, סלט ירקות, כף טחינה, פיתה, חומוס 50 גרם, 3 פלאפל, צ'יפס, קולה, אבטיח 300 גרם | areto:chicken-breast: 100 g, expected 200; areto:chicken-breast: marked assumed, but the amount was written; areto:rice: 200 g, expected 150; areto:salad: should be marked assumed |
| list | 200 גרם חזה עוף + 150 גרם אורז + כף שמן זית + חצי אבוקדו + עגבנייה + מלפפון + 2 ביצים + פרוסת לחם + כוס חלב + תפוח + 2 תמרים + כף חמאת בוטנים + יוגורט + בננה + 30 גרם גרנולה | areto:dates: 100 g, expected 8-60 |
| list | breakfast: 2 eggs, toast, coffee. lunch: chicken breast, rice, salad. dinner: yogurt, banana, granola, almonds, honey, tea | areto:toast: 100 g, expected 20-60; areto:black-coffee: 100 g, expected 150-260; areto:almonds: 100 g, expected 15-40; areto:tea: 100 g, expected 150-260 |
| day | בבוקר קפה ועוגייה, בצהריים שניצל עם פירה ובערב סלט עם טונה | areto:black-coffee: 100 g, expected 150-260; missing areto:chocolate-cookie |
| day | בוקר: חביתה ולחם. צהריים: אורז ועוף. ערב: יוגורט | not understood: בוקר, צהריים, ערב |
| day | היום בבוקר שתיתי קפה, אחר כך אכלתי בורקס, ואז בערב פסטה ברוטב עגבניות | areto:black-coffee: 100 g, expected 150-260; areto:pasta-with-tomato-sauce: 100 g, expected 150-400; not understood: היום, בבוקר, שתיתי, אחר, אכלתי, ואז, בערב |
| day | in the morning i had oatmeal, then for lunch a tuna sandwich and at night some ice cream | areto:oatmeal: 100 g, expected 30-60; extra areto:bread (60 g) |
| idiom | זה היה עוגה | extra areto:cake (100 g) |
| idiom | זה לא הכוס תה שלי | extra areto:tea (100 g) |
| idiom | piece of cake | extra areto:cake (100 g) |
| mixed | 2 eggs ופרוסת לחם | areto:bread: marked assumed, but the amount was written |
| mixed | קפה latte | areto:latte: 100 g, expected 150-300; extra areto:black-coffee (100 g) |
| mixed | pad thai עם עוף | areto:pad-thai: 100 g, expected 150-450 |
| prefix | ביצה ופרוסת לחם | areto:bread: marked assumed, but the amount was written |
| prefix | קפה וכוס מים | areto:black-coffee: 100 g, expected 150-260; areto:water: marked assumed, but the amount was written |
| prefix | סלט וכף טחינה | areto:tahini: marked assumed, but the amount was written |
| prefix | פיתה וחצי | areto:pita: 100 g, expected 150; areto:pita: marked assumed, but the amount was written |
| prefix | קפה עם כפית סוכר | areto:black-coffee: 100 g, expected 150-260 |
| prefix | כפית גדושה סוכר | areto:sugar: 4.2 g, expected 5-8 |
| prefix | פחית קולה | areto:cola: marked assumed, but the amount was written |
| prefix | בקבוק מים | areto:water: 237 g, expected 300-1600 |
| prefix | קערת אורז | areto:rice: 100 g, expected 150-400 |
| prefix | צלחת אורז | areto:rice: 100 g, expected 150-400 |
| aliases | שוקו | areto:chocolate-milk: 100 g, expected 200-300 |
| aliases | נס | areto:black-coffee: 100 g, expected 150-260 |
| aliases | נס קפה | areto:black-coffee: 100 g, expected 150-260 |
| aliases | פיצוחים | areto:nuts: 100 g, expected 15-60 |
| dish | שקשוקה | areto:shakshuka: 100 g, expected 150-400 |
| dish | סביח | areto:sabich: 100 g, expected 150-450 |
| dish | חמין | areto:cholent: 100 g, expected 150-450 |
| order | קפה 2 כפות סוכר | areto:black-coffee: 100 g, expected 150-260 |
| order | 150 גרם אורז ו200 גרם עוף | areto:chicken: 100 g, expected 200; areto:chicken: marked assumed, but the amount was written |
| units | ליטר מים | areto:water: 237 g, expected 1000 |
| units | קוביית שוקולד | areto:chocolate: 100 g, expected 5 |
| more | בייגל עם גבינת שמנת | areto:cream-cheese: 100 g, expected 15-60 |
| more | טוסט גבינה | areto:cheese: 100 g, expected 20-60 |
| more | סלט טונה | missing areto:tuna-salad-bowl; extra areto:salad (100 g); extra areto:tuna (100 g) |
| more | תה עם לימון | areto:tea: 100 g, expected 150-260; areto:lemon: 100 g, expected 5-60 |
| more | תה עם חלב | areto:tea: 100 g, expected 150-260; areto:milk: 244 g, expected 10-60 |
| more | קפה שחור | areto:black-coffee: 100 g, expected 150-260 |
| more | אספרסו כפול | extra areto:fava-beans (100 g) |
| more | קרמבו | areto:krembo: 100 g, expected 15-40 |
| more | 10 נאגטס | areto:nuggets: 100 g, expected 120-250 |
| more | סושי 8 יחידות | areto:sushi: 100 g, expected 150-300 |
| more | פופקורן | areto:popcorn: 100 g, expected 15-60 |
| more | דוריטוס | areto:doritos: 100 g, expected 25-80 |
| more | חטיף חלבון | areto:protein-bar: 100 g, expected 40-70 |
| more | דייסת שיבולת שועל | areto:oatmeal: 100 g, expected 30-60 |
| more | פסטה ברוטב עגבניות | areto:pasta-with-tomato-sauce: 100 g, expected 150-400 |
| more | סטייק אנטריקוט 300 גרם | extra areto:steak (100 g) |
| more | דג סלמון 200 גרם | extra areto:fish (100 g) |
| more | מרק עוף | missing areto:chicken-vegetable-soup; extra areto:chicken (100 g) |
| more | מרק עדשים | areto:lentil-soup: 100 g, expected 200-400 |
| more | בירה | areto:beer: 100 g, expected 300-550 |
| more | אבטיח | areto:watermelon: 100 g, expected 150-400 |
| more | oatmeal with banana | areto:oatmeal: 100 g, expected 30-60 |
| more | pizza slice | areto:pizza: 30 g, expected 70-160 |
| more | 2 slices of pizza | areto:pizza: 60 g, expected 140-320 |
| more | a can of coke | areto:cola: marked assumed, but the amount was written |
| more | bowl of cereal | missing areto:cornflakes |
| more | fries | missing areto:chips |
| more | tuna sandwich | extra areto:bread (60 g) |
