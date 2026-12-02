// End-of-block summary ("סיכום בלוק N", task 10, contract C8). Pure: no DB, no clock
// except the `now` passed in. server/utils/programService.js loads the block's
// workouts and stores the result once per block in TrainingProgram.reviews.
//
// Real data only — no projections, no promises (spec work rules). Everything here
// is a count or a difference of numbers the user actually logged.
//
// buildBlockReview({ blockIndex, workouts, weeks, workoutsPerWeek, weighIns,
//                    weeklyWeightTarget, nextBlock, now }) -> REVIEW
//   workouts            that block's workouts (Workout.blockIndex === blockIndex), any order,
//                       { date, phase, exercises: [{ name, reps, mode, muscleGroup, tooHard, setLog }] }
//   weeks               the block's counted weeks (programService: distinct local weeks of its
//                       non-return workouts)
//   workoutsPerWeek     profile.workoutsPerWeek (falls back to 4, the plan default)
//   weighIns            [{ date, weight }] within the block (may be empty)
//   weeklyWeightTarget  the EXISTING weekly target (calculateWeeklyWeightTarget), echoed as is
//   nextBlock           { blockIndex, blockLength, deloadPlanned, experience, goal?, changes?, fromExperience?, levelUp? }
//
// REVIEW = {
//   blockIndex, createdAt (ISO), weeks, workoutsDone, workoutsPlanned, adherencePct,
//   weightIncreases, mainLifts: [{ name, startE1rm, endE1rm, changePct }] (≤ 3),
//   bodyWeight: { start, end, change, weeklyTarget, weeks } | null,
//   nextBlock: { blockIndex, blockLength, deloadPlanned, experience, changes: [codes] }
// }
//
// Rules:
// - workoutsDone: the block's workouts that are not made only of "too hard" placeholders (C3), each
//   counted once. 'return' workouts are left out, because the return week is not counted in the
//   block (D2) and so is not in `weeks` / workoutsPlanned either.
// - workoutsPlanned = weeks × workoutsPerWeek; adherencePct = round(done / planned × 100), capped at
//   100 (0 when nothing was planned). Consistency is the main factor (R3).
// - Weight and e1RM comparisons use BUILD sessions only: deload weeks lower the load on purpose (R5)
//   and return weeks start 10% lighter (D2), so they never count as a drop or a gain.
// - weightIncreases: exercises whose top working weight (strength.js topSet) in the LAST build
//   session of a rep range is higher than in the FIRST build session of that same range in the block
//   (ranges compared like the client's parseRepRange, so "8-12" = "8–12 חזרות"). An exercise counts
//   once even if it went up in two ranges. Sessions without a planned range are not compared.
// - mainLifts: up to 3 multi-joint exercises (exerciseCategory.isCompound), most frequent first
//   (ties: the one done first in the block), with the best e1RM (Epley, ≤12 reps, D4) of the first
//   and last build session that has one, both in the SAME rep range (the exercise's range with the
//   most such sessions) because Epley reads lower at higher reps. An exercise needs ≥2 such
//   sessions, otherwise there is no change to show; exercises without any e1RM are skipped.
// - bodyWeight: only with ≥2 valid weigh-ins → first and last by date; `weeks` is the span between
//   them (1 decimal) so the change can be read against the weekly target. Otherwise null.
// - nextBlock.changes (codes for the "בבלוק הבא" line; the client words them):
//     'baseVolume'    the new block starts again at the base sets; the extra set returns from week 3 (D3)
//     'deloadPlanned' the new block ends with a planned light week (D1, R5)
//     'levelUp'       the new block uses a higher experience level (task 9, takes effect from the next block)
//   When the caller passes nextBlock.changes as an array it is used as is; otherwise the codes are
//   derived: 'baseVolume' unless nextBlock.goal === 'maintain' (D3: maintain gets no volume
//   increase, so there is nothing to return from), 'deloadPlanned' when deloadPlanned, 'levelUp' when
//   nextBlock.levelUp is true or nextBlock.fromExperience differs from nextBlock.experience.
//   nextBlock.goal / fromExperience / levelUp are inputs only; the stored nextBlock keeps the C8 fields.

const { doneSets, topSet, bestE1rm } = require('./strength');
const { isCompound: defaultIsCompound } = require('./exerciseCategory');

const MAIN_LIFTS = 3;
const DAY_MS = 86400000;

const round1 = (n) => Math.round(n * 10) / 10;
const phaseOf = (w) => (w && w.phase) || 'build';

// Same parsing as the client parseRepRange (client/src/lib/workoutAdapt.mjs) → "min-max" key or null.
function rangeKey(str) {
  if (typeof str !== 'string') return null;
  const range = str.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (range) {
    const a = parseInt(range[1], 10);
    const b = parseInt(range[2], 10);
    return `${Math.min(a, b)}-${Math.max(a, b)}`;
  }
  const one = str.match(/(\d+)/);
  return one ? `${one[1]}-${one[1]}` : null;
}

// A set that really happened: reps (strength.js doneSets) or a completed timed hold.
function realSetCount(ex) {
  return (ex.setLog || []).filter((s) => s && s.done && ((s.reps > 0) || (s.durationSec > 0))).length;
}

// C3 placeholder: flagged "too hard" and nothing done in it.
function isPlaceholder(ex) {
  return !!ex && ex.tooHard === true && realSetCount(ex) === 0;
}

function isRealWorkout(w) {
  const exercises = (w && w.exercises) || [];
  if (exercises.length === 0) return true; // a logged workout without exercise detail still happened
  return exercises.some((ex) => ex && !isPlaceholder(ex));
}

const time = (d) => new Date(d).getTime();

function buildBlockReview({
  blockIndex,
  workouts,
  weeks,
  workoutsPerWeek,
  weighIns,
  weeklyWeightTarget = null,
  nextBlock = null,
  now = new Date(),
  isCompound = defaultIsCompound, // injectable for tests
} = {}) {
  const list = (Array.isArray(workouts) ? workouts : [])
    .filter((w) => w && w.date && Number.isFinite(time(w.date)))
    .sort((a, b) => time(a.date) - time(b.date));

  // ── Adherence (R3: consistency) ──
  const counted = list.filter((w) => phaseOf(w) !== 'return' && isRealWorkout(w));
  const weekCount = Math.max(0, Math.floor(Number(weeks) || 0));
  const perWeek = Number(workoutsPerWeek) > 0 ? Number(workoutsPerWeek) : 4;
  const workoutsDone = counted.length;
  const workoutsPlanned = weekCount * perWeek;
  const adherencePct = workoutsPlanned > 0 ? Math.min(100, Math.round((workoutsDone / workoutsPlanned) * 100)) : 0;

  // ── Build sessions per exercise (R5 / D2: deload and return never compared) ──
  // name → [{ date, range, top, e1rm }] in date order; one entry per workout.
  const sessionsByName = new Map();
  const firstSeen = new Map();
  for (const w of list) {
    if (phaseOf(w) !== 'build') continue;
    const perWorkout = new Map();
    for (const ex of w.exercises || []) {
      if (!ex || !ex.name || isPlaceholder(ex)) continue;
      const sets = doneSets(ex.setLog);
      if (!sets.length) continue;
      const entry = perWorkout.get(ex.name) || { sets: [], range: rangeKey(ex.reps) };
      entry.sets.push(...sets);
      perWorkout.set(ex.name, entry);
    }
    for (const [name, entry] of perWorkout) {
      if (!sessionsByName.has(name)) {
        sessionsByName.set(name, []);
        firstSeen.set(name, time(w.date));
      }
      sessionsByName.get(name).push({
        date: w.date,
        range: entry.range,
        top: topSet(entry.sets),
        e1rm: bestE1rm(entry.sets),
      });
    }
  }

  // ── Weight increases: first vs last build session of the same range ──
  let weightIncreases = 0;
  for (const sessions of sessionsByName.values()) {
    const byRange = new Map();
    for (const s of sessions) {
      if (!s.range || !s.top) continue;
      if (!byRange.has(s.range)) byRange.set(s.range, []);
      byRange.get(s.range).push(s);
    }
    let increased = false;
    for (const rs of byRange.values()) {
      if (rs.length >= 2 && rs[rs.length - 1].top.weight > rs[0].top.weight) increased = true;
    }
    if (increased) weightIncreases += 1;
  }

  // ── Main lifts: multi-joint, most frequent, e1RM first → last build session ──
  const candidates = [];
  for (const [name, sessions] of sessionsByName) {
    if (!isCompound(name)) continue;
    // Same rep range only: Epley reads lower at higher reps, so a 12-15 day after an 8-10 day would
    // look like a loss. Take the range with the most e1RM sessions (ties: the one done first).
    const byRange = new Map();
    for (const s of sessions) {
      if (s.e1rm === null) continue;
      const k = s.range || '';
      if (!byRange.has(k)) byRange.set(k, []);
      byRange.get(k).push(s);
    }
    let withE1rm = [];
    for (const rs of byRange.values()) if (rs.length > withE1rm.length) withE1rm = rs;
    if (withE1rm.length < 2) continue;
    const startE1rm = withE1rm[0].e1rm;
    const endE1rm = withE1rm[withE1rm.length - 1].e1rm;
    candidates.push({
      name,
      frequency: sessions.length,
      first: firstSeen.get(name),
      startE1rm,
      endE1rm,
      changePct: round1(((endE1rm - startE1rm) / startE1rm) * 100),
    });
  }
  candidates.sort((a, b) => b.frequency - a.frequency || a.first - b.first);
  const mainLifts = candidates
    .slice(0, MAIN_LIFTS)
    .map(({ name, startE1rm, endE1rm, changePct }) => ({ name, startE1rm, endE1rm, changePct }));

  // ── Body weight (only with ≥2 real weigh-ins) ──
  const ins = (Array.isArray(weighIns) ? weighIns : [])
    .filter((x) => x && Number(x.weight) > 0 && x.date && Number.isFinite(time(x.date)))
    .sort((a, b) => time(a.date) - time(b.date));
  let bodyWeight = null;
  if (ins.length >= 2) {
    const first = ins[0];
    const last = ins[ins.length - 1];
    bodyWeight = {
      start: Number(first.weight),
      end: Number(last.weight),
      change: round1(Number(last.weight) - Number(first.weight)),
      weeklyTarget: weeklyWeightTarget ?? null,
      weeks: round1((time(last.date) - time(first.date)) / (7 * DAY_MS)),
    };
  }

  return {
    blockIndex,
    createdAt: new Date(now).toISOString(),
    weeks: weekCount,
    workoutsDone,
    workoutsPlanned,
    adherencePct,
    weightIncreases,
    mainLifts,
    bodyWeight,
    nextBlock: describeNextBlock(nextBlock, blockIndex),
  };
}

function describeNextBlock(next, blockIndex) {
  const n = next || {};
  let changes;
  if (Array.isArray(n.changes)) {
    changes = n.changes.slice();
  } else {
    // D3: goal 'maintain' never adds the extra set, so "back to base" would mean nothing there.
    changes = n.goal === 'maintain' ? [] : ['baseVolume'];
    if (n.deloadPlanned) changes.push('deloadPlanned');
    if (n.levelUp === true || (n.fromExperience && n.experience && n.fromExperience !== n.experience)) {
      changes.push('levelUp');
    }
  }
  return {
    blockIndex: n.blockIndex ?? (Number.isFinite(blockIndex) ? blockIndex + 1 : null),
    blockLength: n.blockLength ?? null,
    deloadPlanned: n.deloadPlanned ?? null,
    experience: n.experience ?? null,
    changes,
  };
}

module.exports = { buildBlockReview, rangeKey, NEXT_BLOCK_CHANGES: ['baseVolume', 'deloadPlanned', 'levelUp'] };
