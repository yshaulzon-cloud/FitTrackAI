// The free-text corpus (utils/foodText.corpus.json, tasks 9-13): every sentence must be read as written there.
// A sentence marked `known` is a documented failure (with its reason); it must still fail, so a fix is noticed
// and the mark removed. Report: cd server && node scripts/food-corpus-report.js
const test = require('node:test');
const assert = require('node:assert');
const { estimator: foodEstimator } = require('./calculations');
const { FOOD_DB } = require('../data/foods');
const { runCorpus, corpus, LANG_CORPORA } = require('./foodTextCorpus');
const { NAME_LANGS, SCRIPT } = require('../data/foods/langs');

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

// The ten translated languages (task 2h): a corpus of their own each, at least 60 real sentences (amounts, units,
// negation, several foods, spelling, a whole day, sentences that are not about food), every one read as written.
// The sentences are a first draft written at development time and `reviewed: false` like the names: a native
// speaker's correction is welcome, and a changed sentence must still pass (docs/food-i18n.md).
const SCRIPT_RE = { Han: /\p{Script=Han}/u, Devanagari: /\p{Script=Devanagari}/u, Latin: /[a-z]/i, Arabic: /\p{Script=Arabic}/u, Bengali: /\p{Script=Bengali}/u, Cyrillic: /\p{Script=Cyrillic}/u };
const CATEGORIES = ['numbers', 'units', 'negation', 'list', 'day', 'spelling', 'nonfood', 'verbs', 'fractions', 'vague', 'size'];

for (const lang of NAME_LANGS) {
  test(`corpus ${lang}: 60+ sentences in the language's own script, covering the same cases as the other languages`, () => {
    const c = LANG_CORPORA[lang];
    assert.ok(c, `utils/foodText.corpus.${lang}.json is missing`);
    assert.strictEqual(c.lang, lang);
    assert.ok(c.sentences.length >= 60, `only ${c.sentences.length} sentences`);
    const ids = new Set(FOOD_DB.map((e) => e.id));
    assert.deepStrictEqual([...new Set(c.sentences.flatMap((s) => s.f.map((f) => f[0])).filter((id) => !ids.has(id)))], []);
    for (const k of CATEGORIES) assert.ok(c.sentences.some((s) => s.c === k), `no "${k}" sentence`);
    // most sentences are written in the language's script (a few are one Latin word: "hummus", digits only)
    const own = c.sentences.filter((s) => SCRIPT_RE[SCRIPT[lang]].test(s.t)).length;
    assert.ok(own / c.sentences.length >= 0.9, `only ${own} of ${c.sentences.length} sentences are in ${SCRIPT[lang]}`);
    assert.strictEqual(new Set(c.sentences.map((s) => s.t)).size, c.sentences.length, 'a sentence is written twice');
  });

  test(`corpus ${lang}: every sentence is read as the corpus says`, () => {
    const failing = runCorpus(foodEstimator.parse, LANG_CORPORA[lang]).filter((r) => r.problems.length).map((r) => `${r.t}  →  ${r.problems.join('; ')}`);
    assert.deepStrictEqual(failing, [], `${failing.length} sentences fail`);
  });
}
