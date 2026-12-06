// Pure chart maths for the Journey tab cards in components/Progress.jsx
// ("התוכנית שלך", "הכוח שלך", "נפח שבועי לשריר"). No React, no DOM: the
// component only formats and draws what these functions return.
// Run the tests with:  node --test src/lib/journeyCharts.test.mjs   (from client/)
//
// Data comes from GET /workout/progress (PROGRESS, server/utils/trainingProgress.js)
// and PROGRAM (profile response). The client never recomputes program state
// (block / week / deload); it only lays out the numbers the server sent.

import { fmtDate } from './format.mjs';

// Same as server/utils/strength.js EPLEY_MAX_REPS (D4): e1RM is only computed for
// sets of up to 12 reps; above that the server sends e1rm: null.
export const EPLEY_MAX_REPS = 12;

// R3 (ACSM 2026 update): ~10 sets per muscle per week. A general reference, not a goal.
export const VOLUME_REFERENCE_SETS = 10;

// Muscle groups that are not muscles (cardio, steps, "general" day).
export const NON_MUSCLE_GROUPS = ['אירובי', 'NEAT', 'כללי'];

export const WEEKS_OPTIONS = [12, 26, 52];

// Same map as WorkoutPlan.jsx muscleGroupMap.
const MUSCLE_EN = {
  'חזה': 'Chest', 'גב': 'Back', 'כתפיים': 'Shoulders', 'זרועות': 'Arms',
  'רגליים': 'Legs', 'תאומים': 'Calves', 'ליבה': 'Core', 'אירובי': 'Cardio', 'כללי': 'General',
};

// Same as WorkoutPlan.jsx getEnglishName: "Hebrew (English)" -> "English".
export function englishName(name) {
  const s = String(name ?? '');
  const m = s.match(/\(([^)]+)\)/);
  return m ? m[1] : s;
}

// "Hebrew (English)" -> "Hebrew" (compact chips); a name without a Hebrew part stays as is.
export function hebrewName(name) {
  const s = String(name ?? '');
  const h = s.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return h || s;
}

// Short label for the exercise picker chips.
export function chipLabel(name, isHe) {
  return isHe ? hebrewName(name) : englishName(name);
}

// Hebrew UI shows the full plan string (like the rest of the app); English the part in parentheses.
export function exerciseLabel(name, isHe) {
  return isHe ? String(name ?? '') : englishName(name);
}

export function muscleLabel(group, isHe) {
  return isHe ? group : (MUSCLE_EN[group] || group);
}

// Same rule as the server (anything else -> 12).
export function normalizeWeeks(n) {
  const v = Number(n);
  return WEEKS_OPTIONS.includes(v) ? v : 12;
}

// A record without phase counts as 'build' (C0).
export function isBuildPoint(p) {
  return !p?.phase || p.phase === 'build';
}

const ms = (d) => {
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? t : null;
};

function sortedPoints(points) {
  return (Array.isArray(points) ? points : [])
    .filter((p) => p && ms(p.date) != null)
    .slice()
    .sort((a, b) => ms(a.date) - ms(b.date));
}

const hasE1rm = (p) => typeof p.e1rm === 'number' && Number.isFinite(p.e1rm) && p.e1rm > 0;

// The server already sorts PROGRESS.exercises most frequent first; keep that order,
// drop entries without points, take the first `max` (3–5 shown in the card).
// The 3–5 most common exercises (the server sends them most frequent first).
// Exercises whose points can draw a line (≥2 build points with an e1RM) come
// first, so the default chart is never a high-rep move with nothing but
// baseline marks (e.g. Calf Raise at 15–20 reps); the server order is kept
// inside each group (a stable sort).
export function pickTopExercises(exercises, max = 5) {
  if (!Array.isArray(exercises)) return [];
  const drawable = (e) => (e.points.filter((p) => isBuildPoint(p) && hasE1rm(p)).length >= 2 ? 0 : 1);
  return exercises
    .filter((e) => e && e.name && Array.isArray(e.points) && e.points.length > 0)
    .map((e, i) => ({ e, i, d: drawable(e) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.e)
    .slice(0, Math.max(0, max));
}

// % change of the estimated 1RM from the first to the latest BUILD point in the
// window (deload / return weeks are lighter on purpose, so they never count).
// Integer percent; null when there are fewer than two such points.
export function pctChange(points) {
  const build = sortedPoints(points).filter((p) => isBuildPoint(p) && hasE1rm(p));
  if (build.length < 2) return null;
  const first = build[0].e1rm;
  const last = build[build.length - 1].e1rm;
  if (!(first > 0)) return null;
  const pct = Math.round(((last - first) / first) * 100);
  return Object.is(pct, -0) ? 0 : pct;
}

// Map [d0, d1] onto [r0, r1]; a zero-width domain maps to the middle.
export function linearScale(d0, d1, r0, r1) {
  if (d1 === d0) return () => (r0 + r1) / 2;
  return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}

// Round axis bounds to a readable step and return `count` evenly spaced ticks.
export function niceTicks(min, max, count = 3) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, ticks: [0, 1] };
  if (max < min) [min, max] = [max, min];
  if (max === min) { min -= 5; max += 5; }
  const raw = (max - min) / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  const lo = Math.floor(min / step) * step;
  let hi = Math.ceil(max / step) * step;
  if (hi === lo) hi = lo + step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(Math.round(v * 100) / 100);
  return { min: lo, max: hi, ticks };
}

// Layout of the "your strength" line chart.
//   - The line joins BUILD points that have an e1RM, oldest -> newest (left -> right,
//     like CalorieLineArea in Progress.jsx).
//   - Deload / return points are drawn on the same scale but outside the line
//     (kind 'light': hollow, dimmed), so a planned light week is not read as a drop.
//   - Points with e1rm null (more than 12 reps, see EPLEY_MAX_REPS) cannot be put on
//     an e1RM scale: they are left out of the line and drawn as small marks on the
//     baseline (kind 'reps', y = baselineY); the card shows topReps × topWeight for them.
// ok is false when fewer than two line points exist (the card shows a message instead).
export function buildStrengthChart(points, opts = {}) {
  const { width = 360, height = 150, padL = 36, padR = 12, padT = 14, padB = 24 } = opts;
  const pts = sortedPoints(points);
  const baselineY = height - padB;
  const lined = pts.filter((p) => isBuildPoint(p) && hasE1rm(p));
  const scaled = pts.filter(hasE1rm);
  if (lined.length < 2) {
    return { ok: false, width, height, dots: [], path: '', yTicks: [], xLabels: [], baselineY, linePoints: lined.length };
  }
  const t0 = ms(pts[0].date);
  const t1 = ms(pts[pts.length - 1].date);
  const x = linearScale(t0, t1, padL, width - padR);
  const vals = scaled.map((p) => p.e1rm);
  const span = Math.max(...vals) - Math.min(...vals);
  const pad = Math.max(1, span * 0.1);
  const nice = niceTicks(Math.max(0, Math.min(...vals) - pad), Math.max(...vals) + pad, 3);
  const y = linearScale(nice.min, nice.max, baselineY, padT);
  const r1 = (v) => Math.round(v * 10) / 10;

  const dots = pts.map((p, i) => {
    const kind = !hasE1rm(p) ? 'reps' : isBuildPoint(p) ? 'build' : 'light';
    return {
      i,
      date: p.date,
      e1rm: hasE1rm(p) ? p.e1rm : null,
      topWeight: p.topWeight ?? null,
      topReps: p.topReps ?? null,
      phase: p.phase || 'build',
      kind,
      x: r1(x(ms(p.date))),
      y: kind === 'reps' ? baselineY : r1(y(p.e1rm)),
    };
  });
  const path = dots
    .filter((d) => d.kind === 'build')
    .map((d, k) => `${k === 0 ? 'M' : 'L'}${d.x.toFixed(1)} ${d.y.toFixed(1)}`)
    .join(' ');
  const yTicks = nice.ticks.map((v) => ({ v, y: r1(y(v)) }));
  const xLabels = [{ x: dots[0].x, date: dots[0].date }];
  const last = dots[dots.length - 1];
  if (last.x - dots[0].x > 60) xLabels.push({ x: last.x, date: last.date });
  return { ok: true, width, height, dots, path, yTicks, xLabels, baselineY, linePoints: lined.length };
}

// The latest point of an exercise (for the "one session only" message and the default selection).
export function latestPoint(points) {
  const pts = sortedPoints(points);
  return pts.length ? pts[pts.length - 1] : null;
}

// Rows of the "weekly sets per muscle" card: average sets per week over the last
// `window` weeks the server sent, plus the latest week's number. Non-muscle groups
// (cardio, steps) are left out. Bars are scaled so the R3 reference (~10) always fits.
export function buildVolumeRows(muscleVolume, { window = 4 } = {}) {
  const weeks = (Array.isArray(muscleVolume) ? muscleVolume : [])
    .filter((w) => w && ms(w.weekStart) != null)
    .slice()
    .sort((a, b) => ms(a.weekStart) - ms(b.weekStart));
  const recent = weeks.slice(-Math.max(1, window));
  const latest = recent[recent.length - 1] || null;
  const groups = new Set();
  for (const w of recent) for (const g of Object.keys(w.sets || {})) if (!NON_MUSCLE_GROUPS.includes(g)) groups.add(g);
  const rows = [...groups].map((group) => {
    const vals = recent.map((w) => Math.max(0, Number(w.sets?.[group]) || 0));
    const avg = Math.round((vals.reduce((s, v) => s + v, 0) / recent.length) * 10) / 10;
    return { group, avg, latest: Math.max(0, Number(latest?.sets?.[group]) || 0) };
  }).filter((r) => r.avg > 0 || r.latest > 0)
    .sort((a, b) => b.avg - a.avg || b.latest - a.latest);
  const maxVal = Math.max(0, ...rows.map((r) => Math.max(r.avg, r.latest)));
  const scaleMax = Math.max(14, Math.ceil(maxVal * 1.1));
  const pct = (v) => Math.round(Math.min(100, (v / scaleMax) * 100) * 10) / 10;
  return {
    rows: rows.map((r) => ({ ...r, pct: pct(r.avg) })),
    weeksUsed: recent.length,
    latestWeekStart: latest ? latest.weekStart : null,
    scaleMax,
    refPct: pct(VOLUME_REFERENCE_SETS),
  };
}

// Does PROGRESS contain anything to draw?
export function progressHasData(progress) {
  if (!progress || typeof progress !== 'object') return false;
  if (pickTopExercises(progress.exercises).length) return true;
  return buildVolumeRows(progress.muscleVolume).rows.length > 0;
}

export const STAGES = ['foundation', 'build', 'progress'];
export function stageIndex(stage) {
  return STAGES.indexOf(stage);
}

const MILESTONES = {
  fourWeeksOnTarget:   ['4 שבועות ברצף ביעד האימונים', '4 weeks in a row on your workout target'],
  firstWeightIncrease: ['עלייה ראשונה במשקל', 'First weight increase'],
  firstDeload:         ['שבוע קל ראשון', 'First light week'],
  blockCompleted:      ['בלוק הושלם', 'Block completed'],
  e1rmPlus10:          ['עלייה של 10% ב-1RM המשוער בתרגיל מרכזי', '+10% estimated 1RM in a main lift'],
  sixMonths:           ['חצי שנה של אימונים', 'Six months of training'],
};
export const MILESTONE_CODES = Object.keys(MILESTONES);

export function milestoneText(code, isHe) {
  const m = MILESTONES[code];
  return m ? m[isHe ? 0 : 1] : null;
}

// Known codes with a valid date only, oldest first (real data only, nothing inferred).
export function validMilestones(list) {
  return (Array.isArray(list) ? list : [])
    .filter((m) => m && MILESTONES[m.code] && ms(m.date) != null)
    .slice()
    .sort((a, b) => ms(a.date) - ms(b.date));
}

// A short day/month in the device's local time (weekStart is the user's local Sunday 00:00), in the
// order of the language in use: "29/11" (day first) or "11/29" (en-US).
export function shortDate(iso, locale) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return fmtDate(d, { day: 'numeric', month: 'numeric' }, locale);
}

// "5 בדצמ׳" / "Dec 5" / "5 дек." (with the year when it is not the current one), in the language in use.
export function longDate(iso, now = new Date(), locale) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const o = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date(now).getFullYear()) o.year = 'numeric';
  return fmtDate(d, o, locale);
}

// Kilograms for display: one decimal only when needed.
export function fmtKg(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  return String(Math.round(v * 10) / 10);
}
