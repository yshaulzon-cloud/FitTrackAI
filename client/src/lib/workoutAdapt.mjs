// Progressive-overload recommendations, computed from what the user actually
// did. Pure and deterministic: same history in → same suggestion out. A weight
// change is ALWAYS only a suggestion: nothing here is applied without a tap.
//
// Input per exercise: `recent` = up to 6 latest sessions of that exercise
// (server PERF.recent, contract C6), newest first, each
//   { date, targetReps, phase, tooHard, sets: [{ reps, weight, durationSec }] }  (done sets only)
// Older responses lack targetReps / phase: phase missing = 'build'; targetReps
// missing = unknown range (never "the same range", only an any-range fallback).
// A "too hard" placeholder (C3) comes as { tooHard: true, sets: [] }.
// `targetReps` is today's planned range string ("8-12", "12", "10-15 חזרות", "45-60 שניות").
//
// Rules (codes from docs/training-progression.md):
//   • Only BUILD sessions in the SAME rep range decide anything (task 1). Deload
//     and return weeks never count. No same-range session → keep the weight of
//     the latest build session in any range, no increase (firstInRange).
//   • R1 (ACSM 2009): ready to go up when the last TWO same-range build sessions
//     had every working set at the top of the range or above (readyTwice); one
//     such session → hold (oneMore). Every set at top+2 or more once → go up now
//     (topPlusTwo).
//   • D8 (product default): the increase is 5 % for lower-body compounds, 2.5 %
//     for upper compounds and isolation moves, rounded to the real equipment step
//     and never less than one step.
//   • R4 (Plotkin 2022): when one step is more than 10 % of the weight, first
//     raise the rep target to top+2 (repsFirst); top+2 twice in a row → +1 step,
//     back to the bottom of the range.
//   • D7 (product default): bodyweight → harder variant when there is one, else
//     +1 rep up to top+5, then +1 set (up to 5). Timed → +5 s up to 90 s, then
//     after 90 s twice the harder variant.
//   • Decrease ~10 % rounded to a real step: flagged "too hard" (from the saved
//     workout or the unsaved-session flag), plateau (D5, from the server), or the
//     bottom of the range missed in two sessions in a row.
//   • R5: a deload week suggests 90 % of the last build weight at the bottom of
//     the range; a return week (D2) −10 %. Never an increase in those weeks.
// The result carries a machine-readable `reason`; `explain()` turns it into a sentence.
import { findExercise, harderVariant } from './exerciseLibrary.mjs';

export const TOO_HARD_WINDOW_DAYS = 14;
export const BIG_STEP_SHARE = 0.1;   // R4: a step bigger than this share of the weight → reps first
export const REPS_FIRST_EXTRA = 2;   // R4: the rep target goes to top+2 first
export const BW_EXTRA_REPS = 5;      // D7: bodyweight without a harder variant: up to top+5 reps
export const MAX_SETS = 5;           // D7: then add sets, up to 5
export const TIME_STEP_SEC = 5;      // D7: timed holds grow by 5 s
export const TIME_MAX_SEC = 90;      // D7: up to 90 s
const DECREASE_SHARE = 0.9;          // −10 % (tooHard, missedTwice, plateau, return)
const DELOAD_SHARE = 0.9;            // R5: 90 % of the last build weight
const DAY = 86400000;

// "8-12" → { min: 8, max: 12 }; "12" → { min: 12, max: 12 }; unparsable → null
export function parseRepRange(str) {
  const s = String(str ?? '');
  const range = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (range) {
    const a = parseInt(range[1], 10); const b = parseInt(range[2], 10);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  const one = s.match(/(\d+)/);
  if (one) { const n = parseInt(one[1], 10); return { min: n, max: n }; }
  return null;
}

// How much to add to a load when the exercise is not in the library (the old
// rule, kept as the fallback).
export function weightStep(weight) {
  if (weight < 20) return 1;
  if (weight < 60) return 2.5;
  return 5;
}

const roundHalf = (n) => Math.round(n * 2) / 2;
const round2 = (n) => Math.round(n * 100) / 100;
const roundTo5 = (n) => Math.round(n / 5) * 5;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const timeOf = (d) => { const t = d == null ? NaN : new Date(d).getTime(); return Number.isFinite(t) ? t : null; };

// Same planned range? "8-12", "8–12" and "8-12 חזרות" are equal. Unknown on either side → false.
export function sameRange(a, b) {
  const x = parseRepRange(a); const y = parseRepRange(b);
  return !!x && !!y && x.min === y.min && x.max === y.max;
}

// ── Load category and equipment step (C0, D8) ─────────────────────────────
// Same mapping as server/utils/exerciseCategory.js.
const CATEGORY_BY_PATTERN = {
  squat: 'lower-compound', hinge: 'lower-compound', lunge: 'lower-compound', 'leg-press': 'lower-compound',
  'push-h': 'upper-compound', 'push-v': 'upper-compound', 'pull-h': 'upper-compound', 'pull-v': 'upper-compound',
  'core-hold': 'core', 'core-flex': 'core',
};
export const LOAD_PCT = { 'lower-compound': 0.05, 'upper-compound': 0.025, isolation: 0.025, core: 0.025 };
// An exercise listing several items is loaded by the first of these it uses.
// Cable exercises are 'machines' in the library.
const LOADED_EQUIPMENT = ['barbell', 'dumbbells', 'kettlebell', 'machines'];

// → { category, equipment, perHand, pct }; an exercise outside the library →
// all null / false (callers fall back to weightStep).
export function loadProfile(name) {
  const ex = typeof name === 'string' && name ? findExercise(name) : null;
  if (!ex) return { category: null, equipment: null, perHand: false, pct: null };
  const category = CATEGORY_BY_PATTERN[ex.pattern] || 'isolation';
  const equipment = LOADED_EQUIPMENT.find((q) => ex.equipment.includes(q)) || 'none';
  return { category, equipment, perHand: equipment === 'dumbbells', pct: LOAD_PCT[category] };
}

// The real plate / dumbbell step at this weight (D8): barbell 2.5 kg; dumbbells
// 1 kg below 10 kg and 2 kg from 10 kg (per hand); machines and cables 2.5 kg;
// kettlebell 4 kg. Bodyweight library moves with a load and unknown names → weightStep.
export function stepFor(name, weight) {
  const w = num(weight) || 0;
  switch (loadProfile(name).equipment) {
    case 'barbell': case 'machines': return 2.5;
    case 'dumbbells': return w < 10 ? 1 : 2;
    case 'kettlebell': return 4;
    default: return weightStep(w);
  }
}

// Nearest multiple of `step` (2 decimals, so 0.1 + 0.2 noise never shows).
export function roundToStep(weight, step) {
  const w = num(weight) || 0;
  if (!(step > 0)) return round2(w);
  return round2(Math.round(w / step) * step);
}

// Dumbbell weights are per hand: the UI shows "לכל יד" / "per hand". Existing data is not converted.
export function isPerHand(name) {
  return loadProfile(name).perHand;
}

const known = (name) => loadProfile(name).category !== null;

// −10 % on a real step, strictly lighter; null when there is nothing lighter to suggest.
// Exercises outside the library keep the old half-kilo rounding.
function lowerLoad(name, w) {
  if (!(w > 0)) return null;
  let out;
  if (!known(name)) out = roundHalf(w * DECREASE_SHARE);
  else {
    const target = w * DECREASE_SHARE;
    out = roundToStep(target, stepFor(name, target));
    if (out >= w) out = round2(w - stepFor(name, w - 0.01));
  }
  return out > 0 && out < w ? out : null;
}

// R5: 90 % of the last build weight on a real step (never above it).
function deloadLoad(name, w) {
  if (!(w > 0)) return 0;
  const target = w * DELOAD_SHARE;
  const out = known(name) ? roundToStep(target, stepFor(name, target)) : roundHalf(target);
  return Math.min(w, out > 0 ? out : w);
}

// ── History helpers ───────────────────────────────────────────────────────
const hasRealSets = (s) => Array.isArray(s?.sets)
  && s.sets.some((x) => x && ((num(x.reps) || 0) > 0 || (num(x.durationSec) || 0) > 0));
const isBuild = (s) => (s?.phase ?? 'build') === 'build';

// Build-phase sessions with real sets, newest first (input order kept);
// placeholders (no sets) excluded. `same` = only those in today's range.
export function sessionsFor(recent, targetReps) {
  const list = Array.isArray(recent) ? recent : [];
  const anyBuild = list.filter((s) => s && isBuild(s) && hasRealSets(s));
  const same = anyBuild.filter((s) => sameRange(s.targetReps, targetReps));
  return { same, anyBuild };
}

// Reps: judge the sets at the working (heaviest) weight only, so a light
// warm-up set can neither hide a miss nor fake a result.
function repStats(session) {
  const sets = (session?.sets || []).filter((s) => s && (num(s.reps) || 0) > 0);
  if (sets.length === 0) return null;
  const weight = Math.max(...sets.map((s) => num(s.weight) || 0));
  const work = sets.filter((s) => (num(s.weight) || 0) === weight);
  return { weight, minReps: Math.min(...work.map((s) => num(s.reps))), count: work.length };
}
// Timed: every logged set is a completed hold; the session's time is the shortest one.
function timeStats(session) {
  const t = (session?.sets || []).map((s) => num(s?.durationSec)).filter((n) => n > 0);
  if (t.length === 0) return null;
  return { weight: 0, time: Math.min(...t), count: t.length };
}

// How many of the newest sessions in a row pass `pred` at the same (or a
// heavier, older) load. R1's "two consecutive sessions".
function streak(stats, pred) {
  let n = 0;
  for (let i = 0; i < stats.length; i++) {
    if (!pred(stats[i])) break;
    if (i > 0 && stats[i].weight < stats[i - 1].weight) break;
    n++;
  }
  return n;
}

// A saved "too hard" flag (task 4): an entry with tooHard: true that is not
// older than the latest real session (a placeholder is newer; a performed and
// flagged session is that session), within the window.
function flaggedInHistory(list, nowMs) {
  const lastReal = list.findIndex(hasRealSets);
  const upto = lastReal === -1 ? list.length - 1 : lastReal;
  for (let i = 0; i <= upto; i++) {
    const s = list[i];
    if (s?.tooHard !== true) continue;
    const at = timeOf(s.date);
    if (at !== null && nowMs - at <= TOO_HARD_WINDOW_DAYS * DAY) return true;
  }
  return false;
}

// → null when the target can't be read (reps mode), else
// { action: 'increase'|'hold'|'decrease'|'harder'|'addSet'|'deload'|'return'|'first',
//   weight, reps, durationSec?, sets?, harder?: { name }, perHand, firstInRange?, name?, reason: { code, ... } }
// `name` unlocks the category / equipment rules; without it the old weightStep is used.
// `plateau` (D5) comes from the server's program.plateau for this exercise and range.
export function recommend({
  recent, targetReps, tooHardAt = null, now = Date.now(), name = null, mode = 'reps', location = 'gym',
  userEquipment = null, phase = 'build', plateau = false, setCount = null,
} = {}) {
  const timed = mode === 'time';
  const range = parseRepRange(targetReps);
  if (!range && !timed) return null;
  const list = Array.isArray(recent) ? recent.filter(Boolean) : [];
  const nowMs = timeOf(now) ?? Date.now();
  const perHand = isPerHand(name);
  const base = { perHand, ...(name ? { name } : {}) };
  const kind = timed ? 'time' : null;

  const { same, anyBuild } = sessionsFor(list, targetReps);
  const statsOf = timed ? timeStats : repStats;
  // A timed target without a readable range ("עד כשל") has no range to match: all build sessions count.
  const sameStats = (timed && !range ? anyBuild : same).map(statsOf).filter(Boolean);
  const anyStats = anyBuild.map(statsOf).filter(Boolean);
  const ref = sameStats[0] || anyStats[0] || null;
  const firstInRange = !sameStats[0] && !!ref;

  // Nothing to build on: guidance only (task 5's first-time sentence).
  if (!ref) {
    return {
      action: 'first', weight: null, reps: range ? range.max : null,
      ...(timed ? { durationSec: range ? range.min : null } : {}),
      ...base, reason: { code: 'firstEver', max: range ? range.max : null, ...(kind ? { kind } : {}) },
    };
  }

  // R5 deload / D2 return: lighter, bottom of the range, never an increase.
  if (phase === 'deload' || phase === 'return') {
    if (timed) {
      const sec = Math.max(TIME_STEP_SEC, Math.min(ref.time, roundTo5(ref.time * (phase === 'deload' ? DELOAD_SHARE : DECREASE_SHARE))));
      return { action: phase, weight: 0, reps: null, durationSec: sec, ...base, reason: { code: phase, fromSec: ref.time, kind: 'time' } };
    }
    const w = ref.weight;
    const weight = w > 0 ? (phase === 'deload' ? deloadLoad(name, w) : (lowerLoad(name, w) ?? w)) : 0;
    return { action: phase, weight, reps: range.min, ...base, reason: { code: phase, from: w } };
  }

  // "Too hard": saved with a workout (recent) or flagged in the unsaved session (tooHardAt).
  const lastReal = list.find(hasRealSets);
  const lastAt = (lastReal && timeOf(lastReal.date)) || 0;
  const flaggedAt = timeOf(tooHardAt);
  const storeFlag = flaggedAt !== null && nowMs - flaggedAt <= TOO_HARD_WINDOW_DAYS * DAY && flaggedAt > lastAt;
  const tooHard = storeFlag || flaggedInHistory(list, nowMs);

  if (tooHard || plateau) {
    const code = tooHard ? 'tooHard' : 'plateau';
    const fir = firstInRange ? { firstInRange: true } : {};
    if (timed) {
      const sec = roundTo5(ref.time * DECREASE_SHARE);
      if (sec > 0 && sec < ref.time) return { action: 'decrease', weight: 0, reps: null, durationSec: sec, ...base, ...fir, reason: { code, fromSec: ref.time, kind: 'time' } };
    } else {
      const lowered = lowerLoad(name, ref.weight);
      if (lowered !== null) return { action: 'decrease', weight: lowered, reps: range.min, ...base, ...fir, reason: { code, from: ref.weight } };
    }
  }

  // Task 1: first time in this range → keep the latest build weight, no increase.
  if (firstInRange) {
    if (timed) return { action: 'hold', weight: 0, reps: null, durationSec: ref.time, firstInRange: true, ...base, reason: { code: 'firstInRange', kind: 'time', min: range?.min ?? null, max: range?.max ?? null } };
    return { action: 'hold', weight: ref.weight, reps: range.min, firstInRange: true, ...base, reason: { code: 'firstInRange', min: range.min, max: range.max, from: ref.weight } };
  }

  const last = sameStats[0];
  const harderOf = () => (name ? harderVariant(name, { location, userEquipment }) : null);

  // D7 timed: +5 s per session up to 90 s; 90 s twice → harder variant.
  if (timed) {
    if (last.time >= TIME_MAX_SEC) {
      const harder = harderOf();
      if (!harder) return { action: 'hold', weight: 0, reps: null, durationSec: TIME_MAX_SEC, ...base, reason: { code: 'atMax', kind: 'time', sec: TIME_MAX_SEC } };
      if (streak(sameStats, (s) => s.time >= TIME_MAX_SEC) >= 2) {
        return { action: 'harder', weight: 0, reps: null, durationSec: range ? range.min : null, harder: { name: harder.name }, ...base, reason: { code: 'timeHarder', sec: TIME_MAX_SEC, name: harder.name } };
      }
      return { action: 'hold', weight: 0, reps: null, durationSec: TIME_MAX_SEC, ...base, reason: { code: 'oneMore', kind: 'time' } };
    }
    const next = Math.min(TIME_MAX_SEC, last.time + TIME_STEP_SEC);
    return { action: 'increase', weight: 0, reps: null, durationSec: next, ...base, reason: { code: 'timeAdd', fromSec: last.time, toSec: next } };
  }

  const prev = sameStats[1] || null;
  const top = range.max;
  const bodyweight = !(last.weight > 0);
  const nTop = streak(sameStats, (s) => s.minReps >= top);
  const building = () => {
    const missed = last.minReps < range.min;
    const reps = Math.min(top, Math.max(range.min, last.minReps + 1));
    return { action: 'hold', weight: last.weight, reps, ...base, reason: { code: missed ? 'missedOnce' : 'building', reps: last.minReps } };
  };

  const missedTwice = last.minReps < range.min && !!prev && prev.minReps < range.min && prev.weight >= last.weight;
  if (missedTwice && !bodyweight) {
    const lowered = lowerLoad(name, last.weight);
    if (lowered !== null) return { action: 'decrease', weight: lowered, reps: range.min, ...base, reason: { code: 'missedTwice', from: last.weight } };
  }

  // ── Bodyweight (weight 0 / empty): same R1 readiness, then D7 ──
  if (bodyweight) {
    const ready = nTop >= 2 || last.minReps >= top + 2;
    if (ready) {
      const harder = harderOf();
      if (harder) return { action: 'harder', weight: 0, reps: range.min, harder: { name: harder.name }, ...base, reason: { code: 'harder', reps: top, name: harder.name } };
      const cap = top + BW_EXTRA_REPS;
      const curSets = Math.max(num(setCount) || 0, last.count);
      if (last.minReps < cap) {
        const reps = Math.min(cap, last.minReps + 1);
        const keepSets = last.count > (num(setCount) || 0) ? { sets: last.count } : {};
        return { action: 'increase', weight: 0, reps, ...keepSets, ...base, reason: { code: 'bwAddRep', reps: last.minReps, to: reps } };
      }
      if (curSets < MAX_SETS) {
        return { action: 'addSet', weight: 0, reps: top, sets: curSets + 1, ...base, reason: { code: 'bwAddSet', reps: last.minReps, sets: curSets + 1 } };
      }
      return { action: 'hold', weight: 0, reps: cap, sets: curSets, ...base, reason: { code: 'atMax', reps: cap, sets: curSets } };
    }
    if (nTop === 1) return { action: 'hold', weight: 0, reps: top, ...base, reason: { code: 'oneMore', kind: 'bodyweight', reps: top } };
    return building();
  }

  // ── Weighted ──
  const prof = loadProfile(name);
  const step = prof.category ? stepFor(name, last.weight) : weightStep(last.weight);
  const inc = prof.category ? Math.max(step, roundToStep(last.weight * prof.pct, step)) : step;  // D8, at least one step

  if (step > BIG_STEP_SHARE * last.weight) {
    // R4: the step is too big a jump → reps first (top+2), then one step.
    const goal = top + REPS_FIRST_EXTRA;
    if (streak(sameStats, (s) => s.minReps >= goal) >= 2) {
      return { action: 'increase', weight: round2(last.weight + step), reps: range.min, ...base, reason: { code: 'readyTwice', reps: goal, from: last.weight } };
    }
    if (last.minReps >= goal) return { action: 'hold', weight: last.weight, reps: goal, ...base, reason: { code: 'oneMore', kind: 'weight', reps: goal } };
    if (nTop >= 2) return { action: 'hold', weight: last.weight, reps: goal, ...base, reason: { code: 'repsFirst', reps: goal, extra: REPS_FIRST_EXTRA, from: last.weight, step } };
    if (nTop === 1) return { action: 'hold', weight: last.weight, reps: top, ...base, reason: { code: 'oneMore', kind: 'weight', reps: top } };
    return building();
  }

  if (last.minReps >= top + 2) {
    return { action: 'increase', weight: round2(last.weight + inc), reps: range.min, ...base, reason: { code: 'topPlusTwo', reps: last.minReps, from: last.weight } };
  }
  if (nTop >= 2) {
    return { action: 'increase', weight: round2(last.weight + inc), reps: range.min, ...base, reason: { code: 'readyTwice', reps: top, from: last.weight } };
  }
  if (nTop === 1) return { action: 'hold', weight: last.weight, reps: top, ...base, reason: { code: 'oneMore', kind: 'weight', reps: top } };
  return building();
}

// Prefill for today's sets: what the user did last time in THIS range
// ("וכל פעם לשמור את המשקל מהאימון הקודם"). Build sessions only.
//   same-range session → its weights and reps per set
//   only other ranges   → the latest build weight on every set, reps: null (= keep the screen's default)
//   deload / return     → those weights lowered (90 % / −10 %), reps at the bottom of the range
// The list is stretched / cut to `setCount` (repeating the last set). null → nothing to prefill.
// `name` (optional, additive) rounds the lowered weights to the real equipment step.
export function prefillSets({ perf, targetReps, setCount = null, phase = 'build', name = null } = {}) {
  if (!perf) return null;
  const recent = Array.isArray(perf.recent) ? perf.recent
    : (Array.isArray(perf.sets) ? [{ date: perf.date, sets: perf.sets }] : []);
  const { same, anyBuild } = sessionsFor(recent, targetReps);
  const range = parseRepRange(targetReps);
  let rows;
  if (same[0]) {
    rows = same[0].sets
      .filter((s) => s && ((num(s.reps) || 0) > 0 || (num(s.durationSec) || 0) > 0))
      .map((s) => ({
        weight: s.weight ?? null,
        reps: (num(s.reps) || 0) > 0 ? num(s.reps) : null,
        ...((num(s.durationSec) || 0) > 0 ? { durationSec: num(s.durationSec) } : {}),
      }));
  } else if (anyBuild[0]) {
    const st = repStats(anyBuild[0]);
    const t = timeStats(anyBuild[0]);
    rows = [{ weight: st ? st.weight : null, reps: null, ...(t && !st ? { durationSec: t.time } : {}) }];
  } else return null;
  if (rows.length === 0) return null;

  if (phase === 'deload' || phase === 'return') {
    rows = rows.map((r) => ({
      ...r,
      weight: r.weight > 0 ? (phase === 'deload' ? deloadLoad(name, r.weight) : (lowerLoad(name, r.weight) ?? r.weight)) : r.weight,
      reps: range ? range.min : r.reps,
    }));
  }
  const n = num(setCount) > 0 ? Math.round(num(setCount)) : rows.length;
  return Array.from({ length: n }, (_, i) => ({ ...rows[Math.min(i, rows.length - 1)] }));
}

// The finish screen's "בפעם הבאה" card (task 5): every exercise just done is
// judged as if it were the newest same-range build session. Returns the ones
// whose next suggestion goes up (increase / added set → 'increase', harder
// variant → 'harder') and those one session away (reason oneMore → 'oneMore').
// A deload or return week returns [] (those sessions never count, R5 / D2).
export function planNextTime({ exercises, performances, phase = 'build', location = 'gym', userEquipment = null, now = Date.now() } = {}) {
  if ((phase ?? 'build') !== 'build') return [];
  const nowMs = timeOf(now) ?? Date.now();
  const date = new Date(nowMs).toISOString();
  const out = [];
  for (const ex of exercises || []) {
    if (!ex?.name) continue;
    const mode = ex.mode === 'time' ? 'time' : 'reps';
    const planned = Array.isArray(ex.sets) ? ex.sets : [];
    const done = planned.filter((s) => s && s.done);
    const today = {
      date, targetReps: ex.targetReps ?? null, phase: 'build', tooHard: ex.tooHard === true,
      sets: done.map((s) => ({ reps: s.reps ?? null, weight: s.weight ?? null, durationSec: s.durationSec ?? null })),
    };
    if (!hasRealSets(today)) continue;
    const prior = Array.isArray(performances?.[ex.name]?.recent) ? performances[ex.name].recent : [];
    const rec = recommend({
      recent: [today, ...prior], targetReps: ex.targetReps, name: ex.name, mode, location, userEquipment,
      phase: 'build', now: nowMs, setCount: planned.length || null,
    });
    if (!rec) continue;
    const kind = rec.action === 'harder' ? 'harder'
      : (rec.action === 'increase' || rec.action === 'addSet') ? 'increase'
        : rec.reason?.code === 'oneMore' ? 'oneMore' : null;
    if (!kind) continue;
    out.push({
      name: ex.name, kind, weight: rec.weight, reps: rec.reps, perHand: rec.perHand, reason: rec.reason,
      ...(rec.durationSec != null ? { durationSec: rec.durationSec } : {}),
      ...(rec.sets != null ? { sets: rec.sets } : {}),
      ...(rec.harder ? { harder: rec.harder } : {}),
    });
  }
  return out;
}

// A short night the user approved (see sleepAdvice.mjs): take one weight step off
// the suggestion. Still only a suggestion — nothing is applied until the user
// taps it. Bodyweight and already-lowered suggestions are left alone, and an
// "increase" simply becomes "stay where you were" (one step down from the bump).
// With a library name (2nd argument, or rec.name) the step is the real equipment
// step; otherwise the old weightStep.
export function easeForSleep(rec, name = rec?.name ?? null) {
  if (!rec || !(rec.weight > 0) || ['decrease', 'deload', 'return', 'first'].includes(rec.action)) return rec;
  const real = known(name);
  const step = real ? stepFor(name, rec.weight - 0.01) : weightStep(rec.weight - 0.01);
  const eased = Math.max(0, real ? round2(rec.weight - step) : roundHalf(rec.weight - step));
  if (!(eased < rec.weight)) return rec;
  return { ...rec, weight: eased, reason: { code: 'sleepEase', from: rec.weight, base: rec.reason?.code } };
}

// ── "too hard" flags (unsaved session only) and the on/off preference ──
// Flags live per user under `areto:adapt:tooHard:<userId>` (no user id →
// suffix 'anon'). They only bridge the gap until the workout is saved: then the
// flag travels with the workout (exercises[].tooHard) and clearTooHard() drops
// it here. The old shared key `areto:adapt:tooHard` (1.3.10 and earlier, no
// user id) is removed on first use and never read.
const LEGACY_FLAGS_KEY = 'areto:adapt:tooHard';
const PREF_KEY = 'areto:adapt:enabled';
export const tooHardKey = (userId) => `${LEGACY_FLAGS_KEY}:${userId != null && String(userId) !== '' ? String(userId) : 'anon'}`;

// C11 form: { userId, storage, now }. The 1.3.10 positional form (storage, now)
// still works so a caller in the middle of migrating does not break (it lands on 'anon').
function flagOpts(arg, legacyNow) {
  if (arg && typeof arg.getItem === 'function') return { storage: arg, userId: null, now: legacyNow };
  const o = arg || {};
  return { storage: o.storage ?? globalThis.localStorage, userId: o.userId ?? null, now: o.now ?? legacyNow };
}
function readFlags(storage, userId) {
  try {
    if (storage.getItem(LEGACY_FLAGS_KEY) !== null) {
      if (typeof storage.removeItem === 'function') storage.removeItem(LEGACY_FLAGS_KEY);
      else storage.setItem(LEGACY_FLAGS_KEY, '{}');
    }
  } catch { /* ignore */ }
  try {
    const all = JSON.parse(storage.getItem(tooHardKey(userId)) || '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch { return {}; }
}
function writeFlags(storage, userId, all) {
  try {
    const key = tooHardKey(userId);
    if (Object.keys(all).length === 0 && typeof storage.removeItem === 'function') storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(all));
  } catch { /* ignore */ }
}

export function isAdaptEnabled(storage = globalThis.localStorage) {
  try { return storage.getItem(PREF_KEY) !== '0'; } catch { return true; }
}
export function setAdaptEnabled(on, storage = globalThis.localStorage) {
  try { storage.setItem(PREF_KEY, on ? '1' : '0'); } catch { /* ignore */ }
}
export function markTooHard(name, opts, legacyNow) {
  const { storage, userId, now } = flagOpts(opts, legacyNow);
  const all = readFlags(storage, userId);
  const at = new Date(now ?? Date.now());
  if (!Number.isFinite(at.getTime())) return;
  all[name] = at.toISOString();
  writeFlags(storage, userId, all);
}
// Put a "too hard" flag back to what it was (Undo of an "easier version" swap):
// a previous ISO date restores it, null removes it.
export function restoreTooHard(name, previous, opts) {
  const { storage, userId } = flagOpts(opts);
  const all = readFlags(storage, userId);
  if (previous) all[name] = previous; else delete all[name];
  writeFlags(storage, userId, all);
}
export function tooHardAtFor(name, opts) {
  const { storage, userId } = flagOpts(opts);
  return readFlags(storage, userId)[name] || null;
}
// After a successful save: the flags now live in the saved workout.
export function clearTooHard(names, opts) {
  const { storage, userId } = flagOpts(opts);
  const all = readFlags(storage, userId);
  for (const n of Array.isArray(names) ? names : [names]) delete all[n];
  writeFlags(storage, userId, all);
}

// ── One sentence for the UI, in the user's language ─────────────────────
// Facts about what the user did and what comes next only: no promises about results.
const heName = (n) => String(n ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim() || String(n ?? '');
const enName = (n) => (String(n ?? '').match(/\(([^)]+)\)\s*$/) || [])[1] || String(n ?? '');

// `fmtLift` (optional) writes a lift weight in the person's unit: u.lift from UnitsContext. Without it the weight is kg.
export function explain(rec, isHe, fmtLift) {
  const r = rec?.reason;
  if (!r) return '';
  const kg = isHe ? 'ק״ג' : 'kg';
  const hand = rec.perHand ? (isHe ? ' לכל יד' : ' per hand') : '';
  const load = (w) => `${typeof fmtLift === 'function' ? fmtLift(w) : `${w} ${kg}`}${hand}`;
  const ex = (n) => (isHe ? heName(n) : enName(n));
  const timedRec = r.kind === 'time';
  switch (r.code) {
    case 'readyTwice': return isHe ? `פעמיים ברצף הגעת ל-${r.reps} חזרות בכל הסטים עם ${load(r.from)}` : `Twice in a row you hit ${r.reps} reps on every set at ${load(r.from)}`;
    case 'topPlusTwo': return isHe ? `הגעת ל-${r.reps} חזרות בכל הסטים עם ${load(r.from)}, מעל הטווח, אז אפשר לעלות כבר עכשיו` : `You hit ${r.reps} reps on every set at ${load(r.from)}, above the range, so you can go up now`;
    case 'oneMore':
      if (r.kind === 'weight' || (!r.kind && rec.weight > 0)) return isHe ? 'עוד אימון אחד כזה ועולים במשקל' : 'One more session like this and the weight goes up';
      return isHe ? 'עוד אימון אחד כזה ועולים שלב' : 'One more session like this and you move up a step';
    case 'repsFirst': return isHe ? 'הקפיצה הבאה גדולה מדי, אז קודם עוד 2 חזרות' : 'The next weight jump is too big, so first 2 more reps';
    case 'harder': return isHe ? `הגעת לראש הטווח (${r.reps} חזרות) בכל הסטים. נסה גרסה קשה יותר: ${ex(r.name)}` : `You reached the top of the range (${r.reps} reps) on every set. Try a harder version: ${ex(r.name)}`;
    case 'bwAddRep': return isHe ? `עשית ${r.reps} חזרות בכל הסטים. הפעם נסה ${r.to}` : `You did ${r.reps} reps on every set. This time try ${r.to}`;
    case 'bwAddSet': return isHe ? `הגעת ל-${r.reps} חזרות בכל הסטים, אז מוסיפים סט: ${r.sets} סטים` : `You reached ${r.reps} reps on every set, so add a set: ${r.sets} sets`;
    case 'atMax':
      if (timedRec) return isHe ? `החזקת ${r.sec} שניות, הגבול שלנו לתרגיל הזה. אפשר להמשיך כך או להחליף לתרגיל מאתגר יותר` : `You held ${r.sec} s, our limit for this exercise. Keep it there or swap to a more challenging exercise`;
      return isHe ? `${r.sets} סטים של ${r.reps} חזרות: הגבול שלנו לתרגיל הזה. אפשר להמשיך כך או להחליף לתרגיל מאתגר יותר` : `${r.sets} sets of ${r.reps} reps: our limit for this exercise. Keep it there or swap to a more challenging exercise`;
    case 'timeAdd': return isHe ? `החזקת ${r.fromSec} שניות בכל הסטים. הפעם ${r.toSec} שניות` : `You held ${r.fromSec} s on every set. This time ${r.toSec} s`;
    case 'timeHarder': return isHe ? `פעמיים ברצף החזקת ${r.sec} שניות. נסה גרסה קשה יותר: ${ex(r.name)}` : `Twice in a row you held ${r.sec} s. Try a harder version: ${ex(r.name)}`;
    case 'plateau': return isHe ? 'תקוע 3 אימונים: נוריד 10% ונבנה חזרה' : 'Stuck for 3 sessions: down 10%, then build back up';
    case 'deload':
      if (timedRec) return isHe ? 'שבוע קל: קצת פחות זמן, כדי להתאושש' : 'Light week: a little less time, to recover';
      if (rec.weight > 0) return isHe ? `שבוע קל: 90% מהמשקל הרגיל (${load(r.from)}) ופחות חזרות, כדי להתאושש` : `Light week: 90% of your usual weight (${load(r.from)}) and fewer reps, to recover`;
      return isHe ? 'שבוע קל: פחות חזרות, כדי להתאושש' : 'Light week: fewer reps, to recover';
    case 'return':
      if (timedRec) return isHe ? 'חוזרים אחרי הפסקה: 10% פחות זמן מהפעם האחרונה, ובונים חזרה' : 'Back after a break: 10% less time than last time, then build back up';
      if (rec.weight > 0) return isHe ? `חוזרים אחרי הפסקה: 10% פחות מ-${load(r.from)}, ובונים חזרה` : `Back after a break: 10% less than ${load(r.from)}, then build back up`;
      return isHe ? 'חוזרים אחרי הפסקה: מתחילים מתחתית הטווח ובונים חזרה' : 'Back after a break: start at the bottom of the range and build back up';
    case 'firstInRange':
      if (timedRec || r.max == null) return isHe ? 'פעם ראשונה בטווח הזה: התחלנו ממה שעשית בפעם הקודמת. מהאימון הבא נציע לבד.' : "First time in this range: we started from what you did last time. From the next workout we'll suggest it for you.";
      return isHe
        ? `פעם ראשונה בטווח ${r.min}-${r.max}: התחלנו מהמשקל של הפעם הקודמת. בחר משקל שאיתו תגיע ל-${r.max} חזרות ועוד יישארו לך 2–3 בבטן. מהאימון הבא נציע לבד.`
        : `First time in the ${r.min}-${r.max} range: we started from your last weight. Pick a weight you can do ${r.max} reps with and still have 2–3 left in the tank. From the next workout we'll suggest it for you.`;
    case 'firstEver':
      if (timedRec) return isHe ? 'בחר זמן שתוכל להחזיק בכל הסטים בלי לאבד צורה. מהאימון הבא נציע לבד.' : "Pick a time you can hold on every set with good form. From the next workout we'll suggest it for you.";
      if (r.max == null) return isHe ? 'בחר משקל שאיתו יישארו לך 2–3 חזרות בבטן. מהאימון הבא נציע לבד.' : "Pick a weight that leaves 2–3 reps in the tank. From the next workout we'll suggest it for you.";
      return isHe ? `בחר משקל שאיתו תגיע ל-${r.max} חזרות ועוד יישארו לך 2–3 בבטן. מהאימון הבא נציע לבד.` : `Pick a weight you can do ${r.max} reps with and still have 2–3 left in the tank. From the next workout we'll suggest it for you.`;
    // codes kept from the 1.3.x engine (old suggestions still explain themselves)
    case 'topRange': return isHe ? `הגעת ל-${r.reps} חזרות בכל הסטים עם ${load(r.from)}` : `You hit ${r.reps} reps on every set at ${load(r.from)}`;
    case 'topRangeBodyweight': return isHe ? `עשית ${r.reps} חזרות בכל הסטים. אפשר להוסיף חזרה` : `You did ${r.reps} reps on every set. Add one`;
    case 'tooHard': return isHe ? 'סימנת שהתרגיל היה קשה מדי, אז מורידים קצת' : 'You flagged it as too hard, so a little lighter';
    case 'missedTwice': return isHe ? 'פעמיים ברציפות לא הגעת למינימום החזרות, אז מורידים קצת' : 'You missed the minimum reps twice in a row, so a little lighter';
    case 'sleepEase': return isHe ? `בגלל השינה הקצרה, צעד אחד קל יותר מ-${load(r.from)}` : `Because of the short sleep, one step lighter than ${load(r.from)}`;
    case 'missedOnce': return isHe ? 'בפעם שעברה לא הגעת למינימום החזרות. נשארים באותו משקל' : 'You missed the minimum reps last time. Same weight';
    case 'building':
      if (!(rec.weight > 0)) return isHe ? 'חזרה אחת יותר מפעם שעברה' : 'One more rep than last time';
      return isHe ? 'אותו משקל, חזרה אחת יותר מפעם שעברה' : 'Same weight, one more rep than last time';
    default: return isHe ? 'אותו משקל, חזרה אחת יותר מפעם שעברה' : 'Same weight, one more rep than last time';
  }
}
