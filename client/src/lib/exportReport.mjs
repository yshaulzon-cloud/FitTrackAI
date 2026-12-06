// "Export my data" as a readable report (Settings → Data & account). The server's GET /user/export returns the raw
// documents (ids, internal engine fields, ISO timestamps); this turns them into one HTML page a person can read, in
// the interface language, that goes to printHtml() → "Save as PDF". The JSON file stays available next to it, for
// moving the data to another service.
//
// Pure: buildExportReport(data, isHe, { now, timeZone }) → a complete HTML document string. No ids, no raw keys, no ISO
// stamps: every value is turned into words, a local date or a number first, and every piece of text that came from the
// user's own data (meal descriptions, names, notes, exercise names) is HTML-escaped (the same rule as the menu PDF,
// security audit S14).
import { escapeHtml as esc } from './printHtml.js';
import { EQUIPMENT_LABELS } from './exerciseLibrary.mjs';
import { formatBodyWeight, formatHeight, formatLift, formatVolume, formatEnergy, energyValue, energyUnitLabel, liftUnitLabel, cmToInches } from './units.mjs';

const DEFAULT_TZ = 'Asia/Jerusalem';
const DASH = '–';

// ── words ────────────────────────────────────────────────────────────────────
const WORDS = {
  goal: {
    bulk: { he: 'עלייה במסה', en: 'Build muscle' },
    cut: { he: 'חיטוב', en: 'Lose fat' },
    recomp: { he: 'שינוי הרכב גוף', en: 'Body recomposition' },
    maintain: { he: 'שמירה על המצב', en: 'Maintain' },
  },
  experience: {
    beginner: { he: 'מתחיל', en: 'Beginner' },
    intermediate: { he: 'בינוני', en: 'Intermediate' },
    advanced: { he: 'מתקדם', en: 'Advanced' },
  },
  gender: { male: { he: 'גבר', en: 'Male' }, female: { he: 'אישה', en: 'Female' } },
  location: { gym: { he: 'חדר כושר', en: 'Gym' }, home: { he: 'בית', en: 'Home' } },
  quality: {
    bad: { he: 'גרועה', en: 'Poor' }, ok: { he: 'סבירה', en: 'Fair' },
    good: { he: 'טובה', en: 'Good' }, great: { he: 'מצוינת', en: 'Excellent' },
  },
  phase: { deload: { he: 'שבוע פריקה', en: 'Deload week' }, return: { he: 'שבוע חזרה', en: 'Return week' } },
  measure: {
    waist: { he: 'מותניים', en: 'Waist' }, chest: { he: 'חזה', en: 'Chest' }, arm: { he: 'זרוע', en: 'Arm' },
    thigh: { he: 'ירך', en: 'Thigh' }, hip: { he: 'אגן', en: 'Hips' }, neck: { he: 'צוואר', en: 'Neck' },
    forearm: { he: 'אמה', en: 'Forearm' }, calf: { he: 'תאום', en: 'Calf' },
  },
  // old profiles may still hold the coarse pre-2026 values
  legacyEquipment: { gym: { he: 'חדר כושר', en: 'Gym' }, home: { he: 'בית', en: 'Home' } },
};
const pick = (map, key, isHe) => (map && map[key] ? map[key][isHe ? 'he' : 'en'] : null);

const STR = {
  he: {
    title: 'הדוח האישי שלי', subtitle: 'כל הנתונים השמורים בחשבון שלך', produced: 'הופק ב-',
    noData: 'אין נתונים', summary: 'סיכום',
    account: 'חשבון ופרופיל', progress: 'רמה, ניסיון ורצף', measurements: 'מדידות היקף', weighIns: 'שקילות',
    meals: 'ארוחות לפי יום', workouts: 'אימונים', sleep: 'שינה',
    name: 'שם', email: 'אימייל', joined: 'הצטרפות', age: 'גיל', gender: 'מין', height: 'גובה', weight: 'משקל', bodyFat: 'אחוז שומן',
    goal: 'מטרה', experience: 'ניסיון', perWeek: 'אימונים בשבוע', equipment: 'ציוד', city: 'עיר', tz: 'אזור זמן', swaps: 'החלפות קבועות בתוכנית',
    level: 'רמה', xp: 'נקודות ניסיון', streak: 'רצף נוכחי', bestStreak: 'הרצף הארוך ביותר', days: 'ימים', totalWorkouts: 'אימונים שהושלמו',
    badges: 'הישגים שנפתחו', calorieStreak: 'רצף עמידה ביעד הקלוריות', sleepStreak: 'רצף שינה טובה',
    date: 'תאריך', time: 'שעה', type: 'סוג', value: 'ערך', note: 'הערה', dish: 'תיאור', kcal: 'קק״ל', protein: 'חלבון', carbs: 'פחמימה', fat: 'שומן',
    fiber: 'סיבים', dayTotal: 'סה״כ ליום', hours: 'שעות', quality: 'איכות', cm: 'ס״מ', kg: 'ק״ג', g: 'ג׳',
    minutes: 'דקות', volume: 'נפח', burned: 'קלוריות שנשרפו', exercises: 'תרגילים', repsShort: 'חז׳', secShort: 'שנ׳',
    setsLegend: 'סט מוצג כמשקל בק״ג × חזרות.', tooHard: 'סומן כקשה מדי', notDone: 'לא הושלם', noSets: 'ללא סטים שנרשמו',
    meals_n: 'ארוחות', workouts_n: 'אימונים', sleep_n: 'לילות שינה', measurements_n: 'מדידות', weighIns_n: 'שקילות',
    // (used as "label: number" in the page header)
    footer: 'הדוח כולל את הנתונים המרכזיים שלך בלבד. הנתונים המלאים, לשימוש בשירות אחר, זמינים בקובץ ה-JSON.',
    back: '→ חזרה לאפליקציה', save: 'שמור כ-PDF', hint: 'אפשר גם לסגור את הכרטיסייה הזו כדי לחזור',
    fromTo: '→',
  },
  en: {
    title: 'My personal report', subtitle: 'Everything stored in your account', produced: 'Created ',
    noData: 'No data', summary: 'Summary',
    account: 'Account & profile', progress: 'Level, XP & streak', measurements: 'Body measurements', weighIns: 'Weigh-ins',
    meals: 'Meals by day', workouts: 'Workouts', sleep: 'Sleep',
    name: 'Name', email: 'Email', joined: 'Joined', age: 'Age', gender: 'Sex', height: 'Height', weight: 'Weight', bodyFat: 'Body fat',
    goal: 'Goal', experience: 'Experience', perWeek: 'Workouts per week', equipment: 'Equipment', city: 'City', tz: 'Time zone', swaps: 'Permanent plan swaps',
    level: 'Level', xp: 'XP', streak: 'Current streak', bestStreak: 'Longest streak', days: 'days', totalWorkouts: 'Workouts completed',
    badges: 'Badges unlocked', calorieStreak: 'Calorie-goal streak', sleepStreak: 'Good-sleep streak',
    date: 'Date', time: 'Time', type: 'Type', value: 'Value', note: 'Note', dish: 'Description', kcal: 'kcal', protein: 'Protein', carbs: 'Carbs', fat: 'Fat',
    fiber: 'Fiber', dayTotal: 'Day total', hours: 'Hours', quality: 'Quality', cm: 'cm', kg: 'kg', g: 'g',
    minutes: 'min', volume: 'Volume', burned: 'Calories burned', exercises: 'Exercises', repsShort: 'reps', secShort: 's',
    setsLegend: 'A set is shown as weight in kg × reps.', tooHard: 'Marked too hard', notDone: 'Not completed', noSets: 'No sets recorded',
    meals_n: 'Meals', workouts_n: 'Workouts', sleep_n: 'Nights of sleep', measurements_n: 'Measurements', weighIns_n: 'Weigh-ins',
    footer: 'This report holds your main data only. The full data, for use in another service, is in the JSON file.',
    back: '← Back to app', save: 'Save as PDF', hint: 'You can also just close this tab to go back',
    fromTo: '→',
  },
};

// ── value helpers (everything returns text that is already safe or plain) ───
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

// 80 → "80", 72.5 → "72.5", 0.1+0.2 → "0.3": whole numbers stay whole, otherwise one decimal.
function fmt(v) {
  if (!isNum(v)) return DASH;
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}
const whole = (v) => (isNum(v) ? String(Math.round(v)) : DASH);

// A number or a short piece of text that must keep its left-to-right order inside a right-to-left line.
const ltr = (s) => `<span dir="ltr">${esc(s)}</span>`;

function validTimeZone(tz) {
  const t = text(tz) || DEFAULT_TZ;
  try { new Intl.DateTimeFormat('en', { timeZone: t }); return t; } catch { return DEFAULT_TZ; }
}

// `locale` is the Intl locale of the language in use (lib/locale.mjs: Latin digits, Gregorian calendar); without it
// the report falls back to Hebrew / British English. `rtl` is the writing direction of that language.
function makeDates(isHe, timeZone, { locale, rtl } = {}) {
  const loc = locale || (isHe ? 'he-IL' : 'en-GB');
  const toDate = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
  return {
    toDate,
    rtl: typeof rtl === 'boolean' ? rtl : isHe,
    short: (v) => { const d = toDate(v); return d ? d.toLocaleDateString(loc, { timeZone, day: 'numeric', month: 'numeric', year: 'numeric' }) : DASH; },
    long: (v) => { const d = toDate(v); return d ? d.toLocaleDateString(loc, { timeZone, day: 'numeric', month: 'long', year: 'numeric' }) : DASH; },
    clock: (v) => { const d = toDate(v); return d ? d.toLocaleTimeString(loc, { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }) : DASH; },
  };
}

// How the report writes a weight, a height, a lift, a volume and an energy. Without `units` it is kg / cm / kcal (the
// words of the report's language); with `units` ({ bodyWeight, height, energy, lift }, from UnitsContext) the numbers follow the
// person's own units. What is stored never changes.
function unitWriters(t, units, { lang, locale } = {}) {
  const o = { lang: lang || 'en', locale };
  const legacy = {
    custom: false,
    weight: (kg) => `${ltr(fmt(kg))} ${esc(t.kg)}`,
    height: (cm) => `${ltr(fmt(cm))} ${esc(t.cm)}`,
    lift: (kg) => ltr(fmt(kg)),
    volume: (kg) => `${ltr(fmt(kg))} ${esc(t.kg)}`,
    energy: (kcal) => `${ltr(fmt(kcal))} ${esc(t.kcal)}`,
    energyCell: (kcal) => whole(kcal),
    energyHeader: t.kcal,
    legend: t.setsLegend,
    measure: (v, unit) => `${ltr(fmt(v))} ${esc(!text(unit) || text(unit).toLowerCase() === 'cm' ? t.cm : text(unit))}`,
  };
  if (!units) return legacy;
  const only = (fn, fb) => (v, ...rest) => (isNum(v) ? fn(v, ...rest) : fb(v, ...rest));
  const liftWord = liftUnitLabel(units.lift, o.lang);
  return {
    custom: true,
    weight: only((kg) => ltr(formatBodyWeight(kg, units.bodyWeight, o)), legacy.weight),
    height: only((cm) => ltr(formatHeight(cm, units.height, o)), legacy.height),
    lift: only((kg) => ltr(formatLift(kg, units.lift, { ...o, withUnit: false })), legacy.lift),
    volume: only((kg) => ltr(formatVolume(kg, units.lift, o)), legacy.volume),
    energy: only((kcal) => ltr(formatEnergy(kcal, units.energy, { ...o, brackets: false })), legacy.energy),
    energyCell: only((kcal) => String(Math.round(energyValue(kcal, units.energy))), legacy.energyCell),
    energyHeader: energyUnitLabel(units.energy, o.lang),
    legend: t === STR.he ? `סט מוצג כמשקל ב${liftWord} × חזרות.` : `A set is shown as weight in ${liftWord} × reps.`,
    // a body measurement the server keeps in cm: inches when the person's height unit is feet and inches
    measure: (v, unit) => (isNum(v) && units.height === 'ftin' && (!text(unit) || text(unit).toLowerCase() === 'cm')
      ? ltr(`${fmt(cmToInches(v))}″`)
      : legacy.measure(v, unit)),
  };
}

// "מתח (Pull Ups)" → "מתח" in Hebrew, "Pull Ups" in English
const exerciseLabel = (name, isHe) => {
  const n = text(name);
  if (!n) return DASH;
  return isHe ? n.replace(/\s*\(.*\)\s*$/, '') || n : (n.match(/\(([^)]+)\)/) || [null, n])[1];
};

// Newest first: a long history is read from the top.
const newestFirst = (list, key) => [...list].sort((a, b) => (new Date(b?.[key] || 0).getTime() || 0) - (new Date(a?.[key] || 0).getTime() || 0));

// ── building blocks ──────────────────────────────────────────────────────────
const section = (title, body) => `<section class="sec"><h2>${esc(title)}</h2>${body}</section>`;
const empty = (t) => `<p class="empty">${esc(t.noData)}</p>`;
const pairs = (rows) => `<table class="kv"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
// alignEnd: number columns (right-aligned in LTR, left in RTL, never wrapped); nowrap: dates and times, which
// must not break in the middle ("07:0 / 0") on a narrow phone page.
const table = (heads, rows, { alignEnd = [], nowrap = [] } = {}) => {
  const cls = (i) => [alignEnd.includes(i) ? 'num' : '', nowrap.includes(i) ? 'nw' : ''].filter(Boolean).join(' ');
  const attr = (i) => (cls(i) ? ` class="${cls(i)}"` : '');
  return `<table class="grid"><thead><tr>${heads.map((h, i) => `<th${alignEnd.includes(i) ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${attr(i)}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
};

// ── sections ─────────────────────────────────────────────────────────────────
function accountSection(data, t, isHe, D) {
  const acc = data?.account || {};
  const p = data?.profile || null;
  const rows = [];
  if (text(acc.name)) rows.push([t.name, esc(acc.name)]);
  if (text(acc.email)) rows.push([t.email, ltr(acc.email)]);
  if (acc.createdAt) rows.push([t.joined, esc(D.long(acc.createdAt))]);
  if (p) {
    if (isNum(p.age)) rows.push([t.age, esc(String(p.age))]);
    const g = pick(WORDS.gender, p.gender, isHe); if (g) rows.push([t.gender, esc(g)]);
    if (isNum(p.height)) rows.push([t.height, D.u.height(p.height)]);
    if (isNum(p.weight)) rows.push([t.weight, D.u.weight(p.weight)]);
    if (isNum(p.bodyFatPercentage)) rows.push([t.bodyFat, ltr(`${fmt(p.bodyFatPercentage)}%`)]);
    const goal = pick(WORDS.goal, p.goal, isHe); if (goal) rows.push([t.goal, esc(goal)]);
    const exp = pick(WORDS.experience, p.experience, isHe); if (exp) rows.push([t.experience, esc(exp)]);
    if (isNum(p.workoutsPerWeek)) rows.push([t.perWeek, esc(String(p.workoutsPerWeek))]);
    const eq = arr(p.equipment)
      .map((k) => pick(EQUIPMENT_LABELS, k, isHe) || pick(WORDS.legacyEquipment, k, isHe))
      .filter(Boolean);
    if (eq.length) rows.push([t.equipment, esc([...new Set(eq)].join(isHe ? ', ' : ', '))]);
    if (text(p.city)) rows.push([t.city, esc(p.city)]);
    const swaps = arr(p.planSwaps).filter((s) => text(s?.from) && text(s?.to));
    if (swaps.length) {
      rows.push([t.swaps, swaps.map((s) => `${esc(exerciseLabel(s.from, isHe))} ${D.rtl ? '←' : '→'} ${esc(exerciseLabel(s.to, isHe))}`).join('<br>')]);
    }
  }
  return section(t.account, rows.length ? pairs(rows) : empty(t));
}

function progressSection(data, t) {
  const g = data?.progression;
  if (!g) return section(t.progress, empty(t));
  const rows = [];
  if (isNum(g.level)) rows.push([t.level, ltr(String(g.level))]);
  if (isNum(g.totalXP)) rows.push([t.xp, ltr(String(Math.round(g.totalXP)))]);
  if (isNum(g.currentStreak)) rows.push([t.streak, `${ltr(String(g.currentStreak))} ${esc(t.days)}`]);
  if (isNum(g.longestStreak)) rows.push([t.bestStreak, `${ltr(String(g.longestStreak))} ${esc(t.days)}`]);
  if (isNum(g.totalWorkouts)) rows.push([t.totalWorkouts, ltr(String(g.totalWorkouts))]);
  rows.push([t.badges, ltr(String(arr(g.badges).length))]);
  if (isNum(g.calorieStreak)) rows.push([t.calorieStreak, `${ltr(String(g.calorieStreak))} ${esc(t.days)}`]);
  if (isNum(g.sleepStreak)) rows.push([t.sleepStreak, `${ltr(String(g.sleepStreak))} ${esc(t.days)}`]);
  return section(t.progress, pairs(rows));
}

function measurementsSection(data, t, isHe, D) {
  const list = newestFirst(arr(data?.measurements), 'createdAt');
  if (!list.length) return section(t.measurements, empty(t));
  const rows = list.map((m) => [
    esc(D.short(m?.createdAt)),
    esc(pick(WORDS.measure, m?.type, isHe) || DASH),
    // the server stores the unit as "cm"; show it in the report's language
    D.u.measure(m?.value, m?.unit),
    esc(text(m?.notes)),
  ]);
  return section(t.measurements, table([t.date, t.type, t.value, t.note], rows, { nowrap: [0, 2] }));
}

function weighInsSection(data, t, isHe, D) {
  const list = newestFirst(arr(data?.weighIns), 'day');
  if (!list.length) return section(t.weighIns, empty(t));
  const rows = list.map((w) => [esc(D.short(w?.day)), D.u.weight(w?.weight)]);
  return section(t.weighIns, table([t.date, t.weight], rows, { nowrap: [0, 1] }));
}

function mealsSection(data, t, isHe, D) {
  const days = newestFirst(arr(data?.nutrition).filter((d) => arr(d?.meals).length > 0), 'date');
  if (!days.length) return section(t.meals, empty(t));
  const body = days.map((day) => {
    const meals = [...arr(day.meals)].sort((a, b) => (new Date(a?.time || 0).getTime() || 0) - (new Date(b?.time || 0).getTime() || 0));
    const sum = (k) => meals.reduce((s, m) => s + (isNum(m?.[k]) ? m[k] : 0), 0);
    const rows = meals.map((m) => [
      ltr(D.clock(m?.time)),
      esc(text(m?.description) || DASH),
      D.u.energyCell(m?.calories), whole(m?.protein), whole(m?.carbs), whole(m?.fat),
    ]);
    rows.push([
      '', `<strong>${esc(t.dayTotal)}</strong>`,
      `<strong>${D.u.energyCell(isNum(day.totalCalories) ? day.totalCalories : sum('calories'))}</strong>`,
      `<strong>${whole(isNum(day.totalProtein) ? day.totalProtein : sum('protein'))}</strong>`,
      `<strong>${whole(isNum(day.totalCarbs) ? day.totalCarbs : sum('carbs'))}</strong>`,
      `<strong>${whole(isNum(day.totalFat) ? day.totalFat : sum('fat'))}</strong>`,
    ]);
    return `<div class="day"><h3>${esc(D.long(day.date))}</h3>${table(
      [t.time, t.dish, D.u.energyHeader, `${t.protein} (${t.g})`, `${t.carbs} (${t.g})`, `${t.fat} (${t.g})`], rows, { alignEnd: [2, 3, 4, 5], nowrap: [0] },
    )}</div>`;
  }).join('');
  return section(t.meals, body);
}

// One exercise's sets as "80×8 · 80×8 · 75×6". Only completed sets are listed. Old records have no per-set log: they
// keep the planned "3 × 8-12" summary.
function setsText(ex, t, D) {
  const log = arr(ex?.setLog);
  if (log.length) {
    const done = log.filter((s) => s && s.done);
    if (!done.length) return null;
    return done.map((s) => {
      if (isNum(s.durationSec) && s.durationSec > 0) return ltr(`${fmt(s.durationSec)} ${t.secShort}`);
      if (isNum(s.reps) && isNum(s.weight) && s.weight > 0) return D?.u?.custom ? `${D.u.lift(s.weight)}<span dir="ltr">×${esc(fmt(s.reps))}</span>` : ltr(`${fmt(s.weight)}×${fmt(s.reps)}`);
      if (isNum(s.reps)) return ltr(`${fmt(s.reps)} ${t.repsShort}`);
      return esc(DASH);
    }).join(' · ');
  }
  if (isNum(ex?.sets) && ex.sets > 0) return ltr(`${fmt(ex.sets)} × ${text(ex.reps) || DASH}`);
  return null;
}

function workoutsSection(data, t, isHe, D) {
  const list = newestFirst(arr(data?.workouts), 'date');
  if (!list.length) return section(t.workouts, empty(t));
  const body = list.map((w) => {
    const bits = [];
    const loc = pick(WORDS.location, w?.location, isHe); if (loc) bits.push(esc(loc));
    if (isNum(w?.durationMinutes) && w.durationMinutes > 0) bits.push(`${ltr(fmt(w.durationMinutes))} ${esc(t.minutes)}`);
    if (isNum(w?.totalVolume) && w.totalVolume > 0) bits.push(`${esc(t.volume)} ${D.u.volume(w.totalVolume)}`);
    if (isNum(w?.caloriesBurned) && w.caloriesBurned > 0) bits.push(D.u.energy(w.caloriesBurned));
    const phase = pick(WORDS.phase, w?.phase, isHe); if (phase) bits.push(esc(phase));
    if (w?.completed === false) bits.push(esc(t.notDone));
    const exercises = arr(w?.exercises).map((ex) => {
      const sets = setsText(ex, t, D);
      const tooHard = ex?.tooHard ? ` <span class="tag">${esc(t.tooHard)}</span>` : '';
      return `<li><span class="exn">${esc(exerciseLabel(ex?.name, isHe))}</span> ${sets || (ex?.tooHard ? '' : `<span class="muted">${esc(t.noSets)}</span>`)}${tooHard}</li>`;
    }).join('');
    return `<div class="day"><h3>${esc(D.long(w?.date))}${text(w?.dayName) ? ` · ${esc(w.dayName)}` : ''}</h3>`
      + (bits.length ? `<p class="meta">${bits.join(' · ')}</p>` : '')
      + (exercises ? `<ul class="exs">${exercises}</ul>` : '')
      + '</div>';
  }).join('');
  return section(t.workouts, `<p class="legend">${esc(D.u.legend)}</p>${body}`);
}

function sleepSection(data, t, isHe, D) {
  const list = newestFirst(arr(data?.sleep), 'date');
  if (!list.length) return section(t.sleep, empty(t));
  const rows = list.map((s) => [esc(D.short(s?.date)), ltr(fmt(s?.hours)), esc(pick(WORDS.quality, s?.quality, isHe) || DASH)]);
  return section(t.sleep, table([t.date, t.hours, t.quality], rows, { nowrap: [0, 1] }));
}

// ── page ─────────────────────────────────────────────────────────────────────
const CSS = (rtl) => `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Segoe UI',Arial,sans-serif;color:#111827;background:#fff;padding:24px;max-width:780px;margin:0 auto;line-height:1.5;font-size:13px;direction:${rtl ? 'rtl' : 'ltr'}}
.header{margin-bottom:18px;padding:18px 20px;border-radius:14px;background:#f0fdfa;border:1px solid #99f6e4}
.logo{font-size:26px;font-weight:900;color:#0d1224}
.title{font-size:17px;font-weight:700;margin-top:2px}
.sub{font-size:12px;color:#64748b;margin-top:2px}
.counts{margin-top:8px;font-size:12px;color:#334155}
.sec{margin-top:20px}
h2{font-size:16px;font-weight:800;color:#0f766e;border-bottom:2px solid #99f6e4;padding-bottom:3px;margin-bottom:8px;break-after:avoid;page-break-after:avoid}
h3{font-size:13.5px;font-weight:700;margin:10px 0 4px;break-after:avoid;page-break-after:avoid}
table{border-collapse:collapse;width:100%}
.kv th{width:36%;text-align:start;font-weight:600;color:#475569;padding:3px 0;vertical-align:top}
.kv td{padding:3px 0}
.grid th{background:#f1f5f9;text-align:start;font-weight:700;font-size:12px;padding:4px 8px;border:1px solid #e2e8f0}
.grid td{padding:4px 8px;border:1px solid #e2e8f0;vertical-align:top;overflow-wrap:anywhere}
.grid .num{text-align:end}
.grid td.num,.grid td.nw{white-space:nowrap}
.grid tr{break-inside:avoid;page-break-inside:avoid}
.grid thead{display:table-header-group}
.day{break-inside:avoid-page}
.meta{font-size:12px;color:#475569;margin:0 0 4px}
.exs{list-style:none;margin:0 0 6px;padding:0}
.exs li{padding:2px 0;border-bottom:1px dotted #e2e8f0}
.exn{font-weight:600}
.tag{font-size:11px;background:#fef3c7;color:#92400e;border-radius:6px;padding:0 6px}
.legend{font-size:11.5px;color:#64748b;margin-bottom:4px}
.muted,.empty{color:#94a3b8}
.footer{margin-top:24px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b}
.print-btn{position:fixed;bottom:20px;inset-inline-end:20px;background:#14b8a6;color:#04241B;border:none;border-radius:50px;padding:13px 26px;font-size:14px;font-weight:800;cursor:pointer;box-shadow:0 8px 24px rgba(20,184,166,.4);font-family:inherit}
.back-btn{position:fixed;bottom:20px;inset-inline-start:20px;background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:50px;padding:13px 22px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit}
.back-hint{text-align:center;font-size:12px;color:#64748b;margin-top:18px;padding-bottom:70px}
@media (max-width:520px){body{padding:14px}.grid th,.grid td{padding:4px 5px}.grid th{font-size:11px}}
@page{size:A4;margin:12mm}
@media print{body{padding:0;max-width:none;font-size:11.5px}.no-print{display:none!important}}
`;

export function exportReportJobName(date = new Date(), isHe = true) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${isHe ? 'הדוח-שלי' : 'my-report'}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// `units` ({ bodyWeight, height, energy, lift } from useUnits().units) writes weights, heights, lifts and energy in the person's units;
// without it the report is in kg, cm and kcal.
export function buildExportReport(data, isHe, { now = new Date(), timeZone, locale, rtl, lang, units } = {}) {
  const t = isHe ? STR.he : STR.en;
  const tz = validTimeZone(timeZone || data?.profile?.timezone);
  const D = makeDates(isHe, tz, { locale, rtl });
  D.u = unitWriters(t, units, { lang: lang || (isHe ? 'he' : 'en'), locale });
  const c = {
    meals: arr(data?.nutrition).reduce((s, d) => s + arr(d?.meals).length, 0),
    workouts: arr(data?.workouts).length,
    sleep: arr(data?.sleep).length,
    measurements: arr(data?.measurements).length,
    weighIns: arr(data?.weighIns).length,
  };
  // "label: number" reads right in both languages (no plural agreement: "1 אימונים")
  const counts = [
    [t.meals_n, c.meals], [t.workouts_n, c.workouts], [t.sleep_n, c.sleep],
    [t.measurements_n, c.measurements], [t.weighIns_n, c.weighIns],
  ].map(([label, n]) => `${label}: ${n}`).join(' · ');

  const body = [
    accountSection(data, t, isHe, D),
    progressSection(data, t),
    measurementsSection(data, t, isHe, D),
    weighInsSection(data, t, isHe, D),
    mealsSection(data, t, isHe, D),
    workoutsSection(data, t, isHe, D),
    sleepSection(data, t, isHe, D),
  ].join('');

  return `<!DOCTYPE html>
<html dir="${D.rtl ? 'rtl' : 'ltr'}" lang="${esc(lang || (isHe ? 'he' : 'en'))}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.title)} | Areto</title>
<style>${CSS(D.rtl)}</style>
</head>
<body>
<div class="header">
  <div class="logo">Areto</div>
  <div class="title">${esc(t.title)}</div>
  <div class="sub">${esc(t.subtitle)} · ${esc(t.produced)}${esc(D.long(now))}</div>
  <div class="counts">${esc(counts)}</div>
</div>
${body}
<div class="footer">${esc(t.footer)}</div>
<div class="back-hint no-print">${esc(t.hint)}</div>
<button type="button" class="back-btn no-print" data-action="close">${esc(t.back)}</button>
<button type="button" class="print-btn no-print" data-action="print">${esc(t.save)}</button>
</body>
</html>`;
}
