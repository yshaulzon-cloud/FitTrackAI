// Applies the current program week to the weekly plan (contract C7, task 7). Pure; never mutates its input.
// Runs after applyPlanSwaps:
//   applyProgramWeek(applyPlanSwaps(generateWorkoutPlan(...), planSwaps), status, profile)
//
// status: STATUS from trainingProgram.programStatus (C5): started, phase, weekInBlock, effectiveExperience.
//
// Rules:
// - Not started → the plan as is (same object).
// - Build week, weeks 1–2 of a block → base sets (a new block starts from base again).
// - Build week 3+ (D3, product default): +1 set on the FIRST exercise of each muscleGroup on every non-cardio
//   day (strength / hypertrophy), while that muscle's weekly sets (summed over all days of the plan) stay
//   ≤ the cap {beginner 12, intermediate 16, advanced 20}. Base ≈10 sets/muscle/week (R3), so the cap leaves
//   room to grow without piling on volume; days are processed in order and adding stops for a muscle once the
//   next set would pass the cap. A base already above the cap gets nothing (never removed).
//   goal 'maintain' never gets extra sets (its plan is deliberately minimal volume).
// - Deload week (R5: fewer sets, same exercises): sets = ceil(sets / 2), min 1, on non-cardio days.
//   Whether a maintain user deloads at all is decided by status.phase (plateau only), not here.
// - Return week (back after a break, D2): sets unchanged, exercises marked so the client lowers the load.
// - Cardio days are never touched. `reps` is never changed: the client derives the bottom of the range itself,
//   so rep-range matching (task 1) stays stable.
// Every exercise this layer marks gets baseSets (its original sets) and programNote
// ('extraSet' | 'deload' | 'return'). In deload/return weeks every exercise of a non-cardio day is marked,
// even when ceil(1/2) leaves its sets at 1, because the client also adjusts reps/weight from the note.

const VOLUME_CAPS = { beginner: 12, intermediate: 16, advanced: 20 };
const EXTRA_SET_FROM_WEEK = 3;

function isCardioDay(day) {
  return !!day && day.type === 'cardio';
}

function capFor(status, profile) {
  const level = (status && status.effectiveExperience) || (profile && profile.experience);
  return VOLUME_CAPS[level] || VOLUME_CAPS.beginner;
}

function cloneDays(plan) {
  return (plan.days || []).map((day) => ({
    ...day,
    exercises: (day.exercises || []).map((ex) => ({ ...ex })),
  }));
}

function weeklySetsByMuscle(days) {
  const totals = {};
  for (const day of days) {
    for (const ex of day.exercises) {
      if (!ex.muscleGroup) continue;
      totals[ex.muscleGroup] = (totals[ex.muscleGroup] || 0) + (Number(ex.sets) || 0);
    }
  }
  return totals;
}

function addExtraSets(days, cap) {
  const totals = weeklySetsByMuscle(days);
  const stopped = new Set();
  for (const day of days) {
    if (isCardioDay(day)) continue;
    const seenToday = new Set();
    for (const ex of day.exercises) {
      const m = ex.muscleGroup;
      if (!m || seenToday.has(m)) continue;
      seenToday.add(m);
      if (stopped.has(m)) continue;
      if (totals[m] + 1 > cap) { stopped.add(m); continue; }
      totals[m] += 1;
      ex.baseSets = ex.sets;
      ex.sets = ex.sets + 1;
      ex.programNote = 'extraSet';
    }
  }
}

function markAll(days, note, setsFn) {
  for (const day of days) {
    if (isCardioDay(day)) continue;
    for (const ex of day.exercises) {
      ex.baseSets = ex.sets;
      ex.sets = setsFn(ex.sets);
      ex.programNote = note;
    }
  }
}

function applyProgramWeek(plan, status, profile) {
  if (!plan || !Array.isArray(plan.days)) return plan;
  if (!status || !status.started) return plan;

  const phase = status.phase || 'build';
  const goal = profile && profile.goal;

  if (phase === 'build') {
    if (!(status.weekInBlock >= EXTRA_SET_FROM_WEEK) || goal === 'maintain') return plan;
    const days = cloneDays(plan);
    addExtraSets(days, capFor(status, profile));
    return { ...plan, days };
  }
  if (phase === 'deload') {
    const days = cloneDays(plan);
    markAll(days, 'deload', (sets) => Math.max(1, Math.ceil((Number(sets) || 0) / 2)));
    return { ...plan, days };
  }
  if (phase === 'return') {
    const days = cloneDays(plan);
    markAll(days, 'return', (sets) => sets);
    return { ...plan, days };
  }
  return plan;
}

module.exports = { applyProgramWeek, VOLUME_CAPS, EXTRA_SET_FROM_WEEK };
