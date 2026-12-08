// How many menus fit each calorie target (the ±200 kcal window of getRandomMenu).
// Read-only; writes docs/nutrition-menu-coverage.md.   cd server && node scripts/menu-coverage.js
const fs = require('fs');
const path = require('path');
const { mealPlans } = require('../data/mealPlans');

const OUT = path.join(__dirname, '..', '..', 'docs', 'nutrition-menu-coverage.md');
const WINDOW = 200;
const totals = Object.values(mealPlans).flat().map((p) => p.meals.reduce((a, m) => a + m.calories, 0));
const n = (x) => x.toLocaleString('en-US');

const L = [];
L.push('# כיסוי תפריטים לפי יעד קלוריות');
L.push('');
L.push(`נוצר על ידי \`server/scripts/menu-coverage.js\` מנתוני \`server/data/mealPlans.js\` (סכומים אמיתיים של הארוחות), חלון ההתאמה ±${WINDOW} קלוריות סביב יעד היום.`);
L.push('הדוח הוא תמונת מצב ולא מתעדכן לבד: אחרי שינוי בתפריטים יש להריץ מחדש.');
L.push('');
L.push(`סה״כ ${totals.length} תפריטים. סכום הקלוריות האמיתי בין ${n(Math.min(...totals))} ל-${n(Math.max(...totals))}.`);
L.push('');
L.push('## תפריטים לפי טווח בנתונים');
L.push('| טווח | תפריטים |');
L.push('|---|---|');
for (const [range, list] of Object.entries(mealPlans)) L.push(`| ${range} | ${list.length} |`);

// The least number of menus a target must have in its window (the same rule utils/menus.test.js guards)
const minimum = (t) => (t >= 1200 && t <= 3500 ? 10 : t >= 3550 && t <= 4500 ? 6 : 3);
const rows = [];
for (let target = 1000; target <= 5500; target += 50) {
  const inWindow = totals.filter((t) => Math.abs(t - target) <= WINDOW).length;
  rows.push({ target, inWindow, min: minimum(target), gap: Math.min(...totals.map((t) => Math.abs(t - target))) });
}
const short = rows.filter((r) => r.inWindow < r.min);

L.push('');
L.push('## כמה תפריטים מתאימים לכל יעד');
L.push(`| יעד היום (קלוריות) | תפריטים בחלון ±${WINDOW} | מינימום נדרש | הפער לתפריט הקרוב ביותר | הערכה |`);
L.push('|---|---|---|---|---|');
for (const r of rows) L.push(`| ${n(r.target)} | ${r.inWindow} | ${r.min} | ${r.gap} | ${r.inWindow >= r.min ? 'תקין' : 'חסר'} |`);
L.push('');
L.push('## מה זה אומר');
L.push(short.length ? `- המינימום לא מתקיים ביעדים: ${short.map((r) => n(r.target)).join(', ')}.` : '- המינימום מתקיים בכל יעד בין 1,000 ל-5,500 קלוריות, בקפיצות של 50.');
L.push(`- יעדים מעל ${n(Math.max(...totals) + WINDOW)} קלוריות אינם מכוסים: התפריט שמוצג הוא הקרוב ביותר, והלקוח מציג הודעה "אין תפריט שמתאים בדיוק" עם הפער.`);
L.push('');
fs.writeFileSync(OUT, L.join('\n'), 'utf8');
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${totals.length} menus, ${Math.min(...totals)}–${Math.max(...totals)} kcal, targets below the minimum: ${short.length}`);
