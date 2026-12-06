# טיוטה: תוספת למדיניות הפרטיות עבור משתמשים באירופה

**מצב: טיוטה, 3.12.2026. לא פורסמה, ולא מפרסמים אותה לפני שסעיפים 1 ו-2 למטה הושלמו.**
זו לא חוות דעת משפטית. לפני פרסום באירופה עורך דין צריך לעבור עליה.

הטקסט בסעיפים 3 ו-4 כתוב לפי מה שהאפליקציה עושה בקוד, **חוץ משלושה דברים שעוד לא קיימים:** ההסכמה הנפרדת, ביטול ההסכמה בהגדרות וגיל 16. מה שמופיע ב-`[סוגריים]` צריך להשלים.

---

## 1. מה צריך להשלים (רק הבעלים יודע)

| # | מה חסר | למה |
|---|---|---|
| 1 | שם מלא או שם העסק, וכתובת | GDPR סעיף 13(1)(א): מי אחראי למידע ואיך פונים אליו |
| 2 | נציג באיחוד האירופי: שם וכתובת, או אישור מעורך דין שאין צורך | סעיף 27. יש פטור רק לעיבוד מזדמן. באפליקציה שנשמרים בה נתוני גוף באופן קבוע, כנראה קשה להסתמך עליו |
| 3 | אזור השרת ב-Render | ב-`render.yaml` כתוב Frankfurt, אבל לא אומת שהשרת הפעיל (`bodysync-api-admm`) רץ שם. בודקים ב-Render, בדף השירות |
| 4 | כמה זמן נשמר היומן ב-Render | לפי התיעוד שלהם: 7 ימים בתוכנית Hobby. לאשר איזו תוכנית פעילה |
| 5 | בריטניה: כן או לא | יש שם חוק נפרד (UK GDPR), וייתכן שצריך נציג נוסף. אפשר להשאיר אותה מחוץ לרשימת המדינות בהתחלה |

## 2. מה צריך לשנות באפליקציה לפני שהטקסט נכון

1. **הסכמה נפרדת לנתוני גוף.** היום יש תיבת סימון אחת לתנאי השימוש ולמדיניות הפרטיות יחד. צריך תיבה נפרדת, לא מסומנת מראש, בערך כך:
   - "אני מסכים/ה ש-Areto תשמור ותעבד את נתוני הגוף שלי (משקל, אחוז שומן, מדידות, תזונה, שינה ואימונים) כדי לבנות לי תוכנית. אפשר לבטל בכל רגע."
   - "I agree that Areto stores and processes my body data (weight, body fat, measurements, food, sleep and workouts) to build my plan. I can withdraw at any time."
2. **תיעוד ההסכמה בשרת.** היום הסימון נבדק רק במכשיר ולא נשמר. צריך לשמור תאריך וגרסת נוסח (סעיף 7(1)), ולהוסיף אותם לייצוא הנתונים.
3. **הרשמה עם Google ממסך ההתחברות.** המסך הזה יכול ליצור חשבון חדש בלי תיבת ההסכמה. צריך לבקש אותה גם שם.
4. **משתמשים קיימים.** צריך לבקש מהם הסכמה פעם אחת אחרי העדכון, בלי לחסום להם את הייצוא ואת מחיקת החשבון.
5. **ביטול הסכמה בהגדרות.** הביטול צריך להיות קל כמו ההסכמה (סעיף 7(3)). להחליט מה קורה אחריו. הצעה: מסך שמסביר שבלי הנתונים אין תוכנית, עם כפתורי ייצוא ומחיקה.
6. **גיל.** היום המינימום הוא 13. לפי סעיף 8 ברירת המחדל באירופה היא 16, וכל מדינה יכולה להוריד עד 13. הפתרון הפשוט הוא 16 ומעלה למשתמשים באירופה. צריך להחליט איך מזהים אותם, או להעלות את הגיל לכולם.
7. **גופנים של Google.** האפליקציה טוענת גופנים מ-Google, ולכן Google מקבלת את כתובת ה-IP עוד לפני ההסכמה. מומלץ לצרף את הגופנים לאפליקציה עצמה ולמחוק את השורה עליהם מהמדיניות.
8. **תיקון קטן בסעיף 1 של המדיניות הקיימת:** הציוד שהמשתמש בחר והחלפות התרגילים נשמרים בחשבון ולא מוזכרים שם.

הטקסט צריך להיכנס לשני המקומות, באותו נוסח: `client/public/privacy.html` ו-`client/src/components/LegalModal.jsx`. אחר כך לבדוק שטופס Data Safety ב-Play תואם, ולעדכן את `docs/data-inventory.md`.

מסמכים שהבעלים צריך להכין ולא מתפרסמים: רישום פעולות עיבוד (סעיף 30), ובדיקה עם עורך דין אם נדרשת הערכת השפעה על הפרטיות (סעיף 35).

---

## 3. נוסח בעברית

### 10. משתמשים באזור הכלכלי האירופי

הסעיף הזה חל עליך אם אתה נמצא באיחוד האירופי, באיסלנד, בליכטנשטיין או בנורווגיה. הוא מוסיף על שאר המדיניות.

**מי אחראי למידע שלך**
[שם מלא או שם העסק], [כתובת], ישראל. אימייל: bodysync11@gmail.com.
הנציג שלנו באיחוד האירופי: [שם, כתובת ואימייל].

**על איזה בסיס חוקי אנחנו משתמשים במידע**
- **נתוני חשבון ופרופיל** (אימייל, שם, מטרות, ציוד, אזור זמן): כדי לספק לך את השירות שביקשת (סעיף 6(1)(ב) ל-GDPR).
- **נתוני גוף** (משקל, אחוז שומן, מדידות, ארוחות, שינה ואימונים): רק בהסכמתך המפורשת, כי הם עשויים להיחשב מידע על בריאות (סעיפים 6(1)(א) ו-9(2)(א)).
- **יומן אבטחה ומניעת ניסיונות פריצה:** האינטרס הלגיטימי שלנו להגן על החשבונות ועל השירות (סעיף 6(1)(ו)).

**ביטול ההסכמה**
אפשר לבטל את ההסכמה בכל רגע במסך ההגדרות, תחת "פרטיות ונתונים", או באימייל אלינו. הביטול לא משפיע על שימוש שנעשה לפניו. בלי נתוני גוף לא נוכל לחשב לך תוכנית.

**האם חייבים למסור את המידע**
אין חובה בחוק למסור לנו מידע. בלי אימייל אי אפשר לפתוח חשבון, ובלי גיל, מין, גובה ומשקל אי אפשר לחשב יעדים. אחוז שומן ועיר הם רשות.

**כמה זמן המידע נשמר**
- נתוני החשבון, הפרופיל והתיעוד: כל עוד החשבון קיים, או עד שתמחק אותם.
- מוני ניסיונות התחברות: עד 24 שעות.
- יומן האבטחה: עד [7] ימים, גם אם החשבון נמחק בינתיים.
- הודעות עם קוד לאיפוס סיסמה: עד 30 יום אצל ספק המייל Resend.

**היכן המידע נמצא**
- מסד הנתונים נמצא בשוודיה (MongoDB Atlas), והשרת ב[פרנקפורט, גרמניה] (Render).
- אנחנו פועלים מישראל. הנציבות האירופית הכירה בישראל כמדינה עם הגנה מספקת על מידע אישי.
- קוד איפוס הסיסמה נשלח דרך Resend, ששומרת מידע בארצות הברית. ההעברה מוגנת בסעיפים חוזיים סטנדרטיים של האיחוד האירופי, ו-Resend מצהירה שהיא עומדת במסגרת הפרטיות EU-US Data Privacy Framework.
- חלק מהספקים הם חברות אמריקאיות, וייתכן שתהיה להן גישה למידע מארצות הברית לצורך תמיכה ותפעול, בכפוף להגנות דומות. אפשר לבקש מאיתנו פרטים על ההגנות האלה.

**הזכויות שלך**
- לקבל עותק של המידע ולהעביר אותו לשירות אחר: "ייצוא נתונים" בהגדרות מוריד קובץ JSON.
- לתקן מידע שגוי: במסך ההגדרות.
- למחוק את המידע: "איפוס נתונים" או "מחיקת חשבון".
- לבקש להגביל את השימוש במידע, או להתנגד לשימוש שמבוסס על אינטרס לגיטימי: באימייל אלינו.

נענה תוך חודש. ייתכן שנבקש לוודא שהבקשה הגיעה מבעל החשבון.

**זכות להתלונן**
אפשר להגיש תלונה לרשות להגנת הפרטיות במדינה שבה אתה גר או עובד, או שבה לדעתך קרתה ההפרה. [רשימת הרשויות באירופה](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en).

**חישובים אוטומטיים**
יעדי הקלוריות, התפריט ותוכנית האימונים מחושבים אוטומטית לפי הנתונים שהזנת ונוסחאות קבועות. אין להם השפעה משפטית עליך, ואפשר לשנות את הנתונים בכל רגע.

**גיל**
באזור הכלכלי האירופי השירות מיועד לבני 16 ומעלה.

---

## 4. English text

### 10. Users in the European Economic Area

This section applies to you if you are in the European Union, Iceland, Liechtenstein or Norway. It adds to the rest of this policy.

**Who is responsible for your data**
[Full name or business name], [address], Israel. Email: bodysync11@gmail.com.
Our representative in the European Union: [name, address and email].

**Our legal basis for using your data**
- **Account and profile data** (email, name, goals, equipment, time zone): to provide the service you asked for (GDPR Article 6(1)(b)).
- **Body data** (weight, body fat, measurements, meals, sleep and workouts): only with your explicit consent, because it may count as data about your health (Articles 6(1)(a) and 9(2)(a)).
- **Security log and protection against break-in attempts:** our legitimate interest in protecting accounts and the service (Article 6(1)(f)).

**Withdrawing consent**
You can withdraw your consent at any time in Settings, under "Privacy & data", or by emailing us. This does not affect how your data was used before you withdrew. Without body data we cannot calculate a plan for you.

**Do you have to give us this data?**
No law requires you to. Without an email address you cannot open an account, and without your age, gender, height and weight we cannot calculate your targets. Body-fat percentage and city are optional.

**How long we keep it**
- Account, profile and activity data: for as long as your account exists, or until you delete it.
- Sign-in attempt counters: up to 24 hours.
- Security log: up to [7] days, even if the account is deleted in the meantime.
- Password reset emails: up to 30 days at our email provider, Resend.

**Where your data is**
- The database is in Sweden (MongoDB Atlas) and the server is in [Frankfurt, Germany] (Render).
- We operate from Israel. The European Commission has recognised Israel as providing adequate protection for personal data.
- Password reset codes are sent through Resend, which stores data in the United States. The transfer is protected by the EU Standard Contractual Clauses, and Resend states that it complies with the EU-US Data Privacy Framework.
- Some of our providers are US companies and may access data from the United States for support and operations, under similar safeguards. You can ask us for details of these safeguards.

**Your rights**
- Get a copy of your data and move it to another service: "Export data" in Settings downloads a JSON file.
- Correct wrong data: in Settings.
- Delete your data: "Reset all data" or "Delete account".
- Ask us to restrict how we use your data, or object to use based on legitimate interest: by email.

We will reply within one month. We may ask you to confirm that the request came from the account owner.

**Your right to complain**
You can complain to the data protection authority in the country where you live or work, or where you think the breach happened. [List of European authorities](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en).

**Automatic calculations**
Your calorie targets, menu and workout plan are calculated automatically from the data you entered, using fixed formulas. They have no legal effect on you, and you can change your data at any time.

**Age**
In the European Economic Area the service is intended for people aged 16 and over.

---

## 5. על מה זה מבוסס

- GDPR, סעיפים 3, 4, 7, 8, 9, 13, 27, 30, 35 ו-77, נקראו ב-[gdpr-info.eu](https://gdpr-info.eu/art-13-gdpr/) (אתר לא רשמי). סעיפים 6 ו-12 (הבסיס החוקי ומענה תוך חודש) לא נקראו שוב ונכתבו מידע כללי.
- [רשימת המדינות עם הגנה מספקת](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en), כולל ישראל.
- Resend: [אבטחה](https://resend.com/security) (אחסון בארצות הברית, 30 יום), [הסכם עיבוד מידע](https://resend.com/legal/dpa).
- MongoDB: [הסכם עיבוד מידע](https://www.mongodb.com/legal/dpa). Render: [שמירת יומנים](https://render.com/docs/logging).
- **לא אומת:** הסכם עיבוד המידע של Render (הדף לא נטען), מיקום השרתים של Wangus, ומה Google שומרת בטעינת גופנים.
- הקוד: `server/models/User.js`, `server/utils/userData.js`, `server/utils/securityLog.js`, `server/utils/loginGuard.js`, `GET /user/export`, `OnboardingFlow.jsx`, `Login.jsx`.
