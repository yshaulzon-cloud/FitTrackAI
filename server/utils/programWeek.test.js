const test = require('node:test');
const assert = require('node:assert');
const { generateWorkoutPlan } = require('./calculations');
const { applyProgramWeek, VOLUME_CAPS } = require('./programWeek');

const PROFILE = { goal: 'bulk', workoutsPerWeek: 4, experience: 'intermediate' };
const basePlan = () => generateWorkoutPlan(PROFILE);
const status = (over) => ({ started: true, phase: 'build', weekInBlock: 1, blockIndex: 1, effectiveExperience: 'intermediate', ...over });
const clone = (x) => JSON.parse(JSON.stringify(x));

function setsByMuscle(plan) {
  const t = {};
  for (const day of plan.days) for (const ex of day.exercises) t[ex.muscleGroup] = (t[ex.muscleGroup] || 0) + ex.sets;
  return t;
}

// The reference rule (D3), written out independently: first exercise of each muscle per non-cardio day.
function expectedExtra(plan, cap) {
  const totals = setsByMuscle(plan);
  const out = [];
  plan.days.forEach((day, di) => {
    if (day.type === 'cardio') return;
    const seen = new Set();
    day.exercises.forEach((ex, ei) => {
      if (seen.has(ex.muscleGroup)) return;
      seen.add(ex.muscleGroup);
      if (totals[ex.muscleGroup] + 1 <= cap) { totals[ex.muscleGroup] += 1; out.push(`${di}:${ei}`); }
    });
  });
  return out;
}

test('the test plan is an intermediate 4×/week split with strength and hypertrophy days', () => {
  const plan = basePlan();
  assert.equal(plan.days.length, 4);
  assert.deepEqual(plan.days.map((d) => d.type), ['strength', 'strength', 'hypertrophy', 'hypertrophy']);
});

test('not started → the same plan', () => {
  const plan = basePlan();
  assert.equal(applyProgramWeek(plan, null, PROFILE), plan);
  assert.equal(applyProgramWeek(plan, { started: false, phase: 'deload', weekInBlock: 5 }, PROFILE), plan);
});

test('weeks 1–2 of a build block = base', () => {
  const plan = basePlan();
  assert.deepEqual(applyProgramWeek(plan, status({ weekInBlock: 1 }), PROFILE), plan);
  assert.deepEqual(applyProgramWeek(plan, status({ weekInBlock: 2 }), PROFILE), plan);
  // a new block starts from base again
  assert.deepEqual(applyProgramWeek(plan, status({ weekInBlock: 1, blockIndex: 3 }), PROFILE), plan);
});

test('week 3: +1 set on the first exercise of each muscle per strength/hypertrophy day, within the cap', () => {
  const plan = basePlan();
  const out = applyProgramWeek(plan, status({ weekInBlock: 3 }), PROFILE);
  const changed = [];
  out.days.forEach((day, di) => day.exercises.forEach((ex, ei) => {
    const orig = plan.days[di].exercises[ei];
    assert.equal(ex.reps, orig.reps);
    assert.equal(ex.name, orig.name);
    if (ex.programNote) {
      assert.equal(ex.programNote, 'extraSet');
      assert.equal(ex.baseSets, orig.sets);
      assert.equal(ex.sets, orig.sets + 1);
      changed.push(`${di}:${ei}`);
    } else {
      assert.equal(ex.sets, orig.sets);
      assert.equal(ex.baseSets, undefined);
    }
  }));
  assert.deepEqual(changed, expectedExtra(plan, VOLUME_CAPS.intermediate));
  assert.ok(changed.length > 0);
  // the first exercise of every day is the first of its muscle that day → it gets the set unless capped
  assert.equal(out.days[0].exercises[0].programNote, 'extraSet'); // Bench Press, chest 10 → 12
  // never more than one extra set per muscle per day
  for (const day of out.days) {
    const muscles = day.exercises.filter((e) => e.programNote).map((e) => e.muscleGroup);
    assert.equal(new Set(muscles).size, muscles.length);
  }
  // cap: no muscle that got a set ends above 16; legs (base 26 > 16) get nothing and lose nothing
  const before = setsByMuscle(plan);
  const after = setsByMuscle(out);
  for (const m of Object.keys(after)) {
    if (after[m] !== before[m]) assert.ok(after[m] <= 16, `${m}: ${after[m]}`);
  }
  assert.equal(after['רגליים'], before['רגליים']);
  assert.ok(before['רגליים'] > 16);
  // week 5 of the same block behaves like week 3 (the rule is "from week 3")
  assert.deepEqual(applyProgramWeek(plan, status({ weekInBlock: 5 }), PROFILE), out);
});

test('cap stops adding for a muscle mid-week (beginner 12) and never removes', () => {
  const plan = { days: [
    { day: 'A', type: 'strength', exercises: [{ name: 'Bench', sets: 4, reps: '8-10', muscleGroup: 'חזה' }, { name: 'Fly', sets: 3, reps: '12-15', muscleGroup: 'חזה' }] },
    { day: 'B', type: 'hypertrophy', exercises: [{ name: 'Incline', sets: 4, reps: '10-15', muscleGroup: 'חזה' }, { name: 'Row', sets: 3, reps: '8-10', muscleGroup: 'גב' }] },
    { day: 'C', type: 'strength', exercises: [{ name: 'Bench', sets: 3, reps: '8-10', muscleGroup: 'חזה' }] },
    { day: 'D', type: 'strength', exercises: [{ name: 'Squat', sets: 14, reps: '5-8', muscleGroup: 'רגליים' }] },
  ] };
  // chest 14 > 12 → nothing; back 3 → 4
  const beg = applyProgramWeek(plan, status({ weekInBlock: 3, effectiveExperience: 'beginner' }), { goal: 'bulk' });
  assert.deepEqual(beg.days.map((d) => d.exercises.map((e) => e.sets)), [[4, 3], [4, 4], [3], [14]]);
  // intermediate cap 16: chest 14 → day A +1 (15), day B +1 (16), day C would be 17 → stop
  const mid = applyProgramWeek(plan, status({ weekInBlock: 3, effectiveExperience: 'intermediate' }), { goal: 'bulk' });
  assert.deepEqual(mid.days.map((d) => d.exercises.map((e) => e.sets)), [[5, 3], [5, 4], [3], [15]]);
  assert.equal(mid.days[2].exercises[0].programNote, undefined);
  // the cap falls back to profile.experience when the status has none
  const fallback = applyProgramWeek(plan, status({ weekInBlock: 3, effectiveExperience: undefined }), { goal: 'bulk', experience: 'beginner' });
  assert.deepEqual(fallback, beg);
});

test('real beginner plan: every muscle stays within 12 or at its base', () => {
  const prof = { goal: 'bulk', workoutsPerWeek: 4, experience: 'beginner' };
  const plan = generateWorkoutPlan(prof);
  const out = applyProgramWeek(plan, status({ weekInBlock: 4, effectiveExperience: 'beginner' }), prof);
  const before = setsByMuscle(plan);
  const after = setsByMuscle(out);
  for (const m of Object.keys(after)) {
    assert.ok(after[m] <= 12 || after[m] === before[m], `${m}: ${before[m]} → ${after[m]}`);
  }
  const changed = [];
  out.days.forEach((day, di) => day.exercises.forEach((ex, ei) => { if (ex.programNote) changed.push(`${di}:${ei}`); }));
  assert.deepEqual(changed, expectedExtra(plan, 12));
});

test('deload: half the sets (ceil, min 1), reps unchanged, every exercise marked', () => {
  const plan = basePlan();
  const out = applyProgramWeek(plan, status({ phase: 'deload', weekInBlock: 6 }), PROFILE);
  out.days.forEach((day, di) => day.exercises.forEach((ex, ei) => {
    const orig = plan.days[di].exercises[ei];
    assert.equal(ex.sets, Math.max(1, Math.ceil(orig.sets / 2)));
    assert.equal(ex.reps, orig.reps);
    assert.equal(ex.baseSets, orig.sets);
    assert.equal(ex.programNote, 'deload');
  }));
  const one = applyProgramWeek({ days: [{ type: 'strength', exercises: [{ name: 'X', sets: 1, reps: '8', muscleGroup: 'גב' }, { name: 'Y', sets: 3, reps: '8', muscleGroup: 'גב' }] }] }, status({ phase: 'deload' }), PROFILE);
  assert.deepEqual(one.days[0].exercises.map((e) => e.sets), [1, 2]);
});

test('return week: sets unchanged, marked return', () => {
  const plan = basePlan();
  const out = applyProgramWeek(plan, status({ phase: 'return', weekInBlock: 3 }), PROFILE);
  out.days.forEach((day, di) => day.exercises.forEach((ex, ei) => {
    const orig = plan.days[di].exercises[ei];
    assert.equal(ex.sets, orig.sets);
    assert.equal(ex.baseSets, orig.sets);
    assert.equal(ex.programNote, 'return');
  }));
});

test('maintain: no extra sets in week 3; deload only when the status says so', () => {
  const prof = { goal: 'maintain', workoutsPerWeek: 4, experience: 'intermediate' };
  const plan = generateWorkoutPlan(prof);
  assert.deepEqual(applyProgramWeek(plan, status({ weekInBlock: 3 }), prof), plan);
  assert.deepEqual(applyProgramWeek(plan, status({ weekInBlock: 5 }), prof), plan);
  const del = applyProgramWeek(plan, status({ phase: 'deload', weekInBlock: 4 }), prof);
  assert.equal(del.days[0].exercises[0].programNote, 'deload');
});

test('cardio days are never touched (maintain 4× has one, with core work)', () => {
  const prof = { goal: 'maintain', workoutsPerWeek: 4, experience: 'intermediate' };
  const plan = generateWorkoutPlan(prof);
  const cardioIdx = plan.days.findIndex((d) => d.type === 'cardio');
  assert.ok(cardioIdx >= 0);
  for (const st of [status({ phase: 'deload' }), status({ phase: 'return' })]) {
    const out = applyProgramWeek(plan, st, prof);
    assert.deepEqual(out.days[cardioIdx], plan.days[cardioIdx]);
  }
  // a bulk plan with a cardio day, in week 3
  const cutProf = { goal: 'cut', workoutsPerWeek: 5, experience: 'advanced' };
  const cut = generateWorkoutPlan(cutProf);
  const ci = cut.days.findIndex((d) => d.type === 'cardio');
  assert.ok(ci >= 0);
  const out = applyProgramWeek(cut, status({ weekInBlock: 3, effectiveExperience: 'advanced' }), cutProf);
  assert.deepEqual(out.days[ci], cut.days[ci]);
  assert.ok(out.days.some((d) => d.exercises.some((e) => e.programNote === 'extraSet')));
});

test('the input plan is never mutated (incl. exercise objects shared between days)', () => {
  for (const prof of [PROFILE, { goal: 'maintain', workoutsPerWeek: 3, experience: 'beginner' }]) {
    const plan = generateWorkoutPlan(prof);
    const copy = clone(plan);
    for (const st of [status({ weekInBlock: 3 }), status({ phase: 'deload' }), status({ phase: 'return' })]) {
      applyProgramWeek(plan, st, prof);
      assert.deepEqual(plan, copy);
    }
  }
  assert.equal(applyProgramWeek(null, status({ weekInBlock: 3 }), PROFILE), null);
});
