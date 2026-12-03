// The free-text corpus (utils/foodText.corpus.json, tasks 9-13): every sentence must be read as written there.
// A sentence marked `known` is a documented failure (with its reason); it must still fail, so a fix is noticed
// and the mark removed. Report: cd server && node scripts/food-corpus-report.js
const test = require('node:test');
const assert = require('node:assert');
const { estimator: foodEstimator } = require('./calculations');
const { FOOD_DB } = require('../data/foods');
const { runCorpus, corpus } = require('./foodTextCorpus');

test('the corpus is big enough, mostly Hebrew, and names only foods that exist', () => {
  assert.ok(corpus.sentences.length >= 200);
  const he = corpus.sentences.filter((s) => /[א-ת]/.test(s.t)).length;
  assert.ok(he / corpus.sentences.length >= 0.75, `only ${he} Hebrew sentences`);
  const ids = new Set(FOOD_DB.map((e) => e.id));
  const unknown = corpus.sentences.filter((s) => !s.known).flatMap((s) => s.f.map((f) => f[0])).filter((id) => !ids.has(id));
  assert.deepStrictEqual([...new Set(unknown)], []);
});

test('every sentence is read as the corpus says (documented failures excepted)', () => {
  const results = runCorpus(foodEstimator.parse);
  const failing = results.filter((r) => !r.known && r.problems.length).map((r) => `${r.t}  →  ${r.problems.join('; ')}`);
  const fixed = results.filter((r) => r.known && !r.problems.length).map((r) => r.t);
  assert.deepStrictEqual(failing, [], `${failing.length} sentences fail`);
  assert.deepStrictEqual(fixed, [], 'these now pass: remove their "known" mark');
});

// 150 everyday Hebrew words that are not food: none may be read as a food (task 12), neither by name, by a
// prefix, nor by the spelling correction.
const NOT_FOOD = `אני אתה את הוא היא אנחנו הם הן זה זאת יום לילה שבוע חודש שנה שעה דקה רגע זמן בית חדר מטבח סלון מקלחת
שולחן כיסא מיטה דלת חלון קיר רצפה תקרה מנורה מחשב טלפון מסך מקלדת עכבר ספר מחברת עט עיפרון תיק ארנק מפתח מכונית
אוטובוס רכבת אופניים כביש רחוב עיר כפר שכונה פארק חוף מים עבודה משרד בוס פגישה מייל הודעה שיחה חבר חברה משפחה ילד
ילדה אבא אמא אח אחות סבא סבתא דוד דודה כלב חתול ציפור עץ פרח דשא שמש ירח כוכב גשם רוח שלג ענן קר חם טוב רע יפה
מכוער גדול קטן ארוך קצר מהר לאט הלכתי רצתי ישנתי קמתי התקלחתי עבדתי למדתי קראתי כתבתי ראיתי שמעתי דיברתי חשבתי
הרגשתי עייף שמח עצוב כועס רגוע לחוץ חולה בריא אימון ריצה הליכה שחייה יוגה כושר משקל שריר גב רגל יד ראש בטן לב
כאב תרופה רופא מרפאה בית־ספר מורה תלמיד שיעור מבחן ציון כסף חשבון קנייה מתנה חג שבת חופשה טיול מוזיקה שיר סרט
משחק כדורגל כדורסל טלוויזיה חדשות פוליטיקה מזג אוויר`.split(/\s+/).filter((w) => w && w !== 'מים');

test('150 everyday words that are not food are never read as a food', () => {
  assert.ok(NOT_FOOD.length >= 150, `only ${NOT_FOOD.length} words`);
  const found = NOT_FOOD.filter((w) => foodEstimator.parse(w).foods.length).map((w) => `${w} → ${foodEstimator.parse(w).foods.map((f) => f.entry.keys[0]).join(', ')}`);
  assert.deepStrictEqual(found, []);
});

test('a 500-character text with many foods is read in under 20 ms', () => {
  const text = '2 ביצים, 2 פרוסות לחם, כף חמאה, עגבנייה, מלפפון, 100 גרם קוטג, כוס חלב, תפוח, בננה, 10 שקדים, כפית דבש, 200 גרם חזה עוף, 150 אורז, סלט ירקות, כף טחינה, פיתה, חומוס 50 גרם, 3 פלאפל, צ׳יפס, קולה, אבטיח 300 גרם, קפה עם חלב, יוגורט עם גרנולה ופירות, שניצל עם פירה, חצי אבוקדו, 2 תמרים, כף חמאת בוטנים, ובערב פסטה ברוטב עגבניות עם גבינה צהובה, כוס מיץ תפוזים, 2 קציצות, קערת מרק עדשים, שקית במבה וחופן אגוזים';
  assert.ok(text.length <= 500 && text.length >= 400, `${text.length} characters`);
  foodEstimator.parse(text); // warm
  const runs = 20; const t0 = process.hrtime.bigint();
  for (let k = 0; k < runs; k++) foodEstimator.parse(text);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / runs;
  assert.ok(ms < 20, `${ms.toFixed(1)} ms per text`);
  assert.ok(foodEstimator.parse(text).foods.length >= 25);
});
