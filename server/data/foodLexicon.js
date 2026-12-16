// Words of free-text meals that are NOT food (task 11): data, read by utils/foodText.js.
// A word listed here is never reported as "not understood" (also with a Hebrew prefix: ו ב ה ל מ ש),
// and is never taken for a food, not even by the spelling correction.
//
// Add words here, never in code. Food names and their nicknames belong in data/foods/curated.json.
module.exports = {
  // eating and drinking, in every form people write
  verbs: [
    'אכלתי', 'אכלנו', 'אכלת', 'אכל', 'אכלה', 'אכלו', 'אוכל', 'אוכלת', 'אוכלים', 'אוכלות', 'לאכול', 'אכילה',
    'שתיתי', 'שתינו', 'שתית', 'שתה', 'שתתה', 'שותה', 'שותים', 'לשתות',
    'נשנשתי', 'נישנשתי', 'נשנשנו', 'נשנוש', 'טרפתי', 'טחנתי', 'דפקתי', 'זללתי', 'חיסלתי', 'גמרתי', 'סיימתי',
    'לקחתי', 'הכנתי', 'הכנו', 'הזמנתי', 'הזמנו', 'קניתי', 'בישלתי', 'אפיתי', 'טיגנתי', 'חיממתי', 'טעמתי',
    'ate', 'eat', 'eating', 'eaten', 'had', 'have', 'having', 'grabbed', 'grab', 'drank', 'drink', 'drinking',
    'snacked', 'ordered', 'made', 'cooked', 'got', 'took', 'tried', 'finished',
  ],
  // when
  time: [
    'בוקר', 'בבוקר', 'צהריים', 'בצהריים', 'צהרים', 'בצהרים', 'אחהצ', 'ערב', 'בערב', 'לילה', 'בלילה', 'היום', 'אתמול',
    'עכשיו', 'אחר', 'כך', 'ואז', 'אז', 'אחרי', 'לפני', 'ארוחת', 'ארוחה', 'ארוחות', 'במהלך', 'כל', 'פעם', 'פעמיים',
    'breakfast', 'lunch', 'dinner', 'supper', 'brunch', 'morning', 'noon', 'afternoon', 'evening', 'night', 'tonight',
    'today', 'yesterday', 'then', 'later', 'after', 'before', 'meal', 'snack',
  ],
  // where and with whom
  places: [
    'אצל', 'אמא', 'אבא', 'סבתא', 'סבא', 'בבית', 'בית', 'בעבודה', 'עבודה', 'חברים', 'חבר', 'חברה', 'במסעדה', 'מסעדה',
    'בחוץ', 'שלי', 'שלנו', 'שלו', 'שלה', 'בקפיטריה', 'בצבא', 'בבסיס', 'במשרד', 'בדרך', 'מול', 'הטלוויזיה', 'ים', 'לים', 'בים', 'הים', 'טלוויזיה',
    'my', 'mom', 'dad', 'home', 'work', 'friends', 'friend', 'restaurant', 'office', 'at', 'out',
  ],
  // between foods
  connectors: ['ו', 'עם', 'וגם', 'גם', 'ועוד', 'עוד', 'פלוס', 'וכן', 'and', 'n', 'w', 'with', 'plus', 'also', 'or', 'או'],
  // words that carry nothing
  fillers: [
    'כאילו', 'בערך', 'איזה', 'איזו', 'סתם', 'ממש', 'יש', 'לי', 'לנו', 'היה', 'היו', 'זה', 'זאת', 'את', 'של', 'אני', 'אנחנו',
    'הוא', 'היא', 'משהו', 'קצרה', 'מהיר', 'מהירה', 'טעים', 'טעימה', 'מעולה', 'רגיל', 'רגילה', 'לא', 'כן', 'רק', 'אבל', 'אלא',
    'like', 'about', 'kinda', 'kind', 'sort', 'just', 'around', 'approximately', 'maybe', 'i', 'we', 'a', 'an', 'the', 'to',
    'for', 'in', 'on', 'of', 'some', 'only', 'but', 'so', 'it', 'was', 'were', 'is', 'my',
  ],
  // Everyday words that are not food. This is the "dictionary" of the spelling correction (task 12): a word listed
  // here is never corrected into a food ("סלון" is not "סלמון", "כביש" is not "כבש", "חשבון" is not "חלבון").
  commonWords: `אתה הוא היא הם הן זאת יום ימים לילה לילות שבוע חודש שנה שעה שעות דקה דקות רגע זמן בית חדר מטבח סלון מקלחת
    שירותים מרפסת שולחן כיסא כיסאות מיטה דלת חלון קיר רצפה תקרה מנורה מחשב טלפון מסך מקלדת עכבר ספר ספרים מחברת עט עיפרון
    תיק ארנק מפתח מפתחות מכונית אוטו אוטובוס רכבת אופניים כביש רחוב עיר כפר שכונה פארק חוף עבודה משרד בוס מנהל פגישה מייל
    הודעה שיחה חבר חברה משפחה ילד ילדה ילדים אח אחות דוד דודה כלב חתול ציפור עץ פרח דשא שמש ירח כוכב גשם רוח שלג ענן קר חם
    טוב רע יפה מכוער ארוך קצר מהר לאט הלכתי רצתי ישנתי קמתי התקלחתי עבדתי למדתי קראתי כתבתי ראיתי שמעתי דיברתי חשבתי
    הרגשתי עייף עייפה שמח שמחה עצוב עצובה כועס רגוע לחוץ חולה חולים בריא אימון אימונים ריצה הליכה שחייה יוגה כושר משקל
    שריר גב רגל רגליים יד ידיים ראש בטן כאב תרופה רופא מרפאה ספר מורה תלמיד שיעור מבחן ציון כסף חשבון קנייה קניות מתנה חג
    שבת חופשה טיול מוזיקה שיר סרט משחק כדורגל כדורסל טלוויזיה חדשות פוליטיקה אוויר מזג ארוך קשה קל חדש ישן עכשיו מחר אתמול
    תמיד אף פעם כבר עוד הרבה מעט יותר פחות מאוד כמעט בדיוק אולי בטח נכון לא כן תודה בבקשה סליחה שלום להתראות בוקר ערב
    לילה טוב מה מי איפה מתי למה איך כמה הכל כלום משהו מישהו שום דבר כל אחד אחרי לפני בזמן בגלל אבל או גם רק אפילו
    הלך בא באה הגיע יצא נכנס עלה ירד נסע טס קנה מכר נתן לקח שם הביא שלח קיבל עזר ניסה רצה צריך יכול חייב אוהב שונא
    יודע מבין זוכר שוכח מחכה מתחיל נגמר עובד לומד משחק רץ הולך יושב עומד שוכב ישן מתעורר מתקלח מתלבש לבוש בגדים חולצה
    מכנסיים נעליים כובע מעיל שמלה חצאית גרביים משקפיים שעון טבעת ים אגם נהר הר גבעה מדבר יער שדה גן חנות קניון בנק דואר
    בית חולים מסעדה בית קפה תחנה שדה תעופה מלון דירה קומה מעלית מדרגות חניה רמזור כיכר גשר מנהרה שער גדר צבע אדום כחול
    ירוק צהוב שחור לבן כתום סגול ורוד אפור חום מספר אחד שתיים שלוש ראשון שני שלישי רביעי חמישי שישי
    run walk work sleep slept tired happy sad gym class meeting email phone today tomorrow week month year house room table chair
    car bus train road street city park beach water office friend family dog cat tree flower sun rain cold hot good bad long short`
    .split(/\s+/).filter(Boolean),
  // Real words the spelling correction must leave alone, because they sit one or two letters from a food
  // ("ממולאים" is not "מולים"). Unlike commonWords they are still reported as not understood, so a meal that
  // has them says what was not counted.
  neverCorrected: ['ממולא', 'ממולאה', 'ממולאת', 'ממולאים', 'ממולאות'],
  // ways of cooking and states that are not a food (a state word chooses the food's version, see foodText.js)
  states: [
    'מטוגן', 'מטוגנת', 'מטוגנים', 'מטוגנות', 'בשמן', 'בשמן עמוק', 'צלוי', 'צלויה', 'אפוי', 'אפויה', 'מבושל', 'מבושלת',
    'יבש', 'יבשה', 'יבשים', 'מאודה', 'בתנור', 'בגריל', 'על האש', 'fried', 'deep', 'baked', 'grilled', 'roasted', 'boiled',
    'steamed', 'cooked', 'raw', 'dry',
  ],
  // sizes: multiply the serving (the source's own small / large measure is used when there is one)
  sizes: {
    קטן: 'small', קטנה: 'small', קטנים: 'small', קטנות: 'small', small: 'small', mini: 'small', מיני: 'small',
    בינוני: 'medium', בינונית: 'medium', medium: 'medium',
    גדול: 'large', גדולה: 'large', גדולים: 'large', גדולות: 'large', large: 'large', big: 'large',
    ענק: 'huge', ענקית: 'huge', ענקיים: 'huge', huge: 'huge', xl: 'huge', xxl: 'huge', כפול: 'double', כפולה: 'double', double: 'double',
  },
  sizeFactor: { small: 0.75, medium: 1, large: 1.3, huge: 1.75, double: 2 }, // used only when the source has no such size
  // amounts in words (fractions and counts are in foodText.js NUMBER_WORDS)
  amounts: {
    קצת: 'little', מעט: 'little', little: 'little', bit: 'little', touch: 'little',
    הרבה: 'lot', lots: 'lot', lot: 'lot', plenty: 'lot',
    כמה: 'few', few: 'few', several: 'few',
  },
  amountFactor: { little: 0.5, lot: 2 }, // of the serving; "כמה" = 4 pieces, or a serving when the food has no piece weight
  fewPieces: 4,
  // Negation that cancels what follows ("לא אכלתי לחם"), until one of `negationEnds` ("רק סלט").
  negationVerbs: ['אכלתי', 'שתיתי', 'אכלנו', 'שתינו', 'נגעתי', 'לקחתי', 'הכנתי', 'didnt', 'dont', 'never', 'havent', 'didn'],
  negationEnds: ['רק', 'אלא', 'אבל', 'only', 'just', 'but'],
  // "קפה בלי חלב וסוכר": a negation goes on to the next food joined by ו only when that food is one of these
  // add-ons ("בלי סוכר ועוגה" still counts the cake).
  negationSpreadIds: ['areto:sugar', 'areto:brown-sugar', 'areto:milk', 'areto:milk-1-pct', 'areto:milk-3-pct', 'areto:heavy-cream',
    'areto:butter', 'areto:olive-oil', 'areto:canola-oil', 'areto:honey', 'areto:mayo', 'areto:ketchup', 'areto:mustard',
    'areto:tahini', 'areto:lemon', 'areto:cheese', 'areto:yellow-cheese', 'areto:onion', 'areto:tomato', 'areto:cucumber',
    'areto:sour-cream', 'areto:cream-cheese', 'areto:jam', 'areto:date-syrup', 'areto:maple-syrup', 'areto:soy-sauce'],
  // "קפה עם חלב": milk with no amount, written after a hot drink, is a dash in the cup (an assumption: no source
  // publishes "milk added to coffee"), not a glass of milk.
  milkInDrink: {
    drinks: ['areto:black-coffee', 'areto:tea', 'areto:black-tea', 'areto:green-tea', 'areto:espresso', 'areto:americano'],
    milks: ['areto:milk', 'areto:milk-1-pct', 'areto:milk-3-pct', 'areto:soy-milk', 'areto:almond-milk', 'areto:oat-milk'],
    grams: 30,
  },
  // "חזה עוף מטוגן" when the food has no fried version: oil is added, 10% of the food's weight, assumed.
  fryingOil: { id: 'areto:canola-oil', share: 0.1 },
  // Sayings that name a food but are not about eating it. Matched on the normalised text; the words are removed.
  idioms: [
    'כמו חזיר', 'כמו סוס', 'כמו פיל', 'כמו ציפור', 'היה עוגה', 'זה עוגה', 'את הלב', 'את הראש', 'הכוס תה שלי', 'כוס התה שלי',
    'אכלו לי', 'מלח הארץ', 'piece of cake', 'cup of tea', 'like a pig', 'like a horse',
    'spill the beans', 'couch potato', 'big cheese', 'baking soda', 'cookies and cream',
  ],
};
