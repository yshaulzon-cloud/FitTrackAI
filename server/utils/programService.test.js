// node --test utils/programService.test.js
// The pure modules (trainingProgram, programWeek, blockReview) and the models
// are replaced by stubs, so these tests check only the glue: the creation rule,
// the plan composition, the PROGRAM payload and idempotent reviews.
const test = require('node:test');
const assert = require('node:assert/strict');
const svc = require('./programService');
const { calculateWeeklyWeightTarget } = require('./calculations');

const BLOCK_RULES = {
  beginner: { buildWeeks: 6, plannedDeload: false },
  intermediate: { buildWeeks: 5, plannedDeload: true },
  advanced: { buildWeeks: 4, plannedDeload: true },
};

const PROFILE = {
  age: 30, height: 180, weight: 80, gender: 'male', goal: 'bulk',
  workoutsPerWeek: 4, experience: 'beginner', timezone: 'Asia/Jerusalem', planSwaps: [],
};

function baseStatus(over = {}) {
  return {
    started: true, startsAt: '2026-11-28T22:00:00.000Z', blockIndex: 1, weekInBlock: 3, blockLength: 6,
    phase: 'build', stage: 'foundation', weekStart: '2026-11-28T22:00:00.000Z', nextDeloadWeekStart: null,
    deload: { planned: false, early: false, suggested: false, canPostpone: false, postponed: false },
    plateau: { general: false, reason: null, exercises: [] },
    effectiveExperience: 'beginner', completedBlocks: 0, trainingWeeks: 2,
    upgrade: { eligible: false, to: null, show: false },
    ...over,
  };
}

// ── fake models ──────────────────────────────────────────────────────────────
function q(value) {
  const p = Promise.resolve(value);
  return { lean: () => p, sort() { return this; }, limit() { return this; }, then: (a, b) => p.then(a, b) };
}

function fakeModels({ program = null, workouts = [] } = {}) {
  const state = { program, workouts, calls: [] };
  const TrainingProgram = {
    findOne(filter) { state.calls.push(['findOne', filter]); return q(state.program ? structuredClone(state.program) : null); },
    async findOneAndUpdate(filter, update, opts) {
      state.calls.push(['findOneAndUpdate', filter, update, opts]);
      if (!state.program && opts && opts.upsert) state.program = { ...update.$setOnInsert };
      else if (state.program && update.$set) Object.assign(state.program, update.$set);
      return structuredClone(state.program);
    },
    async updateOne(filter, update) {
      state.calls.push(['updateOne', filter, update]);
      const guard = filter['reviews.blockIndex'];
      if (update.$push) {
        const r = update.$push.reviews;
        if (guard && guard.$ne !== undefined && state.program.reviews.some((x) => x.blockIndex === guard.$ne)) return { matchedCount: 0 };
        state.program.reviews.push(r);
      }
      return { matchedCount: 1 };
    },
  };
  const Workout = {
    async exists(filter) { state.calls.push(['exists', filter]); return state.workouts.length ? { _id: 'w' } : null; },
    find(filter, projection) {
      state.calls.push(['find', filter, projection]);
      let rows = state.workouts;
      if (filter.blockIndex !== undefined) rows = rows.filter((w) => w.blockIndex === filter.blockIndex);
      const chain = {
        sort() { return chain; },
        limit(n) { state.calls.push(['limit', n]); return chain; },
        lean: async () => structuredClone(rows),
      };
      return chain;
    },
  };
  return { state, TrainingProgram, Workout };
}

function stubTraining(statusFn = () => baseStatus()) {
  const seen = [];
  return {
    seen,
    mod: {
      BLOCK_RULES,
      programStatus: (args) => { seen.push(args); return statusFn(args); },
      stampForNewWorkout: (s) => (s.started ? { phase: s.phase, blockIndex: s.blockIndex } : { phase: 'build', blockIndex: null }),
      postponeDeload: () => ({ ok: false, code: 'cannotPostpone' }),
      acceptDeload: () => ({ ok: true, patch: { deloadAcceptedWeek: new Date('2026-11-29T22:00:00Z') } }),
      respondUpgrade: (_p, _s, accept) => ({ patch: { 'upgradeOffer.status': accept ? 'accepted' : 'later' }, experience: accept ? 'intermediate' : null }),
    },
  };
}

test.afterEach(() => svc.setDeps(null));

// ── creation rule (C4) ───────────────────────────────────────────────────────
test('week start: local Sunday midnight in the user zone', () => {
  // Wed 2 Dec 2026 10:00 UTC → Israel (UTC+2 in December) Sunday 29 Nov 00:00 = 28 Nov 22:00Z
  const now = new Date('2026-12-02T10:00:00Z');
  assert.equal(svc.localWeekStart('Asia/Jerusalem', now).toISOString(), '2026-11-28T22:00:00.000Z');
  assert.equal(svc.nextLocalSunday('Asia/Jerusalem', now).toISOString(), '2026-12-05T22:00:00.000Z');
  // New York (UTC-5): Sunday 29 Nov 00:00 = 29 Nov 05:00Z
  assert.equal(svc.localWeekStart('America/New_York', now).toISOString(), '2026-11-29T05:00:00.000Z');
  // On a Sunday itself the week starts that midnight; next Sunday is a week later.
  const sunday = new Date('2026-11-29T08:00:00Z');
  assert.equal(svc.localWeekStart('Asia/Jerusalem', sunday).toISOString(), '2026-11-28T22:00:00.000Z');
  assert.equal(svc.nextLocalSunday('Asia/Jerusalem', sunday).toISOString(), '2026-12-05T22:00:00.000Z');
});

test('creation: existing user (has workouts) starts NEXT local Sunday, new user null', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const existing = svc.initialProgramFields({ hasWorkouts: true, tz: 'Asia/Jerusalem', now });
  assert.equal(existing.startedAt.toISOString(), '2026-12-05T22:00:00.000Z');
  const fresh = svc.initialProgramFields({ hasWorkouts: false, tz: 'Asia/Jerusalem', now });
  assert.equal(fresh.startedAt, null);
  assert.deepEqual(fresh.reviews, []);
  assert.equal(fresh.upgradeOffer.status, 'none');
  assert.equal(fresh.deloadPostponedBlock, null);
});

test('loadOrCreateProgram: upserts with the creation rule, keeps an existing doc', async () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const withW = fakeModels({ workouts: [{ date: new Date('2026-11-20'), exercises: [] }] });
  svc.setDeps({ TrainingProgram: withW.TrainingProgram, Workout: withW.Workout });
  const a = await svc.loadOrCreateProgram('u1', 'Asia/Jerusalem', now);
  assert.equal(new Date(a.startedAt).toISOString(), '2026-12-05T22:00:00.000Z');
  const upsert = withW.state.calls.find((c) => c[0] === 'findOneAndUpdate');
  assert.equal(upsert[3].upsert, true);
  assert.ok(upsert[2].$setOnInsert, 'only on insert');

  const none = fakeModels();
  svc.setDeps({ TrainingProgram: none.TrainingProgram, Workout: none.Workout });
  const b = await svc.loadOrCreateProgram('u2', 'Asia/Jerusalem', now);
  assert.equal(b.startedAt, null);

  const kept = fakeModels({ program: { userId: 'u3', startedAt: new Date('2026-01-04T22:00:00Z'), reviews: [] } });
  svc.setDeps({ TrainingProgram: kept.TrainingProgram, Workout: kept.Workout });
  const c = await svc.loadOrCreateProgram('u3', 'Asia/Jerusalem', now);
  assert.equal(new Date(c.startedAt).toISOString(), '2026-01-04T22:00:00.000Z');
  assert.ok(!kept.state.calls.some((x) => x[0] === 'findOneAndUpdate'));
});

test('getProgramContext: projection, limit and status inputs', async () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const m = fakeModels({ program: { userId: 'u', startedAt: new Date('2026-10-03T21:00:00Z'), reviews: [] }, workouts: [{ date: now, exercises: [] }] });
  const tp = stubTraining();
  svc.setDeps({ TrainingProgram: m.TrainingProgram, Workout: m.Workout, trainingProgram: tp.mod });
  const ctx = await svc.getProgramContext({ _id: 'u', profile: PROFILE }, { now });
  const find = m.state.calls.find((c) => c[0] === 'find');
  assert.deepEqual(Object.keys(find[2]).sort(), Object.keys(svc.CONTEXT_PROJECTION).sort());
  assert.ok(find[2]['exercises.tooHard'] && find[2].phase && find[2].blockIndex && find[2]['exercises.reps']);
  // since = startedAt − 60 days
  assert.equal(find[1].date.$gte.toISOString(), new Date(new Date('2026-10-03T21:00:00Z').getTime() - 60 * 86400000).toISOString());
  assert.ok(m.state.calls.some((c) => c[0] === 'limit' && c[1] === svc.CONTEXT_MAX_WORKOUTS));
  assert.equal(tp.seen[0].tz, 'Asia/Jerusalem');
  assert.equal(tp.seen[0].now, now);
  assert.equal(tp.seen[0].workouts.length, 1);
  assert.equal(ctx.status.blockIndex, 1);
});

// ── plan composition (C10) ───────────────────────────────────────────────────
test('planForUser: plan built at the effective level, swaps applied, then the week', () => {
  const calls = [];
  svc.setDeps({
    programWeek: { applyProgramWeek: (plan, status, profile) => { calls.push({ plan, status, profile }); return { ...plan, marked: true }; } },
  });
  const swapFrom = 'לחיצת חזה שטוח (Bench Press)';
  const profile = { ...PROFILE, goal: 'bulk', workoutsPerWeek: 3, planSwaps: [{ from: swapFrom, to: 'Swapped (Test)', muscleGroup: 'חזה' }] };
  const status = baseStatus({ effectiveExperience: 'advanced' });
  const out = svc.planForUser(profile, status);
  assert.equal(out.marked, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].status, status);
  const names = calls[0].plan.days.flatMap((d) => d.exercises.map((e) => e.name));
  assert.ok(!names.includes(swapFrom), 'swap applied before the week layer');
  // effective experience used: the plan equals the advanced plan (with the swap)
  const advanced = svc.basePlan({ ...profile, experience: 'advanced' });
  assert.deepEqual(calls[0].plan, advanced);
  // no status → plain plan, week layer not called
  const plain = svc.planForUser(profile, null);
  assert.deepEqual(plain, svc.basePlan(profile));
  assert.equal(calls.length, 1);
});

// ── PROGRAM payload (C10) ────────────────────────────────────────────────────
test('programPayload: exact shape, plateau trimmed, reviews picked', () => {
  svc.setDeps({ trainingProgram: stubTraining().mod });
  const status = baseStatus({
    plateau: { general: true, reason: 'compounds', exercises: [{ name: 'Squat', targetReps: '6-10', sessions: 3, bestE1rm: 120 }] },
  });
  const program = {
    reviews: [
      { blockIndex: 1, createdAt: new Date(), dismissedAt: new Date(), summary: { blockIndex: 1 } },
      { blockIndex: 2, createdAt: new Date(), dismissedAt: null, summary: { blockIndex: 2 } },
      { blockIndex: 3, createdAt: new Date(), dismissedAt: new Date(), summary: { blockIndex: 3 } },
    ],
  };
  const p = svc.programPayload(status, program, PROFILE);
  assert.deepEqual(Object.keys(p), [
    'started', 'startsAt', 'blockIndex', 'weekInBlock', 'blockLength', 'phase', 'stage', 'weekStart',
    'nextDeloadWeekStart', 'deload', 'plateau', 'upgrade', 'review', 'lastReview',
  ]);
  assert.deepEqual(Object.keys(p.deload), ['planned', 'early', 'suggested', 'canPostpone', 'postponed']);
  assert.deepEqual(p.plateau, { general: true, reason: 'compounds', exercises: [{ name: 'Squat', targetReps: '6-10' }] });
  assert.deepEqual(p.upgrade, { show: false, to: null, preview: null });
  assert.deepEqual(p.review, { blockIndex: 2 });
  assert.deepEqual(p.lastReview, { blockIndex: 3 });
  assert.equal(svc.programPayload(null, program, PROFILE), null);
  const empty = svc.programPayload(baseStatus(), null, PROFILE);
  assert.equal(empty.review, null);
  assert.equal(empty.lastReview, null);
});

test('programPayload: upgrade preview numbers come from the real helpers', () => {
  svc.setDeps({ trainingProgram: stubTraining().mod });
  const status = baseStatus({ upgrade: { eligible: true, to: 'intermediate', show: true } });
  const p = svc.programPayload(status, { reviews: [] }, PROFILE);
  const pv = p.upgrade.preview;
  assert.equal(p.upgrade.show, true);
  assert.equal(p.upgrade.to, 'intermediate');
  assert.deepEqual(pv.blockLength, { from: 6, to: 6 });
  assert.deepEqual(pv.deloadPlanned, { from: false, to: true });
  // bulk: beginner 1.8 g/kg → intermediate 2.0 g/kg at 80 kg
  assert.ok(pv.protein.to > pv.protein.from, `protein ${pv.protein.from} → ${pv.protein.to}`);
  assert.deepEqual(pv.weeklyWeightTarget.from, calculateWeeklyWeightTarget(80, 'bulk', 'beginner'));
  assert.deepEqual(pv.weeklyWeightTarget.to, calculateWeeklyWeightTarget(80, 'bulk', 'intermediate'));
  assert.ok(Number.isFinite(pv.sets.from) && Number.isFinite(pv.sets.to));
  assert.ok(pv.sets.to >= pv.sets.from);
  // maintain: no planned deload at any level (plateau only)
  const m = svc.programPayload(status, { reviews: [] }, { ...PROFILE, goal: 'maintain' }).upgrade.preview;
  assert.deepEqual(m.deloadPlanned, { from: false, to: false });
});

const noWeighIns = { weighInsForBlock: async () => [] };

test('ensureReviews: next-block level follows an accepted upgrade (C5 experienceForBlock)', async () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const program = {
    userId: 'u', startedAt: new Date('2026-06-06T21:00:00Z'), reviews: [],
    upgradeOffer: { level: 'intermediate', status: 'accepted', fromLevel: 'beginner', respondedAtBlock: 4, effectiveBlock: 5 },
  };
  const m = fakeModels({ program, workouts: [{ date: new Date('2026-11-10T08:00:00Z'), blockIndex: 4, phase: 'build', exercises: [] }] });
  const built = [];
  const tp = stubTraining().mod;
  tp.experienceForBlock = (b, prog) => (b >= prog.upgradeOffer.effectiveBlock ? 'intermediate' : 'beginner');
  svc.setDeps({
    TrainingProgram: m.TrainingProgram, Workout: m.Workout, trainingProgram: tp, WeighIn: {}, weighIns: noWeighIns,
    blockReview: { buildBlockReview: (args) => { built.push(args); return { blockIndex: args.blockIndex }; } },
  });
  const ctx = { program: structuredClone(program), status: baseStatus({ blockIndex: 5, completedBlocks: 4 }), workouts: [], tz: 'Asia/Jerusalem', now };
  ctx.program.reviews = [1, 2, 3].map((b) => ({ blockIndex: b, summary: { blockIndex: b } }));
  m.state.program.reviews = structuredClone(ctx.program.reviews);
  await svc.ensureReviews({ _id: 'u', profile: { ...PROFILE, experience: 'intermediate' } }, ctx);
  assert.equal(built.length, 1);
  assert.equal(built[0].blockIndex, 4);
  assert.equal(built[0].nextBlock.fromExperience, 'beginner');
  assert.equal(built[0].nextBlock.experience, 'intermediate');
  assert.equal(built[0].nextBlock.deloadPlanned, true);
  assert.equal(built[0].nextBlock.blockLength, 6); // current block (5) = status.blockLength
});

test('stampForWorkout: sanitised to the model types', () => {
  svc.setDeps({ trainingProgram: stubTraining().mod });
  assert.deepEqual(svc.stampForWorkout(baseStatus({ phase: 'deload', blockIndex: 2 })), { phase: 'deload', blockIndex: 2 });
  assert.deepEqual(svc.stampForWorkout(baseStatus({ started: false })), { phase: 'build', blockIndex: null });
  svc.setDeps({ trainingProgram: { stampForNewWorkout: () => ({ phase: 'weird', blockIndex: '3' }) } });
  assert.deepEqual(svc.stampForWorkout(baseStatus()), { phase: 'build', blockIndex: null });
});

// ── block reviews (C8) ───────────────────────────────────────────────────────
test('missingReviewBlocks: ended blocks without a review', () => {
  assert.deepEqual(svc.missingReviewBlocks(baseStatus({ completedBlocks: 0 }), { reviews: [] }), []);
  assert.deepEqual(svc.missingReviewBlocks(baseStatus({ completedBlocks: 3 }), { reviews: [{ blockIndex: 2 }] }), [1, 3]);
  assert.deepEqual(svc.missingReviewBlocks(baseStatus({ completedBlocks: 2 }), null), [1, 2]);
});

test('blockWeeks: distinct local weeks, return weeks not counted', () => {
  const tz = 'Asia/Jerusalem';
  const ws = [
    { date: new Date('2026-11-01T08:00:00Z'), phase: 'build' }, // Sun 1 Nov
    { date: new Date('2026-11-03T08:00:00Z'), phase: 'build' }, // same week
    { date: new Date('2026-11-07T21:30:00Z'), phase: 'build' }, // Sat 7 Nov 23:30 local → still week 1
    { date: new Date('2026-11-07T22:30:00Z'), phase: 'build' }, // Sun 8 Nov 00:30 local → next week
    { date: new Date('2026-11-17T08:00:00Z'), phase: 'return' },
  ];
  assert.equal(svc.blockWeeks(ws, tz), 2);
});

test('ensureReviews: builds each missing review once (idempotent)', async () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const m = fakeModels({
    program: { userId: 'u', startedAt: new Date('2026-10-03T21:00:00Z'), reviews: [] },
    workouts: [
      { date: new Date('2026-10-05T08:00:00Z'), blockIndex: 1, phase: 'build', exercises: [] },
      { date: new Date('2026-10-12T08:00:00Z'), blockIndex: 1, phase: 'build', exercises: [] },
      { date: new Date('2026-11-20T08:00:00Z'), blockIndex: 2, phase: 'build', exercises: [] },
    ],
  });
  const built = [];
  const asked = [];
  svc.setDeps({
    TrainingProgram: m.TrainingProgram,
    Workout: m.Workout,
    trainingProgram: stubTraining().mod,
    WeighIn: {},
    weighIns: { weighInsForBlock: async (Model, userId, from, to, tz) => { asked.push({ userId, from, to, tz }); return []; } },
    blockReview: { buildBlockReview: (args) => { built.push(args); return { blockIndex: args.blockIndex, weeks: args.weeks }; } },
  });
  const user = { _id: 'u', profile: PROFILE };
  const ctx = { program: structuredClone(m.state.program), status: baseStatus({ blockIndex: 2, completedBlocks: 1 }), workouts: [], tz: 'Asia/Jerusalem', now };
  const after = await svc.ensureReviews(user, ctx);
  assert.equal(built.length, 1);
  assert.equal(built[0].blockIndex, 1);
  assert.equal(built[0].workouts.length, 2);
  assert.equal(built[0].weeks, 2);
  assert.deepEqual(built[0].weighIns, []);
  // weigh-ins are asked for the block's first..last workout, in the user's timezone
  assert.deepEqual(asked, [{ userId: 'u', from: new Date('2026-10-05T08:00:00Z'), to: new Date('2026-10-12T08:00:00Z'), tz: 'Asia/Jerusalem' }]);
  assert.equal(built[0].workoutsPerWeek, 4);
  assert.deepEqual(built[0].nextBlock, { blockIndex: 2, blockLength: 6, deloadPlanned: false, experience: 'beginner', fromExperience: 'beginner', changes: ['baseVolume'] });
  assert.equal(after.program.reviews.length, 1);
  const push = m.state.calls.find((c) => c[0] === 'updateOne');
  assert.deepEqual(push[1]['reviews.blockIndex'], { $ne: 1 });

  // Second pass with the refreshed context: nothing to do.
  await svc.ensureReviews(user, after);
  assert.equal(built.length, 1);
  // A stale context (reviews not yet seen) still cannot store a duplicate.
  await svc.ensureReviews(user, ctx, { locked: true });
  assert.equal(m.state.program.reviews.length, 1);
});

test('decisions delegate to the pure module', () => {
  svc.setDeps({ trainingProgram: stubTraining().mod });
  const ctx = { program: {}, status: baseStatus() };
  assert.deepEqual(svc.deloadDecision(ctx, 'postpone'), { ok: false, code: 'cannotPostpone' });
  assert.equal(svc.deloadDecision(ctx, 'start').ok, true);
  assert.equal(svc.upgradeDecision(ctx, true).experience, 'intermediate');
  assert.equal(svc.upgradeDecision(ctx, false).experience, null);
});

test('typicalSets: most common base sets per exercise, cardio skipped', () => {
  const plan = { days: [
    { type: 'strength', exercises: [{ sets: 3 }, { sets: 4 }, { sets: 3 }] },
    { type: 'cardio', exercises: [{ sets: 1 }, { sets: 1 }, { sets: 1 }, { sets: 1 }] },
    { type: 'hypertrophy', exercises: [{ sets: 4 }] },
  ] };
  assert.equal(svc.typicalSets(plan), 3); // 3×2 vs 4×2 → tie → lower
  assert.equal(svc.typicalSets({ days: [] }), null);
});

test('nextBlockChanges: no baseVolume for maintain, levelUp on a level change', () => {
  assert.deepEqual(svc.nextBlockChanges({ profile: { goal: 'bulk' }, deloadPlanned: true, fromExperience: 'beginner', experience: 'intermediate' }),
    ['baseVolume', 'deloadPlanned', 'levelUp']);
  assert.deepEqual(svc.nextBlockChanges({ profile: { goal: 'maintain' }, deloadPlanned: false, fromExperience: 'beginner', experience: 'beginner' }), []);
});
