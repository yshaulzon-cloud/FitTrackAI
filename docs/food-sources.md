# מקורות מאגר המאכלים

מסמך זה מתעד את המקורות הרשמיים שמהם ייבנה מאגר המאכלים החדש (`server/data/foods/`): גרסה, רישיון, ייחוס נדרש, והשימוש אצלנו. הכלל שמעל הכל: **אין ערך בלי מקור.**

סטטוס (3.12.2026, כל 17 המשימות הושלמו; לא נשמר ב-git ולא נפרס): המאגר בנוי ופועל בקבצים המקומיים, בלי commit ובלי פריסה. 713 מאכלים מנוהלים (89 מוצלבים, 293 ממקור יחיד, 129 מנות ומתכונים, 202 לא מאומתים) ועוד קטלוג של 33,788 רשומות לחיפוש. הסעיפים 1–9 הם התיעוד המקורי של שלב א׳ (רישיונות והחלטות, 29.11.2026); 10–15 מתעדים את הבנייה, השלבים ב׳–ו׳ והכללים. הדוח המלא שנוצר מהבנייה: `docs/food-db-report.md`.

## סיכום

| מקור | גרסה | רישיון | שימוש מסחרי באפליקציה | ייחוס | תפקיד אצלנו |
|---|---|---|---|---|---|
| משרד הבריאות, מאגר המידע התזונתי הלאומי (data.gov.il, `nutrition-database`) | מצרכים 26.10.2022, מתכונים 11.7.2022 | רישיון האתר data.gov.il (ה-dataset מסומן "Other (Open)" בלי רישיון משלו) | **מותר במפורש** | חובה לציין מקור, בלי נוסח מחייב | ראשי למוצרים ומנות ישראליים, מתכונים, מידות ביתיות |
| USDA FoodData Central | Foundation 10/2026, SR Legacy 04/2018, FNDDS 10/2024 | CC0 1.0 (נחלת הכלל) | מותר, בלי צורך בהיתר | בקשה (לא חובה) לציין FDC | ראשי למזון בסיסי, נא ומבושל; FNDDS למנות |
| BLS 4.0, Max Rubner-Institut (גרמניה) | 4.0, דצמבר 2025 | CC BY 4.0 | מותר במפורש (כולל "App- und Softwareentwicklung") | חובה, בנוסח קבוע | הצלבה, ומאכלים שחסרים בשניים הראשונים |
| UK CoFID 2021 (McCance and Widdowson's) | 19.3.2021 | Open Government Licence v3.0 (רישיון כללי של gov.uk, אין רישיון ייעודי) | מותר במפורש ב-OGL | חובה, בנוסח קבוע של OGL | הצלבה |
| Canadian Nutrient File (Health Canada) | 2026 | Open Government Licence – Canada | (לפי OGL-Canada; טקסט הרישיון עצמו לא נקרא) | חובה לפי OGL-Canada | הצלבה בלבד; 4,325 מתוך 5,993 רשומות נשענות על USDA באנרגיה או במאקרו, ולכן לא נחשבות הצלבה עצמאית (סעיף 5) |
| AFCD Release 3 (FSANZ, אוסטרליה) | Release 3 (דף עודכן 18.5.2026) | CC BY 4.0 Australia | מותר במפורש | "© Food Standards Australia New Zealand" | הצלבה בלבד |
| CIQUAL 2025 (ANSES, צרפת) | לא נבדק | לא אומת (האתר החזיר 503) | — | — | לא בשימוש עד שיאומת |
| Fineli (THL, פינלנד) | לא נבדק | לא אומת (האתר החזיר 403) | — | — | לא בשימוש עד שיאומת |
| Open Food Facts | — | ODbL (מאגר), DbCL (תוכן), CC BY-SA (תמונות) | ראו החלטה ג׳ | חובה | ממתין להחלטה ג׳ |

## 1. משרד הבריאות: מאגר המידע התזונתי הלאומי ("צמרת")

- **URL:** `https://data.gov.il/api/3/action/package_show?id=nutrition-database` (מטא-דאטה). דף ה-dataset `https://data.gov.il/dataset/nutrition-database` מחזיר 404. הקבצים בתבנית `https://e.data.gov.il/dataset/d4f9c425-d657-4852-bd58-0cceb96a5f6d/resource/<id>/download/<file>`.
- **מטא-דאטה:** `license_id: other-open`, `license_title: Other (Open)`, בלי `license_url` ובלי טקסט רישיון. `metadata_modified: 2023-03-21`. תדירות "Quarter", עדכון "Manual". הנתונים עצמם מ-2022.
- **הרישיון בפועל:** דף תנאי השימוש `https://data.gov.il/he/terms-of-use` (פורסם 01/01/2018, עודכן 30/08/2025) קובע: "השימוש במאגרי המידע... אינו כפוף לתנאי השימוש, אלא לרישיון השימוש המובא להלן. ככל שלמאגר מידע מוצמד רישיון שימוש השונה מהרישיון המובא להלן, יגבר הרישיון המוצמד". ל-dataset אין רישיון שונה מוצמד, ולכן חל רישיון האתר.
- **שימושים מותרים (ציטוט):** "אתה רשאי להעתיק את המידע, להפיץ אותו, להעמיד אותו לרשות לציבור, לשדר אותו, לבצע שינויים טכניים במידע וליצור ממנו יצירות נגזרות בכל מדיום או פורמט. אתה רשאי לעשות שימוש במידע באופן מסחרי ובאופן שאינו מסחרי."
- **מוצר ערך מוסף:** הרישיון מגדיר "מוצר ערך מוסף" כ"כל מוצר, שירות או יישום שנוצר על ידך ובו נעשה שימוש במידע". הזכויות במוצר שייכות לנו, והזכויות במידע עצמו נשארות של המדינה.
- **שימושים אסורים, רלוונטיים לנו:** להציג את המידע "באופן מטעה... או לשנות את המידע בדרך שתגרום לסילופו".
- **העדר גושפנקא:** אסור לרמוז ש"המדינה מעניקה חסות או נותנת גושפנקא". אז הייחוס יהיה "מקור הנתונים", ולא "מאושר על ידי משרד הבריאות".
- **ייחוס (ציטוט):** "בשימוש במידע, עליך לציין את מקור המידע." אין נוסח מחייב.
- **חריגים:** הרישיון לא חל על "זכויות צד שלישי במידע שהמשרד אינו רשאי להעמיד לרשות הציבור". לפי הערת ה-dataset, חלק מהפריטים הגיעו מ-USDA וממאגרים של מדינות אחרות. USDA הוא CC0, אז אין בעיה. את קודי `makor` נפענח במשימה 2 ונבדוק אם יש מקור אחר עם תנאים משלו.
- **אחריות:** הנתונים "כמות שהוא" (as is). המדינה רשאית לשנות את הרישיון, ו"השימוש במידע יהיה בכפוף לתנאי הרישיון שהיו בתוקף בתאריך ובשעה בהם נלקח המידע". לכן בהורדה נשמור עותק מתוארך של דף התנאים.
- **איש קשר:** `author_email: sarit.lugasi@moh.gov.il`, ארגון "משרד הבריאות". יש גם טופס משוב: `https://survey.gov.il/he/nationalnutrition`.
- **קבצים:**

| קובץ | resource id | גודל | עודכן |
|---|---|---|---|
| `moh_mitzrachim.csv` (מצרכים ומתכונים, ל-100 ג׳) | `c3cb0630-0650-46c1-a068-82d575c094b2` | 1,878,855 בייט | 26.10.2022 |
| `moh_matkonim_11.7.2022.csv` (רכיבי המתכונים וכמויות) | `5c726506-5c1e-43a7-94f7-24845dbde9c3` | 191,909 | 11.7.2022 |
| `moh_yehidot_mida.csv` (טבלת יחידות מידה) | `98fb46fe-e8de-4067-94d2-b0a8ea4269da` | 2,354 | 3.1.2022 |
| `moh_yehidot_mida_lemitzrachim.csv` (משקל ליחידת מידה למצרך) | `755d28c0-75f7-40e1-9c8c-ecdd106f9b2d` | 261,417 | 4.1.2022 |
| 4 קבצי XLSX של מבנה הקבצים (מצרכים, מתכונים, יחידות מידה, יחידות מידה למצרכים) | `b9125bf7…`, `22612122…`, `2c78a1d6…`, `7b9e9ae3…` | 8–15 KB כל אחד | 2021–2023 |

- **SHA-256:** ראו סעיף 9א. קובצי ה-CSV עצמם לא הורדו (403), ולכן הטביעה היא של ה-JSON שה-API החזיר.
- **תפקיד:** הרשומה הראשית למוצרים ולמנות ישראליים, המתכונים (`derived`), ומידות ביתיות. רשומה שלפי `makor` הועתקה מ-USDA לא תיחשב אימות עצמאי של USDA.

### הגדרות ופענוח (משימה 2, נבדק 29.11.2026; הטוען `server/scripts/food-import/load-moh.js`)

**איך הורד:** דרך ה-API הרשמי (סעיף 9א). בכל משאב, מספר הרשומות שנשמרו שווה ל-`total` שה-API דיווח.

**makor ("מקור הנתונים")** לפי טבלת המבנה: יחידות "מספר", ערכים "1 עד 7":

| makor | ציטוט מטבלת המבנה | רשומות |
|---|---|---|
| 1 | "ארה"ב (NDB,FNDDS)" | 1,130 |
| 2 | "תעשייה, תוית בלבד" | 533 |
| 3 | "תעשייה, תוית עם חישובים" | 1,257 |
| 4 | "מתכון" | 1,401 |
| 5 | "אחר" | 17 |
| 6 | "ארה"ב (NDB,FNDDS) עם חישוב" | 167 |
| 7 | "ערכים משולבים" | 5 |
| ריק | (אין) | 114 |

- 114 הרשומות בלי makor הן כולן פריטי שאלון FFQ (Code 10001 עד 10114, השם מתחיל ב-"FFQ-"), ממוצעים של קבוצות מזון.
- makor 7 הוא חמישה דגי בריכה ישראליים.
- אף קוד makor לא מצביע על מאגר של מדינה אחרת מלבד ארה"ב. לכן החריג של "זכויות צד שלישי" ברישיון (סעיף 1) לא רלוונטי, כי USDA הוא CC0.
- בשורה: `derivedFrom = "makor:<n> (<הציטוט>)"`.

**smlmitzrach ("סמל מצרך"):** קוד בן 8 ספרות, בפורמט של קודי FNDDS. ‏495 מתוך 1,130 רשומות makor 1 נמצאות כ-`foodCode` ב-FNDDS 2024. זו לא קבוצת מזון, ולכן `group: null`. הקוד הזה יאפשר במשימה 4 לזהות רשומה שהועתקה מ-USDA, וכרגע הוא לא נשמר בשורה (ראו "פתוח").

**edible ("אכיל", "החלק היחסי מהשלם שהוא אכיל"):**
- מופיע ב-86 רשומות בלבד (makor 6: 78, makor 1: 8). בדיוק ברשומות האלה הערכים הם ל-100 גרם **כפי שנקנה** (פרי עם קליפה, עוף עם עצמות), ולא לחלק האכיל. למשל בננה עם קליפה (3226): ‏57 קק״ל ≈ 89 (בננה בלי קליפה, 3225) × 0.64.
- הטוען מעתיק את הערכים כפי שפורסמו, ממלא `edible`, וכותב זאת ב-`notes`.
- כלל להמשך: ב-`db: 'moh'`, ‏`edible !== null` פירושו "ל-100 גרם כפי שנקנה".

**psolet ("פסולת", גרם):** גרם פסולת ל-100 גרם כפי שנקנה. בכל 86 הרשומות שיש בהן גם edible מתקיים psolet = 100 × (1 − edible). עוד 54 רשומות (בעיקר מתכונים) מפרסמות psolet בלי edible, והמשמעות שם לא מתועדת. הערך נשמר בהערה.

**פחמימות.** טבלת המבנה: carbohydrates = "פחמימות זמינות", כלומר בלי סיבים. נבדק מול USDA ברשומות שהועתקו משם:
- **SR Legacy** (התאמה לפי שם באנגלית זהה): makor 1, ‏96 רשומות עם סיבים של 1 גרם לפחות. ‏58 שוות ל-1005 − 1079 (זמינות), 30 שוות ל-1005 (כולל סיבים), 8 לאף אחד.
- **FNDDS 2024** (smlmitzrach = foodCode): ‏262 רשומות makor 1 עם סיבים של 1 גרם לפחות. ‏106 "זמינות" ו-6 "כולל".
- **ההחלטה בטוען:** ברירת המחדל היא `'available'`, ואז `carbs` = פחמימות + סיבים. שני חריגים מקבלים `'total'`:
  1. רשומות "כפי שנקנה" (86). שם הפחמימות חלקי edible שוות לפחמימות + סיבים של הרשומה האכילה ב-48 מתוך 50 זוגות.
  2. מאזן מסה, בכל makor חוץ מ-2 ו-3: חלבון + שומן + פחמימות + אלכוהול + לחות ≤ 100.5 גרם, אבל עם הסיבים הסכום עובר את 100.5. במקרה כזה אין מקום לסיבים מחוץ לפחמימות. הכלל זיהה 26 מתוך 30 הרשומות שהוכחו "כולל סיבים" מול SR, ואף אחת מהרשומות ה"זמינות".
  3. מאזן מסה בלי לחות (נוסף ב-2.12.2026, בשלב ג׳, ומוחל גם על תוויות makor 2/3): חלבון + שומן + פחמימות + אלכוהול ≤ 100.5 גרם, אבל עם הסיבים הסכום עובר. הלחות והאפר רק מוסיפים למשקל, ולכן אין צורך בערך לחות. נמצא כשהמיפוי הראה שדוריטוס (עלית) יוצא עם סכום מאקרו של 105 גרם. הכלל הוסיף 33 רשומות.
- **התוצאה:** ‏204 שורות `'total'` (171 לפי הכללים 1–2, ועוד 33 לפי כלל 3), ‏4,420 `'available'`. ב-4 רשומות אין ערך פחמימות. ב-382 רשומות "זמינות" אין ערך סיבים, ושם `carbs` = הזמינות בלבד, עם הערה.

**אנרגיה:** ‏food_energy ("אנרגיה", ק״קל) מועתק כפי שפורסם. בדיקת אטווטר לפי makor, באחוז הרשומות בטווח ±5%. המספרים לפי שלוש נוסחאות: E, ‏E+2·סיבים, ‏E+4·סיבים:
- makor 1: 59 / 67 / 49
- makor 2: 86 / 84 / 78
- makor 3: 85 / 80 / 69
- makor 4: 78 / 91 / 77
- makor 6: 42 / 42 / 36

ב-makor 1 ו-6 האנרגיה חושבה ב-USDA במקדמים ספציפיים למזון. המתכונים מתאימים הכי טוב לנוסחה עם 2 קק״ל לגרם סיבים.

**סיבים:** total_dietary_fiber ("סיבים", גרם). שיטת האנליזה לא מצוינת בשום מקום (`fiberMethod: null`). ריק ב-387 רשומות.

**יחידות:** הכול ל-100 גרם, ונתרן ב-מ״ג. ‏ahuz_ibud_nozlim ("אחוז איבוד נוזלים") מופיע ב-1,315 רשומות, בעיקר מתכונים, ולא נכנס לשורה.

**מידות ביתיות:**
- `moh_yehidot_mida.csv`: ‏108 יחידות (smlmida = קוד, shmmida = שם).
- `moh_yehidot_mida_lemitzrachim.csv`: ‏19,024 שורות (mmitzrach = קוד המצרך, mida = קוד היחידה, "mishkal grams" = משקל בגרמים). ההצלבה בפועל היא mida ↔ smlmida, ולא כמו שכתוב בהערת המבנה.
- היחידות 700 "גרמים" ו-2000 "קילוגרם" רשומות לכמעט כל מצרך. הן לא מידה ביתית, והטוען משמיט אותן.
- התוצאה: ‏4,196 מצרכים עם מידה ביתית אחת לפחות, 9,864 מידות ו-88 שמות יחידה.
- למשל פיתה של אנג'ל/עינת/שמש (1946): "יחידה" = 100 גרם, "יחידה קטנה" = 50 גרם. רלוונטי להכרעה על הפיתה במשימה 7.

**מתכונים** (`moh_matkonim_11.7.2022.csv`, ‏8,324 שורות, 1,413 מתכונים): mmitzrach = קוד המתכון, mitzbsisi = קוד המצרך במתכון, mishkal = משקל המצרך בגרם, ועוד retention, ‏ahuz, ‏mida ו-kamut.
- בפועל kamut הוא **מספר היחידות**, ולא "כמות בגרם" כמו שכתוב במבנה (למשל 3 × "יחידה בינונית" = 480 גרם). הכמות לשימוש היא mishkal.
- ‏1,399 מתוך 1,401 מצרכי makor 4 מופיעים כמתכונים.
- `loadRecipeIngredients()` מחזיר את השורות כפי שפורסמו. ערכי המתכון ל-100 גרם לא מחושבים מחדש.

**תאריכים:** tarich_idkun ("תאריך עדכון") מופיע ב-1,497 רשומות, מ-25.10.2017 עד 11.7.2022.

**שמות:** shmmitzrach נכנס ל-`name` ול-`nameHe`, ו-english_name ל-`nameEn` (ריק ברשומה אחת). רווחים בקצוות הוסרו.

**פתוח (להמשך, לא נדרשת כרגע החלטה של המשתמש):**
1. בסיס הפחמימות של התוויות (makor 2/3, ‏1,790 רשומות) לא הוכרע מהנתונים. כרגע `'available'`, לפי טבלת המבנה. צריך לבדוק את ההגדרה של "פחמימות" בתקנות הסימון התזונתי בישראל.
2. כ-12 רשומות makor 1 כוללות סיבים ולא זוהו בכלל המסה (למשל Codes 2749, 8233, 9478, 9530). אצלן `carbs` גבוה בגובה הסיבים. יתוקן בהצלבה במשימה 4, דרך ההתאמה ל-USDA.
3. 86 הרשומות "כפי שנקנה" נשארות כפי שפורסמו, ולא משמשות כרשומה ראשית כשיש להן מקבילה אכילה.
4. צריך לשמור את smlmitzrach בשורה. לשם כך יתווסף לחוזה ב-`lib/row.js` שדה מזהים נוספים (`altIds`), במשימה 3.

## 2. USDA FoodData Central

- **URL:** `https://fdc.nal.usda.gov/download-datasets/`. הקבצים נמצאים תחת `https://fdc.nal.usda.gov/fdc-datasets/`.
- **רישיון (ציטוט, `https://fdc.nal.usda.gov/api-guide/`, סעיף Licensing):** "USDA FoodData Central data are in the public domain and they are not copyrighted. They are published under CC0 1.0 Universal (CC0 1.0)". ובהמשך: "No permission is needed for their use, but we request that users list FoodData Central as the source of the data, and when possible, notify us of the product that uses the data". הרישיון לא מופיע בדף ההורדה וב-FAQ, רק במדריך ה-API.
- **ציטוט מוצע על ידי USDA:** "U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov."
- **קבצים** (הגדלים לפי הדף: מכווץ / פרוס):

| סוג | גרסה | קובץ שנוריד | גודל |
|---|---|---|---|
| Foundation Foods | 10/2026 | `FoodData_Central_foundation_food_csv_2026-10-29.zip` | 4.1M / 35M |
| SR Legacy | 04/2018 (סופית) | `FoodData_Central_sr_legacy_food_csv_2018-04.zip` | 6.7M / 54M |
| FNDDS 2021–2023 | 10/2024 | `FoodData_Central_survey_food_json_2024-10-31.zip` (JSON, כי ה-CSV שוקל 200M / 1.6G) | 3.7M / 64M |
| Branded | 10/2026 | לא יורד (432M), אלא אם תבחרו בזה בהחלטה ג׳ | — |

- **תיקון ב-19.11.2026:** הפרומפט מזכיר תיקון ל-CSV של Foundation. בדף ההורדה **לא נמצאה הערה כזו**. מה שהורד בפועל לא שלם (סעיף 9א), ולכן Foundation נטען מה-JSON של אותה מהדורה.
- **תפקיד:** רשומה ראשית למזון בסיסי (Foundation, ואם אין אז SR Legacy). FNDDS למנות כפי שהן נאכלות (`derived`). מידות ביתיות מ-`food_portion`.

### הגדרות (מתוך התיעוד; הטוען `server/scripts/food-import/load-usda.js`)

המקורות:
- `Foundation_Foods_Documentation_Apr2024.pdf`: ‏19 עמודים, בלי מספרי עמוד מודפסים. "עמ׳" כאן הוא עמוד ה-PDF.
- `SR-Legacy_Doc.pdf`: ‏24 עמודים. "עמ׳ X (PDF Y)" הוא המספר המודפס ואחריו עמוד ה-PDF.
- גיליון Field Descriptions ב-`Download & API Field Descriptions-2019-10-11-16-22.xlsx` (להלן "תיאור השדות").

תיעוד FNDDS לא הורד.

- **הקבצים שנטענים:**
  - Foundation: מה-JSON, ‏424 מאכלים.
  - SR Legacy: מה-CSV, ‏7,793 מאכלים, כמו בתיעוד: "SR-Legacy contains data on 7,793 food items" (עמ׳ 4 (PDF 5)).
  - FNDDS: מ-`surveyDownload.json`, ‏5,432 מאכלים.
- **יחידות:** ל-100 גרם מהחלק האכיל. ב-SR: "Amount in 100 g, edible portion" (עמ׳ 12 (PDF 13)). ב-Foundation: "All reported values are based on a 100-gram or percent basis of the edible portion" (עמ׳ 17). הערכים כבר מעוגלים במקור ומועתקים בלי עיגול נוסף. הטוען בודק את היחידה של כל רכיב (g, ‏kcal, ונתרן ב-mg).
- **ערך חסר אינו אפס:** "the lack of a value for a particular nutrient in a given food or food product does not indicate that the value is zero" (SR, עמ׳ 4 (PDF 5)). אצלנו ערך כזה הוא `null`. הסתייגות ל-Foundation: "unavailable LOQ values may be reported as zeros" (עמ׳ 18). ב-JSON אין שדה LOQ, ולכן 0 מועתק כמו שהוא.
- **פחמימות (1005):** "Values for carbohydrate by difference include total dietary fiber content." (Foundation, עמ׳ 7). זו המוסכמה שלנו (`carbsBasis: 'total'`).
  - ב-10 מאכלי Foundation (עוף, חזיר, כבש, ביזון, הליבוט וטונה נאים), ‏1005 שלילי, מ-0.06- עד 0.705-. התיעוד מסביר שהשברים "may not equal the carbohydrate-by-difference value or may even exceed it" (עמ׳ 7–8). אצלנו `carbs = null`, ו-`carbsPublished` שומר את הערך השלילי.
  - ‏1050 (by summation) לא מוגדר באף אחד מה-PDF ולא בשימוש. אין אף מאכל שיש לו 1050 בלי 1005.
- **סוכרים:** 2000, ואם אין אז 1063 (עם הערה). השמות מתחלפים בין הקבצים: ב-SR ‏2000 הוא "Sugars, Total" ו-1063 הוא "Sugars, Total NLEA", וב-JSON זה הפוך. ב-Foundation, ‏1063 מופיע ב-161 מאכלים ו-2000 רק ב-5.
- **אנרגיה:**
  - Foundation (עמ׳ 8): המקדמים הכלליים 4/9/4 הם "Metabolizable Energy (Atwater General Factor)", ‏ID 2047. המקדמים הספציפיים "as outlined in the USDA Handbook 74" הם ID 2048.
  - לפי עמ׳ 8, ‏1008 הפסיק להופיע ב-Foundation באוקטובר 2020. בפועל הוא מופיע ב-JSON של 2026 ב-95 מאכלים.
  - הספירה ב-Foundation: ‏1008 ב-95; ‏2048 ב-200 (לכולם יש גם 2047); רק 2047 ב-79; בלי אנרגיה ב-50. ה-50 הם 17 שעועיות "(0% moisture)", מלח, 8 שמנים, 2 חמאות ו-22 מאכלים חדשים.
  - הטוען: 1008, אחרת 2048, אחרת 2047 (`kcalBasis: 'fdc:<id>'`, או `'not published'`). לעולם לא מחשב אנרגיה.
  - SR Legacy: רק 1008, בכל 7,793 המאכלים. התיעוד לא אומר במילים איך חושב. ב-`food_calorie_conversion_factor` יש מקדמים ספציפיים ל-4,693 מאכלים (276 מהם 4/9/4). בדיקה שלנו: לבננה (173944) המקדמים 3.36/8.37/3.6 נותנים 88.6, והערך המפורסם 89 (עם 4/9/4 היה יוצא 98.7). כלומר 1008 חושב במקדמים ספציפיים כשהם קיימים.
  - FNDDS: רק 1008, ב-5,431 מאכלים.
- **סיבים:** אף PDF לא מציין שיטה ל-1079 ("Fiber, total dietary"), ולכן `fiberMethod: null`. השיטה היחידה שכתובה היא בשם הרכיב 2033, "Total dietary fiber (AOAC 2011.25)", שמופיע רק ב-34 מאכלי Foundation. הטוען משתמש בו כשאין 1079.
- **שומן:** 1004. ‏1085 ("Total fat (NLEA)", חומצות שומן מבוטאות כטריגליצרידים, עמ׳ 7) הוא הגדרה אחרת ולא מחליף את 1004. ב-8 מאכלי Foundation, למשל שמן זית, יש רק 1085, ולכן אצלם `fat: null`, עם הערה. לכולם גם אין אנרגיה, ולכן לשמנים תשמש רשומת SR Legacy.
- **פסולת והחלק האכיל:** SR מתעד את Refuse ("Percentage of refuse by weight", עמ׳ 9 (PDF 10)), אבל השדה לא נמצא באף אחד מהקבצים שהורדו. לכן `edible: null` בכל שורות USDA. גם משקלי המנות הם לחלק האכיל: "Portions are provided in grams for edible material without refuse" (Foundation, עמ׳ 17).
- **מידות ביתיות:**
  - טקסט המידה נבנה כך: ב-SR מ-`amount` ו-`modifier` ("1 cup, mashed"); ב-Foundation מ-`amount`, שם היחידה ו-`modifier`; ב-FNDDS מ-`portionDescription` ("1 cup").
  - הושמטו 18 מידות ב-SR שפורסמו עם amount 0 (למשל "0 cup" = 142 ג׳), ומידה אחת ב-FNDDS עם 0 גרם. ההשמטה רשומה בהערות.
  - כיסוי: SR ‏7,526 מאכלים (14,431 מידות), Foundation ‏291 (394), FNDDS ‏5,432 (22,193).
- **נא או מבושל:** כתוב בשם המאכל ("the food's characteristics (e.g., raw or cooked…)", Foundation עמ׳ 5). חריג: שעועיות Foundation מוצגות "on a 0% moisture basis rather than as sold" (עמ׳ 5), ולכן 17 השעועיות האלה מקבלות הערה.
- **FNDDS אינו מקור עצמאי:** לפי Foundation, עמ׳ 2, ‏FNDDS "derived from the Foundation Food and SR Legacy databases". לדוגמה, "Hummus, plain" ב-FNDDS ‏(2707402) זהה במאקרו ל-"Hummus, commercial" של Foundation ‏(321358). `derivedFrom` שומר את `foodCode:<n>`.
- **`derivedFrom` ב-USDA:** ב-SR וב-Foundation השדה מחזיק את מספר ה-NDB (`ndb:<n>`), וב-FNDDS את `foodCode:<n>`. אלה מזהים לצורך התאמה מול משרד הבריאות, ולא סימן ל"הועתק מ".
- **מה חסר בתיעוד SR Legacy:** המסמך מפנה ל-SR28 ("Detailed information… has been removed, but is available in the Documentation and Users Guide accompanying SR28", עמ׳ 5 (PDF 6)). לכן הגדרות הפחמימות, האנרגיה והסיבים של SR עצמו לא צוטטו ממקור ראשון.
- **החלטות (שלי, טכניות, 29.11.2026):** (1) מאכל שיש לו רק 1085 נשאר עם `fat: null`, כי זו הגדרה אחרת. (2) ‏1005 שלילי נשמר ב-`carbsPublished` כפי שפורסם, ו-`carbs` הוא `null`.

## 3. BLS 4.0 (Bundeslebensmittelschlüssel), Max Rubner-Institut

- **URL:** `https://blsdb.de/download`. הקובץ: `BLS_4_0_2025_DE.zip`, ‏14,263,306 בייט (לפי `Content-Length`). התיעוד: `https://blsdb.de/assets/uploads/BLS_4_0_Dokumentation_DE.pdf`.
- **רישיון (ציטוט, `https://blsdb.de/download`):** "Die Daten des Bundeslebensmittelschlüssels (BLS) stehen als Open Data zur freien Verfügung. Die Nutzung ist unter der Lizenz CC BY 4.0 (Creative Commons Namensnennung 4.0 International) gestattet. Bei Verwendung ist das Max Rubner-Institut als Herausgeber zu nennen." בעברית: הנתונים פתוחים, השימוש מותר לפי CC BY 4.0, וחובה לציין את מכון Max Rubner כמו"ל.
- **שימוש באפליקציה (ציטוט, `https://www.blsdb.de/faq`):** "Der BLS 4.0 wird kostenfrei und ohne Lizenzbarrieren bereitgestellt. Die Daten können frei genutzt werden - für wissenschaftliche Forschung und Lehre, Ernährungsberatung und -planung, App- und Softwareentwicklung…"
- **ייחוס (נוסח הדף):** "Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0". CC BY 4.0 מחייב גם קישור לרישיון וציון שבוצעו שינויים.
- **הערה:** דף ה-Impressum (מ-2009) אוסר שכפול של "המסמכים ודפי האתר" בלי אישור בכתב. זה נוגע לתוכן האתר ולא לנתונים, ודף ההורדה המאוחר יותר קובע במפורש CC BY 4.0 לנתונים.
- **הגדרות (מה-FAQ, לאמת מול התיעוד במשימה 2):** האנרגיה מחושבת "anhand der sog. Atwater-Faktoren gemäß EU-Lebensmittelinformationsverordnung" (FAQ 14). הנתונים כוללים "verfügbare Kohlenhydrate", כלומר פחמימות זמינות (FAQ 12), ולכן תידרש המרה למוסכמה שלנו. סיבים לפי הגדרת Codex 2009, בשיטות AOAC 991.43 ו-2011.25 (FAQ 18). "alle Nährstoffangaben auf 100 g essbaren Anteil": כל הערכים ל-100 גרם מהחלק האכיל (FAQ 15). 7,140 מאכלים, 138 רכיבים.
- **תפקיד:** הצלבה, ומאכלים שחסרים במאגר הישראלי וב-USDA. השמות בגרמנית, ו-BLS מפרסם גם שם באנגלית לכל מאכל (עמודה C, `Food name`, ראו "הגדרות" למטה). שם בעברית עדיין דורש תרגום (`nameSource: 'translated'`).

### הגדרות (מתוך התיעוד; הטוען `server/scripts/food-import/load-bls.js`)

המקור הוא `BLS_4_0_Dokumentation_DE.pdf` בגרסת "Stand: Januar 2026" (24 עמ׳). בגרסת דצמבר 2025 שבתוך ה-zip אותם קטעים מופיעים באותם עמודים. מספר העמוד הוא המספר המודפס. ה-Erratum הוא `Erratum_BLS_4_0_DE.pdf` בגרסת "Stand: August 2026". הכול נבדק מול שורת הכותרות של `BLS_4_0_Daten_2025_DE.xlsx` ומול `BLS_4_0_Components_DE_EN.xlsx`.

- **מבנה (עמ׳ 5, סעיפים 2.1–2.2):** ‏7,140 מאכלים, 138 רכיבים, 418 עמודות. עמודה A היא `BLS Code`, עמודה B היא `Lebensmittelbezeichnung` (השם בגרמנית) ועמודה C היא `Food name` (השם באנגלית). לכל רכיב יש שלוש עמודות: הערך (למשל `ENERCC Energie (Kilokalorien) [kcal/100g]`), `<CODE> Datenherkunft` (קטגוריית המקור) ו-`<CODE> Referenz` (ההפניה). העמודה ה-418 היא `Hinweis`, הערה חופשית שהתיעוד לא מתאר. יש בה טקסט ב-4 מאכלים בלבד, והוא מועתק ל-`notes`.
- **קוד וקבוצה (עמ׳ 6, סעיף 2.4):** אות ואחריה 6 ספרות. האות הראשונה היא קבוצת המזון הראשית, ויש 20 אותיות כאלה. התיעוד לא מפרסם טבלת שמות לקבוצות, ולכן `group` הוא האות בלבד.
- **פחמימות (עמ׳ 7, סעיף 3.3; עמ׳ 18, סעיף 5.3):** `CHO` מוגדר "Kohlenhydrate, verfügbar (immer berechnet)", כלומר פחמימות זמינות שתמיד מחושבות. הנוסחה: `CHO = SUGAR + STARCH + OLSAC + POLYL`: סוכרים, עמילן, אוליגוסכרידים זמינים וכוהלי סוכר, בלי סיבים. לכן `carbsBasis: 'available'` ו-`carbs = CHO + FIBT`.
- **אנרגיה (עמ׳ 7, סעיף 3.2; עמ׳ 18, סעיף 5.2):** תמיד מחושבת. `ENERCC = PROT625×4 + FAT×9 + (CHO−POLYL)×4 + FIBT×2 + ALC×7 + OA×3 + POLYL×2.4`, לפי מקדמי תקנה EU 1169/2011 (Erratum עמ׳ 7). הערכים בקובץ הם מספרים שלמים, וקיימים בכל הרשומות.
- **חלבון (עמ׳ 7; עמ׳ 20, סעיף 5.8):** `PROT625` = חנקן × 6.25. בהרבה רשומות ההפניה מתחילה ב-"Converted value from:", והתיעוד לא מסביר את ההמרה.
- **סיבים (עמ׳ 7–8, 18–19):** `FIBT = FIBHMW + FIBLMW`, כלומר כולל גם סיבים בעלי משקל מולקולרי נמוך. **שיטת המדידה לא כתובה ב-PDF**, רק ב-FAQ 18 (Codex 2009, AOAC 991.43 / 2011.25). ערך שהועתק ממאגר אחר נמדד בשיטה של אותו מאגר.
- **יחידות (עמ׳ 5–6, סעיף 2.3):** היחידה כתובה בכל כותרת (`[Einheit/100g]`). ‏`NA Natrium [mg/100g]` כבר במיליגרם. הטוען בודק את היחידות בכל ריצה ונכשל אם הן משתנות.
- **החלק האכיל (עמ׳ 22, סעיף 7.2):** "Alle Nährstoffangaben beziehen sich auf 100 g essbaren Anteil des Lebensmittels." כלומר כל הערכים ל-100 גרם מהחלק האכיל. אין בקובץ עמודת פסולת, ולכן `edible: null`.
- **מצב המזון:** כתוב בשם (`roh`, `gekocht`, `gebraten`…, ובאנגלית `raw`, `boiled`…). אין לכך עמודה נפרדת.
- **סימנים בתאים (עמ׳ 17, סעיפים 4.3–4.4):** `-` הוא ערך חסר, `TR` עקבות, ו-`<LOQ` / `<LOD` מתחת לסף הכימות או הגילוי. בקובץ מופיע גם `<LOD or <LOQ`, שלא מתואר בתיעוד. כל אלה הופכים ל-`null`, עם הערה על TR ועל LOQ/LOD. "Logische Null", אפס לוגי שפורסם, נשאר 0.
- **קטגוריות המקור (`Datenherkunft`, עמ׳ 15–17, סעיף 4.2), מספר רשומות מתוך 7,140:**

| קטגוריה | משמעות | ENERCC | PROT625 | FAT | CHO | FIBT |
|---|---|---|---|---|---|---|
| Analyse | אנליזה במעבדה (4.2.1) | 0 | 316 | 302 | 0 | 307 |
| Rezeptberechnung | חישוב מתכון (4.2.2) | 0 | 5,509 | 5,513 | 0 | 5,386 |
| Literatur | ספרות (4.2.4) | 0 | 83 | 94 | 0 | 60 |
| Aggregation | צירוף של כמה מקורות (4.2.5) | 0 | 123 | 21 | 0 | 25 |
| Labelangabe | תווית (4.2.6) | 0 | 6 | 5 | 0 | 5 |
| Nährstoffdatenbank | הועתק ממאגר אחר, EuroFIR או USDA (4.2.7) | 0 | 544 | 645 | 0 | 138 |
| Übernommener Wert | הועתק ממאכל דומה ב-BLS (4.2.8) | 0 | 228 | 237 | 0 | 164 |
| Reskalierung | הותאם לפי ערך קבוע, למשל מים (4.2.9) | 0 | 242 | 242 | 0 | 242 |
| Logische Null | אפס לוגי (4.2.10) | 0 | 66 | 66 | 0 | 786 |
| Logische Annahme | הנחה לוגית (4.2.11) | 0 | 0 | 5 | 0 | 0 |
| Spuren | עקבות (4.2.12) | 0 | 23 | 7 | 0 | 13 |
| Formelberechnung | חישוב לפי נוסחה (4.2.13) | 7,140 | 0 | 0 | 7,140 | 0 |
| `-` | אין ערך (4.3) | 0 | 0 | 3 | 0 | 14 |

- **האם BLS בודק את USDA באופן עצמאי:** בהפניות של החלבון, השומן או הסיבים, USDA מופיע ב-157 רשומות. בנוסף: Souci-Fachmann-Kraut ב-477, מקורות בריטיים ב-126, Frida ב-67, Ciqual ב-19 ו-Fineli ב-10. כ-77% מהרשומות הן חישוב מתכון או ערך שהועתק ממאכל דומה, ואי אפשר לדעת מאיפה הגיעו ערכי המרכיבים שלהן. השדה `derivedFrom` שומר בכל שורה את המקור ואת ההפניה של ENERCC, PROT625, FAT, CHO ו-FIBT.
- **Erratum (August 2026):** התיקונים ייכנסו ל-BLS 4.1. הרלוונטיים לנו:
  - **אנרגיה (עמ׳ 5–7):** האוליגוסכרידים הזמינים (OLSAC) נספרו פעמיים, ולכן האנרגיה מנופחת ב-411 מאכלים: בממוצע ב-1.2%, ועד 23.1% (`S151000`). התיקון ניתן כנוסחה בלבד, בלי ערכים מתוקנים. 411 הקודים בנספח 7.4 הם בדיוק הרשומות שבהן `OLSAC > 0`.
  - **אנשובי נא `T104100` (עמ׳ 10–11):** השומן (13.7 גרם) גבוה מדי, ולכן גם האנרגיה. ערך מתוקן לא פורסם, ו-16 רשומות נגזרות ממנו.
  - שאר התיקונים (רטינול, יוד, סידן, אבץ, פנילאלנין) נוגעים לרכיבים שאינם ב-`per100g`.
  - **הטוען לא מחיל אף תיקון.** ב-411 רשומות ה-OLSAC וב-17 רשומות האנשובי נוספה הערה.
- **החלטות (שלי, טכניות, 29.11.2026):** (1) ‏`ENERCC` נשאר כפי שפורסם. 411 רשומות ה-OLSAC לא משמשות להצלבת קלוריות במשימה 4, אבל כן להצלבת מאקרו. (2) ‏`T104100` ו-16 הנגזרות לא משמשות להצלבה ולא כרשומה ראשית עד BLS 4.1. (3) הבדיקה של אטווטר מול ערכי BLS צריכה סף רחב, כי `ENERCC` מעוגל לשלם, ו-246 רשומות סוטות מהחישוב בעד 11.8 קק״ל.

## 4. UK CoFID 2021

- **URL:** `https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid`. פורסם 25.3.2015, ועודכן ב-19.3.2021 ("Updated dataset and user guide").
- **קבצים:** `McCance_Widdowsons_Composition_of_Foods_Integrated_Dataset_2021..xlsx` ‏(4.42 MB), מדריך משתמש `McCance_and_Widdowsons_Composition_of_Foods_integrated_dataset_2021.pdf` ‏(759 KB, 37 עמודים), ו-`CoFID_oldFoods.xlsx` ‏(634 KB, מאכלים שלא נבדקו מחדש ב-2015, 2019 או 2021, ולכן לא נשתמש בהם).
- **רישיון:** הדף מציין רק את הנוסח הכללי של gov.uk: "All content is available under the Open Government Licence v3.0, except where otherwise stated". המדריך כותב רק "© Crown copyright 2021" (עמ׳ 37). אין רישיון ייעודי ל-CoFID, ולא נמצא חריג.
- **OGL v3 (ציטוט, `https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/`):** "exploit the Information commercially and non-commercially for example, by combining it with other Information, or by including it in your own product or application." בתנאי: "acknowledge the source of the Information in your product or application by including or linking to any attribution statement specified by the Information Provider(s) and, where possible, provide a link to this licence". נוסח ברירת המחדל: "Contains public sector information licensed under the Open Government Licence v3.0."
- **הגדרות (מדריך המשתמש):**
  - פחמימות (עמ׳ 10): "Total carbohydrate and its components… but not fibre, are wherever possible expressed as their monosaccharide equivalent… obtained from the sum of analysed values for these components of `available carbohydrate'". כלומר פחמימות זמינות, כשווי ערך חד-סוכרים, בלי סיבים.
  - אנרגיה (עמ׳ 10): "protein 4 kcal/g, fat 9 kcal/g, carbohydrate (available, expressed as monosaccharides) 3.75 kcal/g and alcohol 7 kcal/g".
  - סיבים (עמ׳ 11): שתי עמודות, NSP (Englyst) ו-AOAC (`AOACFIB`).
  - החלק האכיל: מקדם `EDPOR` (עמ׳ 9).
  - המרה (עמ׳ 16): להמרת שווי ערך חד-סוכרים למשקל הפחמימות עצמן, "Total carbohydrate: Divide by 1.05" (עם חריגים). פרטי ההמרה למוסכמה שלנו ייקבעו במשימה 3.
- **תפקיד:** הצלבה.

### פענוח הקובץ (משימה 2, `server/scripts/food-import/load-cofid.js`)

- **גיליונות ועמודות:** ‏2,887 מאכלים. בכל גיליון שלוש שורות כותרת, ו-"data values for a specific food code will occur in the same row in each of the worksheets" (עמ׳ 7). הטוען משתמש בשלושה גיליונות, ובודק בכל שורה שהקוד והשם זהים בשלושתם:
  - `1.2 Factors`: ‏Food Code, ‏Food Name, ‏Group, ‏Main data references, ‏Edible proportion (`EDPOR`, עמ׳ 9).
  - `1.3 Proximates`: ‏`KCALS`, ‏`PROT`, ‏`FAT`, ‏`CHO`, ‏`TOTSUG`, ‏`ENGFIB`, ‏`AOACFIB`, ‏`SATFOD`, ‏`ALCO`, ‏`WATER` (הקודים בשורה 2 של הגיליון).
  - `1.4 Inorganics`: ‏`NA`, נתרן במ״ג (נספח C, עמ׳ 34).
  - שומן רווי הוא `SATFOD` ("Satd FA /100g fd") שבגיליון Proximates: "Values for total saturated (SATFOD), monounsaturated (MONOFOD), polyunsaturated (POLYFOD) and trans fatty acids (FODTRANS) are given" (עמ׳ 11). בגיליונות 1.7–1.12 יש רק חומצות שומן בודדות, בלי סכום.
- **מיפוי:** ‏`recordId` = Food Code כפי שפורסם. ‏`name` = `nameEn` = Food Name. ‏`group` = קוד הקבוצה (נספח B, עמ׳ 23–26). ‏`derivedFrom` = Main data references כלשונו. ‏`kcal` = `KCALS` (`kcalBasis: 'cofid:KCALS'`). ‏`edible` = `EDPOR`. אין בקובץ מידות ביתיות (`portions: []`).
- **סימנים (עמ׳ 7):**
  - "A trace value for a nutrient is represented by Tr." הופך ל-0, עם הערה "trace (Tr) treated as 0" שמציינת את הרכיב. ‏858 תאים ב-552 מאכלים.
  - "Where a nutrient is present in significant quantities, but there is no reliable information on the amount, the value is represented by N." הופך ל-`null`, עם הערה. הרכיב **קיים**, רק שהכמות לא ידועה, ולכן זה לא אפס. ב-491 מאכלים יש לפחות N אחד בשדות שלנו.
  - תא ריק הופך ל-`null`. המדריך לא מגדיר מה פירוש תא ריק.
  - בעמודות שלנו אין סימנים אחרים. כל טקסט אחר עוצר את הטעינה בשגיאה.
- **פחמימות:** "Total carbohydrate and its components… but not fibre, are wherever possible expressed as their monosaccharide equivalent" (עמ׳ 10). גם הסוכרים: "Sugars are expressed as monosaccharide equivalents" (עמ׳ 11). לכן `carbsBasis: 'available'`, ו-`carbsPublished` = `CHO` בדיוק כפי שפורסם. **לא חילקנו ב-1.05.** החלוקה בעמ׳ 16 ("Total carbohydrate: Divide by 1.05 (unless it is known to be mainly starch or mainly oligosaccharide)") שייכת לפרק תוויות המזון, ויש בה חריגים שאי אפשר להחיל אוטומטית. כל שורה עם `CHO` כותבת זאת בהערה. ‏`carbs` = `CHO` + סיבים, לפי `totalCarbs()`.
- **סיבים:** כש-`AOACFIB` פורסם (מספר או Tr), `fiberMethod: 'AOAC'`: ‏1,548 מאכלים. אחרת `ENGFIB`, ‏`'NSP (Englyst)'`: ‏1,092 מאכלים. אחרת `null`: ‏247 מאכלים, 242 מהם בגלל N. לפי עמ׳ 11, ‏NSP "includes insoluble fibre… and soluble fibre", ו-AOAC "include resistant starch and lignin in the estimation of total fibre, rather than only the non-starch polysaccharides". לכן NSP נמוך מ-AOAC לאותו מזון, וגם `carbs` של 1,092 המאכלים עם NSP נמוך בהתאם.
- **אנרגיה:** ‏`KCALS` כפי שפורסם, מחושב "using the conversion factors: protein 4 kcal/g, fat 9 kcal/g, carbohydrate (available, expressed as monosaccharides) 3.75 kcal/g and alcohol 7 kcal/g" (עמ׳ 10). ל-33 מאכלים אין ערך (32 עם N ואחד ריק). ב-5 מאכלים `KCALS` הוא Tr (למשל 17-159, קפה נמס מוכן), ולכן 0.
- **החלק האכיל:** "The edible conversion factor allows calculation of the nutrient content of foods when the inedible material is included in the weight and refers to the proportion of edible material remaining after the waste has been removed" (עמ׳ 9). ‏`edible` = `EDPOR`, ובמאכלים עם N (34) הוא `null`. חשוב: "In the dataset foods containing inedible portions always have `weighed with' in their name" (עמ׳ 9). ב-198 המאכלים האלה הערכים הם ל-100 גרם **כולל** הפסולת, ולא ל-100 גרם אכיל. למשל 14-347, בננה "weighed with skin": ‏51 קק״ל ו-EDPOR = 0.63, לעומת 81 קק״ל ב-14-318 "flesh only". הטוען לא ממיר אותם, ומוסיף הערה. מאכל עם EDPOR קטן מ-1 שאין בשמו "weighed with" (266 מאכלים, למשל אספרגוס נא, 0.75) מפורסם ל-100 גרם אכיל. אצלו EDPOR רק אומר איזה חלק מהמשקל הנקנה אכיל.
- **משקאות אלכוהוליים:** "Nutrient values are expressed per 100g of the food except in the case of alcoholic beverages which are presented per 100ml" (עמ׳ 7). אלה קבוצה `Q` ותתי-הקבוצות שלה (נספח B, עמ׳ 26): ‏31 מאכלים. הערכים נשארו ל-100 מ״ל, עם הערה שמציינת גם את המשקל הסגולי מגיליון Factors כשהוא מפורסם (ב-15 מתוך 31).
- **נא או מבושל:** אין לזה שדה נפרד. מצב ההכנה הוא חלק מהשם: "NAME Full food name (including any preparation details)" (נספח C, עמ׳ 34), למשל "Rice, white, long grain, boiled in unsalted water". שם בלי מילת מצב (למשל "Bananas, flesh only") לא אומר במפורש שהמזון נא.
- **עצמאות, כלומר מאיפה הערכים:**
  - "Values for individual nutrients within each code may be taken from different sources, calculated or estimated from other codes" (עמ׳ 8). גם בעמודת Description מופיעים מקורות ("Sources of values derived, either from the literature or by calculation", עמ׳ 8).
  - בין מקורות הספרות (נספח A, עמ׳ 21–22) יש USDA Agriculture Handbooks ו-"USDA National Nutrient Database for Standard Reference, Release 26", וגם טבלאות מאוסטרליה, ניו זילנד, הודו, פקיסטן, האיים הקריביים ו-FAO.
  - חיפוש טקסט ב-Description וב-Main data references: ‏56 מאכלים מזכירים USDA או Agriculture Handbook (למשל שקדים 14-896 ו-14-897: "USDA SR28, 2015"). מאכל כזה **לא** ייחשב הצלבה עצמאית של USDA. "Recipe" מופיע ב-680 מאכלים, "Calculated" ב-592 ו-"Literature" ב-294.
- **חריגות בקובץ:**
  - **קוד כפול.** המדריך כותב "each food has a unique food code" (עמ׳ 8), אבל `13-669` מופיע פעמיים: חציל צלוי בשמן קנולה (שורה 55) ו-"Watercress, raw" (שורה 2827, עם Previous ‏13-653). הראשון שומר את הקוד, והשני מקבל `13-669#2`, עם הערה בשתי השורות. הגיליונות מחוברים לפי שורה, לא לפי קוד.
  - **דיוק של מספרי Excel.** ב-211 מאכלים יש תאים ששמורים כמספר, ולא כטקסט. הם נקראים ב-15 ספרות משמעותיות, הדיוק של Excel עצמו. זה רק מסיר שאריות בינאריות (1.7999999999999998 ← 1.8). ב-7 מאכלים (13 תאים) הערך השמור מדויק יותר ממה ש-Excel מציג, למשל 14-384 אשכולית: `KCALS` ‏34.077 (מוצג 34). נשמר הערך השמור.
  - 6 מאכלים "weighed with" שה-EDPOR שלהם 1.00, ובשנדי 17-760 המשקל הסגולי 0.50. אלה טעויות אפשריות במקור.
- **מאכלים ישנים:** `CoFID_oldFoods.xlsx` לא בשימוש: "Some foods that were included in the 2008 CoFID have not been reviewed or validated in the 2015, 2019 or 2021 update" (עמ׳ 5).
- **החלטות (שלי, טכניות, 29.11.2026):** (1) משקאות אלכוהוליים נשארים ל-100 מ״ל, עם הערה. בהצלבה (משימה 4) הם לא משמשים, אלא אם יש להם משקל סגולי מפורסם להמרה. (2) מאכלי "weighed with" נשארים כפי שפורסמו, אבל לא משמשים להצלבה. במקומם משמשת רשומת ה-"flesh only" המקבילה. (3) נשמר הערך השמור בתא, ולא הערך המוצג. (4) הקוד הכפול נשאר `13-669#2`.

## 5. מקורות הצלבה נוספים

- **Canadian Nutrient File 2026:** ‏`https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109`. לפי מטא-דאטה CKAN: `license_id: ca-ogl-lgo`, "Open Government Licence - Canada", ‏`https://open.canada.ca/en/open-government-licence-canada`. ‏5,993 מאכלים. קובץ: `cnf_fcen_all-files-data_2026.zip`, ‏26,656,195 בייט, ובנוסף מדריך משתמש 2026 (PDF). **עצמאות:** חלק גדול מהרשומות ב-CNF נלקחו מ-USDA. זה אומת במשימה 2 מתוך `Food_Source_Code` ו-`Nutrient_Source_Code` (ראו "CNF: פענוח והגדרות" למטה): 4,325 רשומות, ורשומה כזו לא תיחשב הצלבה עצמאית.
- **AFCD Release 3:** ‏`https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd`. ‏1,588 מאכלים. קבצי XLSX: Food Details, Nutrient profiles, Recipes, ועוד. הרישיון לפי דף זכויות היוצרים של FSANZ (`https://www.foodstandards.gov.au/legal-policies/copyright`): "Creative Commons Attribution 4.0 Australia (CC BY 4.0) licence, except for: the Food Standards Australia New Zealand logo; and third party material", מותר "for commercial and non-commercial purposes", וייחוס "© Food Standards Australia New Zealand". הסתייגות: הדף הזה מכסה את חומרי האתר באופן כללי, ודף הקבצים עצמו לא מציין רישיון.
- **CIQUAL 2025:** האתר `ciqual.anses.fr` החזיר 503 פעמיים. ב-data.gouv.fr נמצאה רק גרסת 2020 (Licence Ouverte), עם הפניה לגרסה חדשה ב-recherche.data.gouv (DOI 10.57745/RDMHWY) שלא נבדקה. **לא בשימוש עד שיאומת.**
- **Fineli:** האתר החזיר 403. **לא בשימוש עד שיאומת.**

### CNF: פענוח והגדרות (משימה 2, `server/scripts/food-import/load-cnf.js`)

התיעוד: `Canadian nutrient file_users guide 2026.pdf` (להלן "המדריך") ו-`…database structure and file content description 2026.pdf` (להלן "מבנה"). מספר העמוד המודפס זהה למספר העמוד ב-PDF. כל קובצי ה-CSV הם UTF-8 תקין עם BOM.

- **קבצים:** ‏`Food_Name.csv` (‏5,993 מאכלים, `Food_Code` ייחודי) ו-`Nutrient_Amount.csv` (‏565,409 ערכים, ולכל ערך `Nutrient_Source_Code`). שמות השדות ב-2026 שונים מ-2015 (למשל `Food_Source_Code`; מבנה, נספח A עמ׳ 20).
- **קודי רכיבים** (נבדקו מול `Nutrient_Name.csv`): ‏208 kcal, ‏203 חלבון, ‏204 שומן, ‏205 פחמימות, ‏291 סיבים, ‏269 סוכרים, ‏606 שומן רווי, ‏307 נתרן (מ״ג), ‏221 אלכוהול, ‏255 מים.
- **מיפוי:** ‏`recordId` = `Food_Code`. ‏`name` = `nameEn` = `Food_Description_EN`. ‏`group` = שם הקבוצה (23 קבוצות). ‏`kcal` = 208 (`kcalBasis: 'cnf:208'`).
- **פחמימות (המדריך עמ׳ 18):** "Carbohydrate = 100 - (Moisture + Protein + Total Lipid + Ash + Alcohol [if present])", ובשיטה הזו הערך "includes total dietary fibre". לכן `carbsBasis: 'total'`, בלי המרה.
- **אנרגיה (המדריך עמ׳ 18):** "Most foods in the CNF use the Atwater general factors", אבל "some caloric values are based on the specific Atwater factors". אין שדה שאומר איזה מקדם שימש בכל מאכל.
- **סיבים (המדריך עמ׳ 19, עמ׳ 10):** "Several approved methods are available to measure TDF content", ושיטת כל ערך לא מפורסמת. ‏1,453 מתוך 5,774 ערכי הסיבים הם "assumed zero" (קוד מקור 12).
- **ערך חסר (המדריך עמ׳ 10):** "Missing values mean data is unavailable, not that the nutrient content is zero." אצלנו `null`. אנרגיה, חלבון, שומן, פחמימות ומים קיימים בכל המאכלים.
- **החלק האכיל (המדריך עמ׳ 10; מבנה עמ׳ 17–18):** הערכים ל-100 גרם מהחלק האכיל. ‏`edible` = 1 − ("total refuse", מידה 750) ÷ 100. ידוע ב-5,940 מאכלים. למשל בננה (1704): פסולת 36%, ‏`edible` 0.64.
- **מידות ביתיות (מבנה עמ׳ 5, 18):** ב-2026 "the measure weight conversion already includes the multiplication by 100", כלומר הערך כבר בגרם ולא מכפילים. רק Measure_Type 6 (מידות של המשתמש) נכנס: 21,206 מידות ב-5,890 מאכלים.
- **נא או מבושל:** כתוב בשם (מבנה עמ׳ 9), למשל "Grains, rice, white, long-grain, regular, cooked".
- **עצמאות מ-USDA:** ה-CNF "also adapts data from the … (USDA) National Nutrient Database for Standard Reference" (המדריך עמ׳ 12). המקור מוצהר בשתי רמות:
  - **מאכל:** שמונה קודי `Food_Source_Code` (0, 1, 3, 4, 6, 10, 11, 12) מתחילים ב-"Food based on data from USDA".
  - **ערך:** הקודים 0 ("No change from USDA"), 4 ("calculated from USDA data") ו-5 ("imputed from a similar USDA food") הם USDA. קודים שלא אומרים מאיפה הגיע הערך (1, 12, 14, 16, 51, 81) נחשבים USDA כשהמאכל עצמו מבוסס USDA.
  - **הכלל (`isUsdaDerived`):** רשומה נשענת על USDA כשהאנרגיה, החלבון, השומן או הפחמימות שלה מסומנים USDA. הסימון של כל רכיב נשמר ב-`derivedFrom`, ו-`usdaDerivedNutrients(row)` מחזיר את רשימת הרכיבים.
  - **התוצאה: 4,325 מתוך 5,993 רשומות (72%) נשענות על USDA, ולא ייחשבו הצלבה עצמאית.** נשארות 1,668 רשומות עצמאיות. ‏`USDA_NDB_Code` לבדו (קישור לרשומה ב-USDA) לא הופך רשומה לתלויה.
  - **מגבלה:** במתכוני CNF (134 מאכלים) רשימת הרכיבים לא מפורסמת.
- **החלטות (שלי, טכניות, 29.11.2026):** (1) הסיבים לא נכללים ב-`isUsdaDerived`, כי הם לא חלק מ-205 ומ-208. הם כן מסומנים ב-`derivedFrom`, וכשמצליבים סיבים בודקים את הרכיב עצמו. (2) נשאר הכלל השמרני לקודים שלא אומרים מאיפה הגיע הערך (10 רשומות נוספות).

### AFCD: פענוח והגדרות (משימה 2, `server/scripts/food-import/load-afcd.js`)

התיעוד: `AFCD_Release_3_About.pdf` (להלן "About"). מספר העמוד הוא המספר המודפס, והשער ממוספר 0. ההגדרות המפורטות נמצאות ב-`AFCD_Release_3_-_Nutrient_details.xlsx` ובגיליונות Contents, ושם מצוינים גיליון ושורה.

- **קבצים:** Food details (‏Public Food Key, ‏Classification, ‏Derivation, ‏Food Name, ‏Sampling Details, ‏Analysed Portion); ‏Nutrient profiles, גיליון "All solids & liquids per 100 g"; ‏Recipes (‏818 שורות רכיב ל-417 מתכונים). סך הכול 1,588 מאכלים (About עמ׳ 1).
- **מיפוי:** ‏`recordId` = Public Food Key. ‏`name` = `nameEn` = Food Name. ‏`group` = Classification (קוד AUSNUT 2023).
- **אנרגיה:** AFCD מפרסם kJ בלבד. רכיב הליבה הוא "Energy, with dietary fibre" (`ENERC`; ‏Nutrient details, גיליון Core nutrients שורה 6, וגיליון Proximates שורה 6). הוא כולל סיבים ב-8 kJ לגרם, ו-AFCD מציין שהמקדמים "not consistent with those specified for the calculation of energy in Standard 1.2.8", כלומר זו לא אנרגיית התווית. ‏`kcal` = kJ ÷ 4.184, בלי עיגול, כמו ב-CNF ("1 kcal = 4.184 kJ"). זה החישוב היחיד שהטוען עושה: המרת יחידות. למשל בננה F000262: ‏399 kJ = ‏95.36 kcal.
- **פחמימות (Proximates שורות 38–39):** ‏`carbsPublished` = "Available carbohydrate, with sugar alcohols" (סוכרים + עמילן + שאר הזמינות + סורביטול/מניטול/גליצרול, אותם רכיבים שנוסחת האנרגיה סופרת). ‏`carbsBasis: 'available'`, ו-`carbs` = זמינות + "Total dietary fibre". הסתייגות מאותן שורות: חלק קטן מהערכים "are taken from label information".
- **סיבים (Proximates שורה 11):** ברובם AOAC 985.29, "or equivalent method in older records".
- **יחידות (Nutrient details, גיליון Contents שורה 16):** "The unit is per 100 g of the analysed/edible portion." נתרן במ״ג. שומן רווי מ-"Total saturated fatty acids, equated (g)".
- **מתחת לסף הדיווח (About עמ׳ 3):** תוצאות "<LOR" "are reported as zero". לכן 0 ב-AFCD יכול להיות "מתחת לסף".
- **החלק האכיל:** ‏`edible` = האחוז שב-Analysed Portion חלקי 100. למשל "87% (yolk & white)" בביצה F003729. ידוע לכל המאכלים, ו-396 מהם קטנים מ-1.
- **מידות ביתיות:** לפי About עמ׳ 5, המידות שייכות ל-AUSNUT 2023 ולא נמצאות בקבצים, ולכן `portions: []`.
- **נא או מבושל:** כתוב בשם, למשל "Banana, cavendish, peeled, raw".
- **עצמאות מ-USDA:** המקור של כל רכיב כתוב רק בטקסט החופשי של Sampling Details. הטוען מסווג כל משפט שמזכיר USDA לפי הנושא שלו:
  - `usda:profile`: רוב הנתונים "borrowed (או imputed) from USDA" (57 מאכלים).
  - `usda:macros`: רכיב שנותן אנרגיה נלקח מ-USDA (16).
  - `usda:other`: רק ויטמינים או מינרלים (175, לא מסומנים).
  - `usda:recipe-majority`: מתכון שבו רכיבים מבוססי USDA נותנים יותר ממחצית האנרגיה (7).
  - **התוצאה: 80 מתוך 1,588 רשומות (5%) נשענות על USDA.** ‏19 מתוך 78 הרשומות שנלקחו ממאגר אחר (Borrowed) לא נלקחו מ-USDA, אלא בעיקר מניו זילנד, מ-CoFID, מיפן, מ-ASEAN ומ-NEVO.
  - **מגבלה:** מאגרים ש-AFCD לוקח מהם, כמו המאגר של ניו זילנד (103 מאכלים), עשויים בעצמם להישען על USDA. זה לא נבדק.
- **חריגות:** ב-4 מאכלים Food details ו-Nutrient profiles לא מסכימים ב-Derivation או ב-Classification. נלקח Food details, וההבדל נכתב בהערה.
- **החלטה (שלי, טכנית):** כלל הרוב (מעל 50% מהאנרגיה) למתכונים נשאר.

## 6. Open Food Facts (מוצרים ממותגים)

- **רישיונות (ציטוט, `https://world.openfoodfacts.org/terms-of-use`):** "The Open Food Facts database is available under the Open Database License"; "Individual contents of the database are available under the Database Contents License"; תמונות: CC BY-SA.
- **Share-alike (ציטוט, תקציר ODbL):** "If you publicly use any adapted version of this database, or works produced from an adapted database, you must also offer that adapted database under the ODbL."
- **הגבלות API (ציטוט, `https://openfoodfacts.github.io/openfoodfacts-server/api/`):** "15 req/min/IP address for all read product queries"; "If your requests come from your users directly (ex: mobile app), the rate limits apply per user"; חובה ב-User-Agent מזהה. בדף `/data`: "1 API call = 1 real scan by a user".
- **דיוק:** "there are no assurances that the data is accurate, complete, or reliable". המשתמשים מזינים את הנתונים בעצמם, ולכן הם לא עומדים בכלל "אין ערך בלי מקור רשמי".
- **מצב בקוד:** הפונקציה `lookupBarcode` ב-`client/src/lib/barcode.js` קיימת, ואף קובץ לא מייבא אותה.

## 7. סדר העדיפות בבחירת רשומה ראשית (טיוטה, יאושר במשימה 4)

1. מוצר או מנה ישראליים: משרד הבריאות.
2. מזון בסיסי, נא או מבושל: USDA Foundation, ואם אין אז SR Legacy.
3. מנות מורכבות: מתכוני משרד הבריאות או FNDDS (`derived`, בערכים כפי שפורסמו).
4. BLS, ואחריו CoFID: למאכלים שחסרים בשלושת הקודמים.
5. הצלבה: מול המקור העצמאי הראשון שיש בו רשומה מקבילה, לפי מיפוי ידני. מקור שהעתיק מהמקור הראשי (`makor` במאגר הישראלי, `food_source` ב-CNF) לא נחשב עצמאי.

## 8. ייחוס (בוצע 3.12.2026: בלוק "מקורות נתוני התזונה" בהגדרות → "פרטיות ונתונים", `client/src/lib/foodAttribution.mjs`; נוספו CNF ו-AFCD, כי רשומות שלהם מוצגות בחיפוש; נוסח OGL – Canada נבדק בדף הרישיון. ההצעה המקורית נשארת למטה לתיעוד)

**עברית:**
> ערכי התזונה באפליקציה מבוססים על מאגרים רשמיים: משרד הבריאות, מאגר המידע התזונתי הלאומי (data.gov.il); ‏U.S. Department of Agriculture, Agricultural Research Service, FoodData Central (נחלת הכלל, CC0); ‏Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0, ברישיון CC BY 4.0; ‏Contains public sector information licensed under the Open Government Licence v3.0 (UK CoFID 2021). הנתונים נבחרו, עוגלו לספרה אחת אחרי הנקודה, ושמות תורגמו לעברית. הגופים האלה אינם קשורים לאפליקציה ואינם נותנים לה חסות.

**English:**
> Nutrition values in this app are based on official databases: Israel Ministry of Health, National Nutrition Database (data.gov.il); U.S. Department of Agriculture, Agricultural Research Service, FoodData Central (public domain, CC0); Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0, licensed under CC BY 4.0; Contains public sector information licensed under the Open Government Licence v3.0 (UK CoFID 2021). Records were selected, rounded to one decimal place, and names were translated. These organisations are not affiliated with and do not endorse this app.

אם ישמשו גם CNF ו-AFCD, נוסיף: "Contains information licensed under the Open Government Licence – Canada" ו-"© Food Standards Australia New Zealand (CC BY 4.0)". קישורים לרישיונות (CC BY 4.0, OGL v3) יופיעו ליד הטקסט.

**מיקום (אושר, סעיף 9):** בלוק אחד בקטגוריית ההגדרות "פרטיות ונתונים", ובשום מקום אחר בממשק. `privacy.html` ו-`LegalModal.jsx` לא משתנים, כי הנתונים סטטיים בשרת ואין קריאה חיצונית בזמן ריצה.

## 10. מבנה המאגר וצינור הבנייה (שלב ב׳, משימות 3–4, 30.11.2026)

**הקבצים:**

| קובץ | מה | נערך ביד? |
|---|---|---|
| `server/data/foods/curated.json` | הקלט: השמות שלנו, הרשומה הראשית של כל מאכל (`primary`), הרשומות לבדיקה (`checks`), החלטות (`decisions`), ולרשומות ישנות גם `legacy` (הערך הישן) ו-`waivers` | כן |
| `server/data/foods/foods.json` | הפלט: מאכל אחד בכל שורה, בלי חותמת זמן | לא, רק דרך הבנייה |
| `docs/food-db-report.md` | דוח: רמות אמינות, הצלבות, פטורים ורשומות לא מאומתות | לא |
| `server/data/foods/index.js` | טוען את foods.json ומייצא `FOODS` (הרשומות המלאות) ו-`FOOD_DB` (המבנה הישן `{ keys, cal, p, c, f, fb }` שהמנוע משתמש בו) | כן |
| `server/data/foods/integrity.js` | כללי התקינות וההצלבה. משמש את הבנייה ואת הטסט | כן |
| `server/scripts/food-import/build.js` | הבנייה: `cd server && node scripts/food-import/build.js` (או `--check` לבדיקה שהקבצים עדכניים) | כן |
| `server/scripts/food-import/migrate-legacy.js` | חד-פעמי: העביר את 701 הרשומות מ-`calculations.js`. מסרב לרוץ שוב | — |

`utils/calculations.js` ממשיך לייצא את `FOOD_DB` ואת `estimator` באותה צורה, ולכן אף קורא קיים לא השתנה. `foodText.js` לא שונה.

**השדות של כל מאכל ב-foods.json:**
- `id` קבוע: `areto:<slug>` למאכל שלנו, ובהמשך `il:` / `fdc:` / `bls:` לרשומות שמיובאות כמו שהן.
- `names: { he, en }`: השם הראשון בכל רשימה הוא שם התצוגה.
- `category`, `subcategory`, `state`.
- `per100g: { kcal, protein, carbs, fiber, sugars, fat, satFat, sodium, alcohol }`: ‏`null` פירושו לא ידוע, ואף פעם לא 0.
- `source: { db, recordId, version, name }`.
- `checks: [{ db, recordId, version, name, kcal, protein, carbs, fat, fiber, diffPct, pass, independent, decision? }]`.
- `confidence`, `portions`.
- לפי הצורך: `legacy`, `tail`, `unverifiedReason`, `atwaterNote`, `note` ו-`waivers`.

**המוסכמות** (כתובות גם בראש foods.json):
- כל הערכים ל-100 גרם מהחלק האכיל.
- פחמימות = סך הכול כולל סיבים, כמו ב-USDA. ממקור שמפרסם פחמימות זמינות: פחמימות = זמינות + סיבים. ההמרה נעשית בטוען (`lib/row.js`) ומתועדת בשורה.
- קלוריות כפי שהמקור פרסם, בלי חישוב מחדש.
- ערכים מועתקים מרשומה אחת ומעוגלים לספרה אחת אחרי הנקודה. בלי ממוצע בין מקורות.

**כללי הבנייה** (`integrity.js`). כל כישלון עוצר את הבנייה, ושום קובץ לא נכתב:
- מאכל בלי מקור. מותר רק לרשומה ישנה שמסומנת `unverified`, עם סיבה.
- ערך NaN או שלילי.
- סיבים או סוכרים גדולים מהפחמימות. שומן רווי גדול מהשומן.
- חלבון + פחמימות + שומן + אלכוהול מעל 100.5 גרם.
- מעל 902 קק״ל.
- אותו שם, לפי הנרמול של המנוע (`tokenize`), על שני מאכלים. מזהה כפול.
- מאכל בלי שם בעברית או בלי שם באנגלית. מותר רק לרשומת "זנב" (`tail`).
- הקלוריות רחוקות ביותר מ-15% וגם ביותר מ-4 קק״ל מהחישוב 4·חלבון + 4·(פחמימות−סיבים) + 2·סיבים + 9·שומן + 7·אלכוהול, בלי `atwaterNote` כתוב. סף ה-4 קק״ל מונע כישלון שווא במאכלים כמעט בלי קלוריות.
- רשומה ראשית של משרד הבריאות "כפי שנקנה" (עם `edible`), בלי היתר מפורש.

**הצלבה:**
- לכל מאכל ממפים ביד (ב-`checks`) רשומה במקור שני, אף פעם לא בהתאמה אוטומטית.
- עובר: קלוריות בטווח 10% (או 3 קק״ל כשהרשומה 5 קק״ל ומטה), וכל מאקרו בטווח max(2 ג׳, 20%).
- **התנגשות** עוצרת את הבנייה עד שיש החלטה כתובה (`decisions: [{ db, recordId, text }]`). ההחלטה מופיעה בפלט ובדוח.
- **עצמאות:** לכל רשומה יש "משפחה" (המקור שלה, ובנוסף `usda` כשהיא הועתקה מ-USDA):
  - משרד הבריאות: makor 1/6.
  - CNF ו-AFCD: `isUsdaDerived`.
  - BLS ו-CoFID: אזכור USDA בהפניות.
  - בדיקה מאותה משפחה של הרשומה הראשית נדחית (`notIndependent`).

**רמת האמינות** נקבעת בבנייה ולא ביד:
- `label`: תווית יצרן, עם תאריך.
- `derived`: מנה מ-FNDDS או מתכון של משרד הבריאות (makor 4).
- `cross-checked`: רשומה ראשית עם בדיקה עצמאית שעוברת.
- `single-source`: רשומה ראשית בלבד.
- `unverified`: אין רשומה ראשית.

**סדר העדיפות** לבחירת הרשומה הראשית הוא זה שבסעיף 7, והוא אומץ. הבחירה עצמה נעשית ביד ב-curated.json, והבנייה אוכפת את העצמאות של הבדיקות.

**מצב אחרי שלב ב׳:**
- ‏701 הרשומות עברו כמו שהן, כולן `unverified` + `legacy`, עם הסיבה ועם ההערה והכותרת שהיו בקוד.
- ל-238 מהן ההשוואה ל-USDA SR Legacy חושבה מחדש מקובץ המקור. כולן עוברות.
- בעיות ידועות קיבלו פטור מפורש: אטווטר 52 (בעיקר משקאות אלכוהוליים, שאין להם שדה אלכוהול), שמות חסרים 13, וסכום מאקרו 1 (במבה פרו). יתוקנו במשימה 5.

## 11. שלב ג׳: מעבר על 701 הרשומות (משימה 5, 2.12.2026)

**מצב:** ‏499 רשומות מופו לרשומה רשמית, ו-202 נשארו `unverified` (ברשימה בדוח, עם סיבה לכל אחת). 89 מהמופות הוצלבו מול מקור עצמאי, 283 מקור יחיד, 127 נגזרות (מתכון או מנה כפי שפורסמו). ל-176 מאכלים יש בדיקה מול רשומה שנייה. ב-76 בדיקות יש פער מעבר לסף עם החלטה כתובה (הערך נשאר מהרשומה הראשית, והבדיקה לא נספרת כאימות). כל שינוי ערך מופיע בדוח `docs/food-db-report.md`, בפרק "שינויים מול הערך הישן", עם הערך לפני ואחרי ועם הסיבה. אף רשומה לא נמחקה.

**איך נעשה:** 130 הרשומות שנבדקו בעבר מול USDA מופו לאותה רשומת SR Legacy. את השאר מיפיתי ברצף, לפי קטגוריה, מול רשומות משרד הבריאות, USDA, BLS ו-CoFID. את ההצלבות הצעתי לפי התאמת שם ובדקתי ידנית (29 נבחרו, ו-10 נדחו כי המאכל שונה). הבנייה אוכפת שבדיקה מקבלת רק מקור עצמאי. אותן רשומות ב-CNF ו-AFCD לא שימשו כרשומה ראשית.

**החלטות:**
- **ביצים:** "ביצים" כללי = ביצה קשה (155 קק״ל), כמו בערך הישן. ביצה נאה (143) לא נאכלת בדרך כלל.
- **פיתה:** ‏100 גרם ליחידה, לפי טבלת המידות של משרד הבריאות (פיתה דוידוביץ ואנג׳ל), ולא 60 גרם של USDA (פיתה אמריקאית קטנה) ולא 90 (ההערכה הישנה). הערך: רשומה 1955, ‏242 קק״ל. `portions.js` עודכן, וגם הטסט של "חצי פיתה" (45 ← 50 גרם).
- **שייק חלבון:** הערך הישן היה לשייק אחד. עכשיו FNDDS "Nutritional drink or shake, high protein, ready-to-drink" ל-100 גרם (61 קק״ל), עם מנה של כוס אחת = 256 גרם (156 קק״ל), לפי מנות הרשומה.
- **רשומות כלליות:** "סלט" ו"ירקות" = סלט ירקות ישראלי של משרד הבריאות (רשומות 3895 ו-9704), "עוף" = עוף שלם עם עור צלוי, "בשר" ו"גבינה" = רשומות NFS של FNDDS, "בשר טחון" = בשר בקר טחון מבושל. בכל אחת שם הרשומה כתוב ב-`primaryReason`.
- **מותגים:** מופו רק כשיש רשומת תווית של המוצר עצמו (משרד הבריאות או USDA SR): במבה, ביסלי, נוטלה, סניקרס, קיט קט, טוויקס, ויטקס ועוד. השאר `unverified` ("נדרשת תווית יצרן"), כולל אוראו, קינדר בואנו, משקאות ממותגים (סבן אפ, פפסי מקס, בירות, מותגי תה) ותוספי תזונה. קוקה קולה זירו הוחזר ל-`unverified`, כי הרשומה הכללית של קולה דיאט הייתה הופכת פחית ל-7 קק״ל במקום 0.
- **אלכוהול:** הוכנס רק לרשומות עם נתוני אלכוהול (בירה, יין, ג׳ין, דאיקירי), עם הסבר אטווטר. שאר המשקאות החריפים `unverified`.
- **הסברים לאטווטר:** נכתבו רק כשהמקור מתעד גורם: USDA SR מחשב אנרגיה במקדמי אטווטר ספציפיים (הפירוט בכל רשומה, למשל סובין חיטה 1.82/8.37/2.35), מסטיק (פוליאולים), ואלכוהול. בתוויות של משרד הבריאות שבהן הפער לא מוסבר נכתב "המקדם לא מתועד".
- **קורקבן:** השם האנגלי הישן היה "oxtail" (זנב בקר), אבל הערכים היו של קורקבן עוף. השם תוקן ל-"chicken gizzard".
- **טסט ה-USDA:** `usdaCheck.test.js` הוחלף ב-`foodSourceValues.test.js` (כל ערך שווה לרשומת המקור שלו, לכל המקורות). שלושה טסטים קטנים נשארו בקובץ הישן.

**אזהרות מהמיפוי (ערכים שהשתנו הרבה):** ב-161 מהמאכלים שמופו הקלוריות השתנו ביותר מ-10%, ובכ-84 ביותר מ-25%. הסיבות המרכזיות: רשומה כללית שהוחלפה ברשומה מייצגת (סלט, ירקות, גבינה), מצב הכנה (נא ← מבושל), מנות שהערך הישן שלהן היה הערכה (שווארמה, סחוג), ומוצרים ממותגים עם תווית. הפירוט המלא בדוח.

**אימות:**
- תוצאות המנוע לפני המעבר ואחריו זהות על 6,564 טקסטים: כל השמות, וכל אחד מהם גם עם "200 גרם", "2" ו"בלי". כך גם 150 שורות התפריט, 150 פירוקי ארוחה ו-15 חיפושים.
- ב-27 רשומות השתנה סדר השמות בתוך הרשומה (עברית ואז אנגלית), אבל המנוע והחיפוש משתמשים רק בשם הראשון, בעברי הראשון ובאנגלי הראשון, ואלה לא השתנו.

**טסטים:**
- `utils/foodDbIntegrity.test.js`, חלק מ-`npm test`, בלי צורך בקבצי המקור. בודק את foods.json מול כל הכללים, ובודק שכל כלל תופס מאכל שבור.
- `scripts/food-import/build.test.js`: שתי בניות נותנות אותם בייטים, הקבצים בריפו עדכניים, ותרחישים נבדקים מול המקורות: העתקה ועיגול, הצלבה עצמאית, התנגשות והחלטה, בדיקה שאינה עצמאית, ורשומה "כפי שנקנה".

**מדידה** (כונן I:, Node 24, 5 הרצות):

| | לפני | אחרי |
|---|---|---|
| `require('./utils/calculations')` | 41–85 ms, ‏RSS ‏37.6–38.1 MB | 75–92 ms, ‏RSS ‏39.3–39.5 MB |
| עם `routes/nutrition` | 6.4–9.9 s, ‏RSS ‏87.4–88.3 MB | 8.2–11.6 s, ‏RSS ‏88.2–88.6 MB |

הזמן עם `routes/nutrition` הוא בעיקר טעינת הספריות מ-Google Drive, והפער בתוך הרעש. foods.json שוקל 530 KB ל-701 מאכלים. בהרחבה (שלב ד׳) נמדוד שוב, וגם את מגבלת הזיכרון של Render.

## 12. שלב ד׳: הרחבה, מידות ביתיות ומנות (משימות 6–8, 2.12.2026)

### 12.1 הקטלוג (משימה 6)

מלבד 701 המאכלים המנוהלים (`curated.json` → `foods.json`), כל רשומה **שלמה** של כל מקור מאושר נכנסת לקטלוג `server/data/foods/catalog.json.gz`, שנוצר ב-`build.js` (כללים: `scripts/food-import/catalog.js`; קורא: `server/data/foods/catalog.js`):

- **שלמה** = קלוריות, חלבון, פחמימות ושומן פורסמו כולם. 2,084 רשומות לא הופיעו כרשומה נפרדת: 706 כבר נושאות מאכל מנוהל (ראשית או הצלבה), 148 חסרות ערך, ו-1,230 אוחדו לרשומה של מקור אחר. הכול בדוח.
- **33,797 רשומות**, ערכים כפי שהמקור פרסם, עיגול לעשרית. 1,061 מהן אוחדו: אותו שם אנגלי רשמי משני מקורות ומעלה, כשהערכים מסכימים בסף ההצלבה של שלב ג׳ (`also`: מקור, הסכמה, עצמאות). איחוד לפי שם זהה בלבד, בלי התאמה מקורבת, כי התאמה כזו טעתה בבדיקה ידנית.
- **נטען בעצלתיים**: `require('data/foods')` לא נוגע בקטלוג (טסט). פתיחת הקובץ: כ-60 מ״ש ו-30 MB זיכרון, פעם אחת, בשימוש הראשון. הקטלוג לא מחובר למנוע (`FOOD_DB`) ולא לחיפוש החי: החיבור הוא שלבים ה׳–ו׳.
- **שם בעברית**: 89.5% (30,240 מ-33,797). 4,468 שם שפורסם במשרד הבריאות, 25,772 **מתורגמים בזמן הפיתוח** (`nameSource: 'translated'`), 3,557 בלי שם עברי (מילה אחת או יותר לא במילון; הרשומה ניתנת לחיפוש באנגלית). התרגום: מילון בריפו (`scripts/food-import/glossary/`, 2,253 מילים ו-209 צירופים, נכתב ביד) וכללים קבועים (`translate.js`): פירוק לפי פסיקים, היפוך סדר בתוך קטע (ראש שם העצם קודם), מילות בישול אחרי שם העצם, מותגים באותיות לטיניות. בלי שירות תרגום ובלי AI. מילה שאינה במילון מונעת תרגום של כל השם; לא מנחשים.
- **ביקורת ידנית של 5%**: 670 מתוך 13,116 קטעי תרגום ייחודיים (5.1%), בשלוש דגימות. כל סוג טעות שנמצא תוקן ברמת הכלל או המילון: מותגים, סדר מילים אחרי מילות יחס, "cream of X soup", "made from", "מגורד" מול "מגורדת", מילים רב-משמעיות (round, meal). **בדגימה האחרונה (אחרי התיקונים): 3 טעויות ברורות מתוך 40 (7.5%), ועוד ניסוחים מסורבלים** (הלשון: זכר, ללא התאמת מין ומספר). זו איכות של שם לחיפוש, לא של תרגום מקצועי.
- **רשימת כיסוי**: `data/foods/coverage-list.txt`, **2,610** שמות בעברית ובאנגלית; הטסט `utils/foodCoverage.test.js` בודק שכל שם מזוהה לפי שם **זהה** (מאכל מנוהל, כינוי ב-`aliases.json` או רשומת קטלוג) או רשום ב-`coverage-gaps.txt` עם סיבה. **675 מזוהים, 1,935 ברשימת החסרים** (`composite`: מנה עם תוספת, שהמנוע יפרק; `variant`: אין רשומה או כינוי בשם הזה). שבעת השמות שנכשלו לפני כן מזוהים לנכון: תות, נס קפה, הפוך, פד תאי (גם pad thai ו"פד" בחיפוש), pho, chicken tikka masala, מקלות מוצרלה.
- **כינויים**: שם נוסף של מאכל מנוהל נכנס ל-`curated.json` (29 שמות חדשים); כינוי לרשומת קטלוג ב-`aliases.json` (137, כל אחד נבדק ביד). טיוטת התאמה אוטומטית לפי רכיבי השם נדחתה: היא הציעה "בננות"→"עוגת בננות" ו"קינמון"→"לחם קינמון".
- **כלל קבוע לשם כללי** (`data/foods/resolve.js`): (1) המאכל המנוהל הראשון בסדר הקובץ שנושא את השם (הסדר שם את הספציפי לפני הכללי, וה-MoH הישראלי הוא ברירת המחדל); (2) כינוי; (3) רשומת קטלוג, ובין כמה: ישראלית (משרד הבריאות) קודם, אחר כך לא "כפי שנרכש", אחר כך סדר המקורות (משרד הבריאות, Foundation, SR Legacy, FNDDS, CNF, AFCD, CoFID, BLS), אחר כך מספר רשומה נמוך. תואם את טסט `foodCoverage.test.js`.

### 12.2 מידות ביתיות (משימה 7)

שדה `portions` של כל מאכל מכיל בדיוק את המידות שמקור הרשומה הראשית מפרסם (`moh:yehidot_mida_lemitzrachim`, `fdc-sr:food_portion`, `foodPortions` של Foundation ו-FNDDS), עם המקור של כל מידה; `defaultPortion` = "Quantity not specified" של FNDDS. **480 מ-499** המאכלים עם רשומה ראשית יש להם מידה ממקור (1,347 מידות), ל-73 מנת ברירת מחדל. מידה שהונחה ביד תסומן `basis: 'assumed'` (אין כאלה כרגע). לפיתה יש משקל מהמאגר הישראלי (100 גרם, רשומה 1955).

**65 השורות של `data/portions.js` (המנוע עדיין קורא מהן) נשמרו, וערכיהן הוחלפו בערך ממקור לפי החלטת המשתמש (2.12.2026):** בננה 120→115 גרם (Foundation 1105314), אבוקדו 150→201 (SR 171705, "1 avocado"), זית 4.4→2.7 (SR 169096, זית ירוק כבוש), פרוסת לחם קל 23→34 (משרד הבריאות 1940, פרוסה בינונית), פרוסת גבינה צהובה 28→25 (משרד הבריאות 8606) ו-9%: 20 (רשומה 472; השורה פוצלה לשתיים), כוס קוטג׳ 226→225 (SR 172179). בדוח: **95 מידות אושרו** מול המקור (כולל ההמרות המדויקות כף = 3 כפיות, כוס = 16 כפות), **8 הונחו ומסומנות כהערכה** (`basis: 'assumed'` עם סיבה ב-`curated.json`: שקד אחד, פרוסת לחם שיפון, כוס סודה, פחית קולה זירו, כוס יוגורט ויוגורט יווני, כף וכפית חמאת בוטנים: הרשומות שלהן לא מפרסמות את המידה), **חריגה אחת**: פרוסת לחם מחמצת נשארה 30 גרם, כי הרשומה (SR 172675, לחם צרפתי) מפרסמת פרוסה של 139 גרם מכיכר גדולה. ל-18 מאכלים (רובם BLS ו-CoFID, שלא מפרסמים מידות) אין מידה כלל, והמנוע לוקח 100 גרם ומסמן זאת.

### 12.3 מנות ומתכונים (משימה 8)

מתכוני משרד הבריאות (`makor` 4, 1,347 בקטלוג) ו-5,182 מנות FNDDS הם רשומות `derived` בערכים כפי שפורסמו, בלי חישוב מחדש. כל 16 המנות הישראליות מהרשימה מזוהות בטסט `utils/foodDishes.test.js` (שקשוקה, סביח, ג׳חנון, מלוואח, בורקס לפי סוגים: גבינה, תפוחי אדמה, תרד, בשר, קובה, מג׳דרה, חמין, שניצל, פתיתים, קציצות, סלט ישראלי, טבולה, מלבי, קוגל, לביבות) עם טווח קלוריות סביר. **חריגה אחת**: סביח נשאר `unverified` (אין רשומה באף מקור; החלטת המשתמש: רק תווית יצרן). "מנה או רכיבים, אף פעם לא שניהם": "חביתה מ-3 ביצים" נספרת פעם אחת (כבר קיים ב-`foodText.js`, נבדק בטסט).

## 13. שלב ה׳: מנוע שמבין שפה חופשית (משימות 9–13, 2.12.2026)

**קורפוס (משימה 9):** `server/utils/foodText.corpus.json`, 310 משפטים (84% בעברית, השאר באנגלית ומעורב), כולל כל משפטי הפרומפט מילה במילה. לכל משפט: המאכלים, הגרמים (מספר או טווח, לפי המידות שיש להן מקור) והסימונים (`a` הונח, `n` נכתב, `z` תיקון כתיב, `i` מספר שנקרא כגרמים, `w` שלילה, `u` מילים שמותר שלא יובנו). רץ ב-`utils/foodText.corpus.test.js`; דוח: `node scripts/food-corpus-report.js`. **נקודת הפתיחה** (המנוע הקודם): 170 מתוך 310 עברו, הרשימה המלאה ב-[foodText-corpus-baseline.md](foodText-corpus-baseline.md). **עכשיו: 309 מתוך 310.** הכישלון היחיד מתועד: "עוגייה" לבד אינה שם של מאכל מנוהל.

**מה השתנה במנוע (`server/utils/foodText.js`) ובנתונים:**
- **כמויות (משימה 10):** מספר בלי יחידה = יחידות למאכל עם משקל יחידה, גרמים (`basis: 'grams-implied'`, מוצג למשתמש) כשהוא 20 ומעלה בלי משקל יחידה, או כשספירה הייתה שוקלת יותר מ-1.5 ק״ג ("200 חזה עוף"). מילים: זוג, שלושת רבעי, שני שליש, אחד וחצי, קצת/מעט (חצי מנה), הרבה (מנה כפולה), כמה (4 יחידות, או מנה), "לא הרבה" (מעט). מיכלים: צלחת, קערה, מנה, משולש, ביס (15 ג׳), שלוק (30 ג׳), פחית, בקבוק, שקית, חבילה, כפית גדושה (פי 1.5), glass. יחידה עם ו׳ ("ופרוסת", "וכוס"). גודל: קטן/בינוני/גדול/ענק/XL/כפול, לפי המידה של המקור כשיש, אחרת מקדם מסומן (0.75 / 1.3 / 1.75 / 2).
- **מנה ברירת מחדל לפי המקור:** כשלא נכתבה כמות, המנוע לוקח קודם את `data/portions.js`, אחר כך את המידות שמקור המאכל מפרסם, בסדר הזה: מנת ברירת המחדל של FNDDS, "מנה בינונית" של משרד הבריאות (או ממוצע מנה קטנה וגדולה), RACC/NLEA, שקית חטיף קטנה, אונקיה או כף למאכל עתיר אנרגיה (400 קק״ל ומעלה), יחידה, פחית, פרוסה, שתי כפות לממרח, כוס. רק כשאין כלום: 100 גרם. תמיד מסומן כהנחה. **זה שינוי שמשתמשים יראו:** "קפה" = כוס 237 גרם, "שקשוקה" = 154 גרם, "במבה" = שקית 25 גרם, במקום 100 גרם לכל דבר. מקורות אמריקאיים נותנים גדלים אמריקאיים: "הפוך" לפי FNDDS הוא 360 גרם, "הפוך גדול" 600.
- **הקשר:** "קפה/תה עם חלב" = 30 גרם חלב (הנחה מסומנת, אין מקור), לא כוס. "נס על חלב" ו"קפה הפוך" = הפוך. מאכל "מטוגן" שאין לו גרסה מטוגנת מקבל שמן קנולה, 10% ממשקלו, מסומן.
- **מילון מילים שאינן אוכל (משימה 11):** `server/data/foodLexicon.js` (נתונים): פעלי אכילה ושתייה בכל הצורות, זמנים, מקומות ואנשים, מילות קישור, מילות מילוי, גדלים, כמויות, ביטויים ("כמו חזיר", "piece of cake", "הכוס תה שלי"), ומילון של כ-400 מילים יומיומיות שאינן אוכל. מילה מהמילון לא מוצגת ב"לא זיהינו" ולא נהפכת למאכל.
- **שלילה (משימה 12):** "לא אכלתי/didn't have" מבטל עד "רק/אבל/אלא" או סוף המשפט; "חוץ מ", "אבל בלי", "except". "בלי סוכר ועוגה" סופרת את העוגה: השלילה ממשיכה דרך ו׳ רק לתוספות (סוכר, חלב, שמן...), כרשימה במילון. תוקנה המגבלה מ-`nutrition-audit.md`.
- **כתיב:** כתיב מלא וחסר מנורמל (יי→י, וו→ו, חוץ מ-יים סופי: ליים ≠ לים). תיקון שגיאה: אות אחת במילה של 4–6 אותיות, עד שתיים מ-7, אותה אות ראשונה, רק כשיש מילת מאכל אחת שמתאימה ורק כשהמילה לא במילון. מסומן `fuzzy` ומוצג באפליקציה: "זיהינו ׳חלב׳ (נכתב ׳חלבב׳)". **בלי מילון המילים היומיומיות, 6 מתוך 150 מילים נתקנו בטעות למאכל** (סלון→סלמון, כביש→כבש, חשבון→חלבון...), ולכן המילון הוא חלק מהכלל. טסט: 150 מילים שאינן אוכל לא מזוהות.
- **טקסט ארוך (משימה 13):** פסיק, "+", שורה חדשה, נקודה ונקודתיים מפרידים משפטים, וכמות מוצמדת רק למאכל באותו משפט. מילות מצב ואחוז שומן בוחרות גרסה: נוספו 13 מאכלים מנוהלים (אורז, אורז מלא, פסטה, עדשים וקינואה יבשים; קוטג׳ 3%, 5%, 9%; יוגורט 1.5%; פו; צ׳יקן טיקה מסאלה; סלט פירות), כולם עם רשומת מקור. המילה כפי שנכתבה גוברת על צורת הרבים שלה ("פירה" ≠ "פירות"). **ביצועים:** טקסט של 450 תווים עם 37 מאכלים נקרא בכ-1.5 מ״ש (הדרישה: פחות מ-20).
- **מידות חדשות ב-`data/portions.js`:** פלאפל (17 ג׳, FNDDS), נאגטס (25 ג׳, משרד הבריאות; ה"יחידה הבינונית" שלו, 78 ג׳, היא בגודל שניצל), סושי (23 ג׳, משרד הבריאות). המנה של כל אחד מהם (5, 5 ו-6 יחידות) היא הנחה מסומנת.

## 14. שלב ו׳: חיפוש (משימה 14, 2.12.2026)

`GET /nutrition/search` עובר דרך `server/utils/foodSearch.js` ומחפש בכל המאגר: 713 המאכלים המנוהלים ו-33,789 רשומות הקטלוג. סדר: שם זהה, שם שמתחיל בשאילתה, מילה שמתחילה בשאילתה (או כל מילות השאילתה), ואז שאילתה בתוך מילה; בתוך אותה רמה מאכל מנוהל לפני רשומת קטלוג, משרד הבריאות לפני מקור זר, שם קצר לפני ארוך. כתיב מלא וחסר מנורמל כמו במנוע, ושאילתה עם תחילית עברית שלא מצאה כלום נבדקת שוב בלעדיה. 8 תוצאות. לכל תוצאה נוספו `id`, `source` (`moh`, `usda`, `bls`, `cofid`, `cnf`, `afcd`, `label`, או null למאכל לא מאומת) ו-`confidence`; השדות שהקליינט קורא (`name, nameHe, nameEn, cal, p, c, f, fb, serving`) נשארו, ו-`serving` מגיע עכשיו מהמנה של המקור.

**ביצועים (נמדד ב-`utils/foodSearch.test.js`, המחשב המקומי, 90 שאילתות):** p95 של 11.6 מ״ש, חציון 2.7 מ״ש (הדרישה: p95 מתחת ל-30). השאילתה הראשונה אחרי עליית השרת טוענת את הקטלוג ובונה אינדקס, בערך 1.4 שניות, פעם אחת. "חזה" מחזיר חזה עוף ראשון, "פד" מחזיר פאד תאי.

**לא מומש (הצעה שמחכה לאישור):** שורת מקור קטנה במסך בחירת הכמות ("מקור: משרד הבריאות"), ושדה קלט רב-שורתי.

## 15. שלב ו׳: התפריטים מחושבים מהמאגר (משימה 15, 2.12.2026, באישור המשתמש)

`server/data/mealPlans.js` נכתב מחדש: כל אחת מ-150 הארוחות (30 תפריטים × 5) היא רשימת חלקים `[גרם, שם בעברית, שם באנגלית]` (או `'ml'` למשקה), וכל חלק הוא מאכל אחד מהמאגר. השורה שהמשתמש רואה נבנית מהם ("150 גרם חזה עוף + 200 גרם סלט ירקות + 10 גרם שמן זית"), והקלוריות, החלבון, הפחמימות והשומן **מחושבים מהמאגר בזמן טעינת המודול**, באותו מנוע של יומן הארוחות. אין מספר שנכתב ביד. מבנה ה-`items` שמגיע לקליינט לא השתנה.

- **הטווח נשמר:** כל 30 התפריטים בטווח הקלוריות שלהם (1,085 עד 5,276 קק״ל). 17 תפריטים יצאו מהטווח בחישוב הראשון (הערכים הישנים היו נמוכים מדי לכמויות), והגרמים שלהם הוקטנו באופן יחסי ועוגלו (ביצים ל-50, בננה ל-115, השאר ל-5 או 10), עד שהגיעו לסכום הישן בערך. חטיף חלבון ושייק חלבון נשארו ביחידה שלמה. תפריט 213 היה מתחת לטווח שלו (3,100 בטווח 3,500–4,500) והועלה ל-3,711.
- **החלפות מאכל** (אין במאגר המנוהל את המקורי): שווארמה עוף → שווארמה הודו; דג ברמונדי ודג דניס → סיבאס; טוסט גבינה צהובה 5% → לחם מלא + גבינה צהובה 9%; לביבות קישואים → ביצים + קישוא; פודינג צ׳יה → זרעי צ׳יה + חלב שקדים; המבורגר עוף → חזה עוף + לחמנייה; "שייק חלבון/גיינר" → אבקת חלבון + מים או חלב; "סנדוויץ׳" → לחם + המילוי, או "כריך טונה"; "לחם שום" → לחם; "פירות" → סלט פירות.
- **בדיקות:** `node scripts/menu-audit.js` נותן ודאות גבוהה ב-**150 מתוך 150** ארוחות (קודם: 10). ב-`utils/menus.test.js` הוחלף בכוונה הטסט "הקלוריות שנכתבו בטווח 10% מ-4P+4C+9F", שהיה רלוונטי רק למספרים שנכתבו ביד (במאגר, האנרגיה שפורסמה למאכל עתיר סיבים כמו אבוקדו שונה מ-4/4/9), בשני טסטים: כל חלק הוא מאכל אחד עם משקל כתוב והמספרים הם סכום החלקים מהמאגר, וכל תפריט בטווח שלו. `utils/mealItems.test.js` עובר בלי שינוי.

## 16. שלב ז׳: תיעוד וייחוס (משימה 16, 3.12.2026)

- **מסמכים:** `docs/food-sources.md` (המסמך הזה), `docs/food-db-report.md` (נוצר מהבנייה), `docs/nutrition-audit.md` מסומן כמוחלף ומפנה לכאן, `CLAUDE.md` (סעיפי FOOD_DB, יומן הארוחות, הקטלוג והתפריטים). הערות בקוד שתוקנו: `calculations.js` (713 מאכלים, 511 מועתקים מרשומה, 202 לא מאומתים, במקום "238 מ-701"), `data/portions.js`, `utils/mealItems.js`.
- **ייחוס:** בלוק אחד ב"פרטיות ונתונים", בעברית ובאנגלית, עם קישור לכל רישיון שמבקש: משרד הבריאות, USDA FoodData Central, BLS 4.0 (CC BY 4.0, נוסח קבוע ו-DOI), UK CoFID (משפט OGL v3.0), Canadian Nutrient File (משפט OGL – Canada), AFCD Release 3 (© FSANZ, CC BY 4.0), והצהרה שהגופים לא קשורים לאפליקציה. טסט: `client/src/lib/foodAttribution.test.mjs`.
- **פרטיות:** אין קריאה חיצונית בזמן ריצה: כל הנתונים סטטיים בשרת, והחיפוש והמנוע רצים אצלנו. לכן **`privacy.html` ו-`LegalModal.jsx` לא שונו**, וטופס Data safety לא מושפע.

## 17. שלב ז׳: בדיקת קבלה (משימה 17, 3.12.2026)

- **טסטים:** שרת 328, טסטי הייבוא 73, קליינט 284, כולם עוברים; `npm run build` של הקליינט עובר. הקורפוס: 309 מתוך 310 (הכישלון היחיד מתועד: "עוגייה").
- **לפני ואחרי:** [foodText-corpus-before-after.md](foodText-corpus-before-after.md) נותן לכל משפט את הקלוריות במנוע הישן (commit fce0525) ובחדש. הקלוריות השתנו ב-251 מ-310 משפטים. "לא נמצא מאכל": 32 לפני, 21 אחרי (כולם משפטים שאינם על אוכל, ביטויים ושלילה, כמצופה). הסקריפט: `server/scripts/food-corpus-compare.js`.
- **ימים שכבר נרשמו לא משתנים:** בשרת מבודד (MongoDB בזיכרון, `scripts/local-isolated-server.mjs`) נשמר יום עם שלוש ארוחות בערכי המנוע הישן. `/nutrition/today` החזיר אותן בדיוק, וגם אחרי שנרשמה ארוחה חדשה במנוע החדש הן לא השתנו (הסכום = הישן + החדש). זה מובטח במבנה: `/today` מחזיר את מה שנשמר ולא מריץ את המנוע מחדש.
- **זמן עלייה וזיכרון:** טעינת המנוע והמאגר (`require(utils/calculations)`): לפני 35 מ״ש ו-37 MB RSS, עכשיו כ-135 מ״ש ו-46 MB. השרת המלא במחשב המקומי: 88 MB RSS במנוחה, ו-**184 MB** אחרי החיפוש הראשון (טעינת הקטלוג ובניית האינדקס, כ-1.5 שניות פעם אחת; נשארים תפוסים כ-43 MB של heap). `foods.json`: 674 KB (לפני, המאגר היה בתוך `calculations.js`, 103 KB כל הקובץ); `catalog.json.gz`: 1.38 MB.
- **מגבלת Render (נבדקה בדפי Render):** החבילה החינמית: **512 MB RAM ו-0.1 CPU** (render.com/pricing, render.com/docs/free). הדפים לא אומרים מה קורה בחריגת זיכרון. השיא שנמדד (184 MB) רחוק מהמגבלה. שירות חינמי נרדם אחרי 15 דקות בלי תעבורה, וההתעוררות לוקחת כדקה; ב-0.1 CPU החיפוש הראשון אחרי התעוררות צפוי להיות איטי יותר מ-1.5 השניות שנמדדו כאן.
- **מקצה לקצה:** שני השרתים מקומית (API מבודד + Vite), מסך 360×740. 10 משפטים מהקורפוס הוזנו דרך המסך: עברית בהיר (3), עברית כהה (2), אנגלית בהיר (3), אנגלית כהה (2). כל ההודעות נכונות, כולל "מספר בלי יחידה נקרא כגרמים", "זיהינו ׳חלב׳ (נכתב ׳חלבב׳)", ובלי "לא זיהינו" למילות חיבור. בלוק המקורות נבדק בעברית ובאנגלית. צילומי המסך (לא בריפו): `C:\areto-tools\qa-2026-12-03-food-e2e\`.
- **פריסה:** כלום לא נשמר ב-git ולא נשלח. שינויי השרת יגיעו למשתמשים רק אחרי push ל-master (Render), והקליינט רק אחרי העלאה לאתר ובנייה לחנות.

**גרסאות המקורות בבנייה:** משרד הבריאות 2022-10-26 (מתכונים 2022-07-11), USDA Foundation 2026-10-29, SR Legacy 2018-04, FNDDS 2024-10-31, BLS 4.0, CoFID 2021, CNF 2026, AFCD Release 3.

## 9א. הקבצים שהורדו (משימה 2, 29.11.2026)

הכול נמצא מחוץ לריפו, ב-`C:\areto-tools\food-sources\<מקור>\<גרסה>\<קובץ>\`, כל קובץ בתיקייה משלו. ארכיונים חולצו לתיקייה נפרדת (`extracted` / `json-extracted`). הרשימה המלאה של הטביעות נמצאת ב-`C:\areto-tools\food-sources\SHA256SUMS.txt`, ויומן ההורדה ב-`download-log.txt`. לא הורץ שום דבר מתוך הקבצים.

**שתי תקלות בהורדה, ומה נעשה:**
- **משרד הבריאות:** הקישורים הישירים לקבצים ב-`e.data.gov.il` מחזירים 403 של CloudFront (דף שגיאה של 919 בייט) ללקוח שאינו דפדפן. הדפים נמחקו, ולא נעשה ניסיון לעקוף את החסימה. כל 8 המשאבים נשלפו במלואם דרך ה-API הרשמי של האתר, `https://data.gov.il/api/3/action/datastore_search`, בדפים של 1,000 רשומות. כל משאב שמור בתיקייה `datastore-<resource id>` עם התשובות הגולמיות (`page-NNN.json`) וקובץ מאוחד (`combined.json`). מספרי הרשומות: מצרכים 4,624, מתכונים 8,324, יחידות מידה 108, משקל ליחידה למצרך 19,024, וקובצי המבנה 84 / 8 / 2 / 3. השדה `_id` הוא מספור של ה-API ולא חלק מהנתונים.
- **USDA Foundation Foods:** קובץ ה-CSV של מהדורה 2026-10-29 (‏1,127,612 בייט) **לא מכיל** את `food.csv`, ‏`food_nutrient.csv` ו-`food_portion.csv`, רק 15 טבלאות עזר. שרת USDA מדווח כרגע על קובץ CSV של 4,209,875 בייט שעודכן ב-19.11.2026, אבל זה לא מה שהתקבל בהורדה. לכן נלקח קובץ ה-JSON של אותה מהדורה (`FoodData_Central_foundation_food_json_2026-10-29.zip`, ‏696,866 בייט): 424 מאכלים, כולל רכיבים ומידות.

| קובץ | SHA-256 |
|---|---|
| `moh/2022-10-26/datastore-c3cb0630-0650-46c1-a068-82d575c094b2/combined.json` (מצרכים ומתכונים) | `9f98721b9536c49068c0b68838d09c52880c648f1744a5f6449db81cff0369b3` |
| `moh/2022-10-26/datastore-5c726506-5c1e-43a7-94f7-24845dbde9c3/combined.json` (רכיבי מתכונים) | `20b068a04f3f50f6ebc17b4cf528f1479746274eaca964c405cdb1ce59f5b8c9` |
| `moh/2022-10-26/datastore-98fb46fe-e8de-4067-94d2-b0a8ea4269da/combined.json` (יחידות מידה) | `97d8fa1af18a1beded20e8c09fe9578d5c30dcadcf34fecd312bdcf3baba3c64` |
| `moh/2022-10-26/datastore-755d28c0-75f7-40e1-9c8c-ecdd106f9b2d/combined.json` (משקל ליחידה למצרך) | `4d42fa3484507b64c35d22d542781bba38cb54221763e5e3b97a2da0f054023b` |
| `moh/2022-10-26/datastore-b9125bf7-cf1b-4faa-bf5c-43aa04fe4210/combined.json` (מבנה קובץ מצרכים) | `a286fcee2be87a6e05f23d61b90a63ae10b30cba0400fa6e34c19239fd718b85` |
| `moh/2022-10-26/datastore-22612122-51ef-4b0d-81ba-b4c7a8720fda/combined.json` (מבנה קובץ מתכונים) | `07e3a36b890c679afa0905878bf3768e3b2479e4e23bfa588058df0860a1b807` |
| `moh/2022-10-26/datastore-2c78a1d6-a949-47a5-934e-bfe4a0fbb665/combined.json` (מבנה יחידות מידה) | `186f96514cae395d767135df2dc3b3f3ba2b86b85bfc920be927163ceb380e27` |
| `moh/2022-10-26/datastore-7b9e9ae3-1082-460e-a3e8-3d0ff2eb5dc6/combined.json` (מבנה יחידות מידה למצרכים) | `532d2e6f359b2bb555c2af0e43b9560b5dc0cdbd1533b2a5c6c1501ffe374dc7` |
| `moh/2022-10-26/package_show.json` (מטא-דאטה) | `a596f291395ebcc3d8ae58de06e13e7f2eb173ba11f74f6d4fef5d5cfbb4b3d8` |
| `usda/foundation-2026-10-29/json-zip/FoodData_Central_foundation_food_json_2026-10-29.zip` | `dd414cc9f1a132626bad354ef6655972c78b44aff14f16114dc899708663c579` |
| `usda/foundation-2026-10-29/zip/FoodData_Central_foundation_food_csv_2026-10-29.zip` (חסר, לא בשימוש) | `e396b1ffc3ea05d1bdccbcddbfd2a4fcb42f64d37fabdacdd9c35158c4ced817` |
| `usda/sr-legacy-2018-04/zip/FoodData_Central_sr_legacy_food_csv_2018-04.zip` | `b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0` |
| `usda/fndds-2024-10-31/zip/FoodData_Central_survey_food_json_2024-10-31.zip` | `dfb06ae7ddc397ccd570b91c14b75438ab2ba39f64f22d321f61d4a52a77f3eb` |
| `usda/docs/foundation-doc/Foundation_Foods_Documentation_Apr2024.pdf` | `681f99fab683c559f379ee96df670d4c738d7ea79abe0ca6a5ca0e8cdabbc531` |
| `usda/docs/sr-legacy-doc/SR-Legacy_Doc.pdf` | `fdc33442adb5707d448676e92b54f9adeaad63b6df267b683b5fe728307391cf` |
| `bls/4.0/zip/BLS_4_0_2025_DE.zip` | `12b7a6ba62807ec9b301eb276f897dc85f99b2292311618dec3749a12d984c91` |
| `bls/4.0/doc/BLS_4_0_Dokumentation_DE.pdf` | `b3ebfc7173c91bba3df91a05262f060f13aa73ec2da8ea4edd5330f7f0bf58a7` |
| `bls/4.0/erratum/Erratum_BLS_4_0_DE.pdf` | `ae021760436f1b6af09fd1df46e93b64d94e415f0a3b665e1d901cdee4ddd8c3` |
| `bls/4.0/code-mapping/BLS_3_02_4_0_Code_Mapping_DE_EN.xlsx` | `d6ff6b750acb8d2e19d78729e400660795e462c827c6825bdb5b757109c85f85` |
| `cofid/2021/dataset/CoFID_2021.xlsx` | `436e9445ef2adb2a75f3d7edd51302de3adad25385f9795fc94ba58bd030e97d` |
| `cofid/2021/user-guide/CoFID_2021_user_guide.pdf` | `cbac83af403531f1db260a15de058ceca1c1bae6707a8748ee3788fee7f945ec` |
| `cnf/2026/zip/cnf_fcen_all-files-data_2026.zip` | `f5faad8977ee6bbdd9d69c8649077cacd87d8658ad200509a4047db1e29edcdd` |
| `cnf/2026/users-guide/canadian-nutrient-file_users-guide_2026.pdf` | `130c46704061606ce06c786a896cb082a0292284586906489d0de2ff88131afd` |
| `afcd/release-3/food-details/AFCD_Release_3_-_Food_Details.xlsx` | `69aa096c45cb0699db60a9c544442312e9ff09af587b99c42dc78bc26f689629` |
| `afcd/release-3/nutrient-profiles/AFCD_Release_3_-_Nutrient_profiles.xlsx` | `14cb3e73dbf58987b440e6299624c0fefd7a4e61591fc1f753995d9534e0efc9` |
| `afcd/release-3/recipes/AFCD_Release_3_-_Recipes.xlsx` | `81925cd790b4d914e9016fe71e273e4b5823cbcea7d6aafc277ebbc160e762ef` |
| `afcd/release-3/nutrient-details/AFCD_Release_3_-_Nutrient_details.xlsx` | `7c455129a90e65d29840ecd188fa223cca8bdf0729b21efebc286884d69fafaa` |
| `afcd/release-3/food-group-information/AFCD_Release_3_-_Food_group_information.xlsx` | `e2d0507394ce5c2abe1f186d36058affa6d532c0d50ea18cf98908e368e17e90` |
| `afcd/release-3/about/AFCD_Release_3_About.pdf` | `4bab2ee27256e0f4976038c912697a35e55edd0387759c05d551baf621e1a78a` |

**טוענים** (`server/scripts/food-import/`, ללא תלות חדשה): `lib/csv.js`, ‏`lib/xlsx.js` (קורא ZIP ו-XML מינימלי, עם `zlib` של Node), ‏`lib/row.js` (מבנה השורה האחיד ומוסכמת הפחמימות), ‏`lib/sources.js` (נתיב המקורות, ניתן לשינוי ב-`FOOD_SOURCES_DIR`), ו-`load-<מקור>.js` לכל מקור. הטסטים רצים ב-`cd server && node --test "scripts/food-import/**/*.test.js"` (ב-29.11.2026: ‏60 עברו; בלי קבצי המקור: 6 עברו ו-54 דילגו). כשקבצי המקור לא קיימים, הטסטים מדלגים על עצמם, ולכן הם לא חלק מ-`npm test` ולא נשברים ב-Render.

## 9. החלטות המשתמש (משימה 1)

נענו ב-29.11.2026.

| סעיף | שאלה | תשובה |
|---|---|---|
| א | ייבוא המאגר הישראלי | **לייבא את כל מה שיש בו** (מצרכים, מתכונים, יחידות מידה). המשתמש ביקש "אל תציין בשום מקום שלקחת משם, אולי רק במדיניות פרטיות או מה שחייב". הרישיון מחייב לציין את המקור, ולכן מספיק ייחוס אחד, במקום אחד בלבד (סעיף ב). בממשק אין שום אזכור אחר: אין "מקור: משרד הבריאות" ליד מאכל או בחיפוש. ההצעה במשימה 14 לשורת מקור במסך הכמות **בוטלה**. השדות `source` ו-`confidence` נשארים פנימיים, בנתונים וב-API, כדי לשמור על הכלל "אין ערך בלי מקור", ולא מוצגים. |
| ב | נוסח הייחוס ומיקומו | **בתוך קטגוריית ההגדרות "פרטיות ונתונים"**: בלוק אחד שכולל את כל המקורות (משרד הבריאות, USDA, ‏BLS, ‏CoFID, ואם ישמשו גם CNF ו-AFCD), בעברית ובאנגלית, עם קישורים לרישיונות. לא נוסף בשום מקום אחר. הנוסח בסעיף 8 יוצג למשתמש שוב לפני העריכה (משימה 16). |
| ג | מוצרים ממותגים | **אפשרות 1: רק תוויות יצרן שמוזנות ידנית**, עם תאריך. "אני רוצה שהכול יהיה ידוע מראש": אין שום בדיקה חיה, ולא Open Food Facts. מותג בלי תווית רשמית מסומן `unverified`. `lookupBarcode` נשאר לא מחובר. |
| ד | המנוע נשאר מבוסס כללים, בלי AI | **כן, בלי AI** ובלי שירות חיצוני בזמן ריצה. |

**מה זה אומר על המקורות:** כולם אושרו לייבוא: משרד הבריאות, USDA (Foundation, ‏SR Legacy, ‏FNDDS), ‏BLS 4.0 ו-CoFID 2021, ולהצלבה גם CNF 2026 ו-AFCD R3, שהרישיונות שלהם אומתו. CIQUAL ו-Fineli לא בשימוש. Open Food Facts ו-USDA Branded לא יורדים.
