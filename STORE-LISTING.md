# Areto · Google Play Store Listing

מקור האמת לטקסטים של המדף בחנות. העתק מכאן ל-Play Console.

---

## עברית (iw-IL — שפת ברירת מחדל)

### שם האפליקציה (עד 30 תווים)

```
Areto - כושר ותזונה
```

### תיאור קצר (עד 80 תווים)

```
אימונים מותאמים אישית, תזונה מדויקת ומעקב התקדמות — בדרך לתוצאות אמיתיות
```

### תיאור ארוך (עד 4,000 תווים)

```
Areto היא אפליקציית הכושר והתזונה שמלווה אותך מהיעד הראשון ועד התוצאה.

אחרי אונבורדינג קצר שמכיר אותך — מטרה, רמת כושר, העדפות תזונה — Areto בונה לך תוכנית מותאמת אישית ועוזרת לך לעקוב אחריה יום-יום.

תזונה חכמה
תפריט יומי מותאם ליעד שלך — ירידה במשקל, עלייה במסה או שמירה. מעקב קלוריות ומאקרו פשוט ומהיר, ורישום ארוחות בכמה הקשות.

אימונים שמתקדמים איתך
תוכניות אימון לפי רמה ויעד, עם פיצול לפלג גוף עליון ותחתון ומעקב אחר התקדמות והעמסה הדרגתית.

מעקב והתקדמות
גרף התקדמות לעבר היעד, מעקב משקל, שינה ו-BMI, ותובנות שמראות לך מה עובד.

מוטיבציה שנשארת
מערכת נקודות ורצף ימים, יעדים יומיים שמחזיקים אותך במסלול, והתראות בזמנים שמתאימים לך.

בין אם אתה מתחיל את המסע או מחפש לדייק את התוצאות — Areto נותן לך מבנה, מעקב ומוטיבציה, בעברית מלאה ובממשק נקי ופשוט.

אימונים מותאמים אישית, תזונה מדויקת ומעקב אחר ההתקדמות שלך — בדרך לתוצאות אמיתיות.
```

---

## English (en-US — שפה נוספת)

### App name (max 30 chars)

```
Areto: Fitness & Nutrition
```

### Short description (max 80 chars)

```
Nutrition, workouts & smart progress tracking — personalized, all in one
```

### Full description (max 4,000 chars)

```
Areto is the fitness and nutrition app that guides you from your first goal all the way to results.

After a short onboarding that gets to know you — your goal, fitness level, and food preferences — Areto builds a personalized plan and helps you stick to it, day by day.

Smart nutrition
A daily menu tailored to your goal — lose weight, build muscle, or maintain. Simple, fast calorie and macro tracking, and meal logging in just a few taps.

Workouts that progress with you
Training plans by level and goal, with an upper/lower body split and tracking for progressive overload.

Track your progress
A progress graph toward your goal, plus weight, sleep, and BMI tracking, and insights that show you what's working.

Motivation that sticks
XP points and daily streaks, daily goals that keep you on track, and reminders at the times that fit you.

Whether you're just starting out or fine-tuning your results, Areto gives you the structure, tracking, and motivation you need — in a clean, simple interface.
```

---

## נכסים גרפיים — מוכנים בתיקיית `play-assets/`

| נכס | דרישה | קובץ |
| --- | --- | --- |
| אייקון אפליקציה | 512×512 PNG | ✅ `play-assets/icon-512.png` |
| Feature graphic | 1024×500 PNG | ✅ `play-assets/feature-graphic.png` |
| צילומי מסך (7 לכל שפה, 2–8 מותר) | 1080×1920 | ✅ PASS 2026-11-26: 7 בעברית (`iw-IL`) ו-7 ב-`en-US` מ-`play-assets/screenshots/{he,en}/01…07-*.png` (הסקריפט: `make-store-screenshots-2026.mjs`) הועלו לצילומי הטלפון ברישום הראשי, הישנים הוסרו, והשינוי **נשלח לבדיקה** (הבדיקות המהירות עברו; תוצאת הבדיקה הראשית עדיין לא ידועה). בטאבלטים, Chromebook, Android XR ומתקפלים אין צילומים |
| פוליסת פרטיות | URL ציבורי | ⬜ לפרסם — הקובץ מוכן: `client/public/privacy.html` |

**פוליסת פרטיות:** הקובץ `client/public/privacy.html` עצמאי (עברית+אנגלית).
לפי ה-runbook, להעלות ל-`https://app.digtal-c.co.il/privacy.html` ולהשתמש ב-URL הזה.

**הערה (נובמבר 2026):** אין שימוש ב-AI באפליקציה. הקריאה ל-Gemini והמגבלה לכל
משתמש (`aiBudget`) הוסרו מהשרת, והפוליסה ותנאי השימוש בפנים תואמים לזה.
בשאלון Data Safety של גוגל אין להצהיר על שיתוף נתוני ארוחות עם צד שלישי.
