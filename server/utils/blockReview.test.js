// Run: cd server && node --test utils/blockReview.test.js
const test = require('node:test');
const assert = require('node:assert');
const { buildBlockReview, rangeKey } = require('./blockReview');

const BENCH = 'לחיצת חזה שטוח (Bench Press)';
const SQUAT = 'סקוואט (Squat)';
const ROW = 'חתירה במוט (Barbell Row)';
const OHP = 'לחיצת כתפיים (Overhead Press)';
const CURL = 'כפיפת מרפק (Bicep Curl)';

const day = (n) => new Date(Date.UTC(2026, 8, 6 + n, 15)); // Sun 6 Sep 2026 + n days
const sets = (weight, reps, n = 3) => Array.from({ length: n }, () => ({ weight, reps, done: true }));
const ex = (name, reps, weight, doneReps, extra = {}) => ({
  name, reps, muscleGroup: 'x', mode: 'reps', setLog: sets(weight, doneReps), ...extra,
});
const placeholder = (name) => ({ name, reps: '8-12', muscleGroup: 'x', mode: 'reps', sets: 0, setLog: [], tooHard: true });
const workout = (n, exercises, phase) => ({ date: day(n), ...(phase ? { phase } : {}), exercises });
const NOW = new Date('2026-10-20T10:00:00Z');

// 5 build weeks × 4 workouts, + a deload week, all real.
function fullBlock() {
  const out = [];
  for (let w = 0; w < 5; w++) {
    for (let d = 0; d < 4; d++) {
      out.push(workout(w * 7 + d, [
        ex(BENCH, '6-10', 60 + w * 2.5, 8),
        ex(SQUAT, '6-10', 100 + w * 5, 8),
        ex(CURL, '10-12', 12, 12),
      ]));
    }
  }
  for (let d = 0; d < 4; d++) out.push(workout(35 + d, [ex(BENCH, '6-10', 50, 6), ex(SQUAT, '6-10', 90, 6)], 'deload'));
  return out;
}

test('100% adherence: every planned workout done, capped at 100', () => {
  const r = buildBlockReview({ blockIndex: 1, workouts: fullBlock(), weeks: 6, workoutsPerWeek: 4, weighIns: [], now: NOW });
  assert.strictEqual(r.blockIndex, 1);
  assert.strictEqual(r.createdAt, NOW.toISOString());
  assert.strictEqual(r.weeks, 6);
  assert.strictEqual(r.workoutsDone, 24);
  assert.strictEqual(r.workoutsPlanned, 24);
  assert.strictEqual(r.adherencePct, 100);
  // more workouts than planned still reads 100
  const extra = fullBlock().concat([workout(40, [ex(BENCH, '6-10', 50, 6)], 'deload')]);
  assert.strictEqual(buildBlockReview({ blockIndex: 1, workouts: extra, weeks: 6, workoutsPerWeek: 4, now: NOW }).adherencePct, 100);
});

test('40% adherence, placeholder-only workouts and return workouts do not count', () => {
  const ws = [];
  for (let i = 0; i < 8; i++) ws.push(workout(i * 3, [ex(BENCH, '6-10', 60, 8), placeholder(OHP)]));
  ws.push(workout(30, [placeholder(BENCH)])); // only a placeholder → not a workout
  ws.push(workout(31, [ex(BENCH, '6-10', 54, 8)], 'return')); // return week is not in the block
  const r = buildBlockReview({ blockIndex: 2, workouts: ws, weeks: 5, workoutsPerWeek: 4, weighIns: [], now: NOW });
  assert.strictEqual(r.workoutsDone, 8);
  assert.strictEqual(r.workoutsPlanned, 20);
  assert.strictEqual(r.adherencePct, 40);
});

test('no planned workouts → 0%, no crash on empty input', () => {
  const r = buildBlockReview({ blockIndex: 1, workouts: [], weeks: 0, workoutsPerWeek: 4, now: NOW });
  assert.strictEqual(r.workoutsDone, 0);
  assert.strictEqual(r.adherencePct, 0);
  assert.strictEqual(r.weightIncreases, 0);
  assert.deepStrictEqual(r.mainLifts, []);
  assert.strictEqual(r.bodyWeight, null);
});

test('weightIncreases: only same-range build sessions, first vs last, deload ignored', () => {
  const ws = [
    // Bench went up in 6-10 (60 → 65)
    workout(0, [ex(BENCH, '6-10', 60, 8), ex(SQUAT, '6-10', 100, 8), ex(CURL, '10-12', 12, 12), ex(ROW, '8-12', 50, 10)]),
    // Squat in another range is heavier, but the 6-10 range itself did not go up
    workout(2, [ex(SQUAT, '3-5', 120, 5), ex(ROW, '10-15', 70, 10)]),
    workout(7, [ex(BENCH, '6–10 חזרות', 65, 8), ex(SQUAT, '6-10', 100, 8), ex(CURL, '10-12', 12, 12), ex(ROW, '8-12', 50, 10)]),
    // a heavier deload / return session never counts
    workout(9, [ex(CURL, '10-12', 20, 10), ex(ROW, '8-12', 80, 6)], 'deload'),
    workout(10, [ex(CURL, '10-12', 20, 10)], 'return'),
  ];
  const r = buildBlockReview({ blockIndex: 1, workouts: ws, weeks: 2, workoutsPerWeek: 3, now: NOW });
  assert.strictEqual(r.weightIncreases, 1); // only Bench
});

test('weightIncreases: an exercise counts once; a range seen once is not compared', () => {
  const ws = [
    workout(0, [ex(SQUAT, '6-10', 100, 8), ex(SQUAT, '12-15', 60, 12)]),
    workout(3, [ex(SQUAT, '6-10', 105, 8)]),
    workout(5, [ex(SQUAT, '12-15', 65, 12), ex(BENCH, '6-10', 70, 8)]),
  ];
  const r = buildBlockReview({ blockIndex: 1, workouts: ws, weeks: 1, workoutsPerWeek: 3, now: NOW });
  assert.strictEqual(r.weightIncreases, 1);
});

test('mainLifts: ≤3 compounds, most frequent first, e1RM first → last build session, deload ignored', () => {
  const ws = [];
  for (let i = 0; i < 6; i++) ws.push(workout(i * 2, [ex(SQUAT, '6-10', 100 + i * 5, 8), ex(CURL, '10-12', 10 + i, 12)]));
  for (let i = 0; i < 4; i++) ws.push(workout(i * 3 + 1, [ex(BENCH, '6-10', 60 + i * 2.5, 8)]));
  for (let i = 0; i < 3; i++) ws.push(workout(i * 3 + 20, [ex(ROW, '8-12', 50, 10)]));
  for (let i = 0; i < 2; i++) ws.push(workout(i * 3 + 21, [ex(OHP, '6-10', 40 + i * 2.5, 8)]));
  // a very light deload squat at the end must not become the end e1RM
  ws.push(workout(30, [ex(SQUAT, '6-10', 80, 5)], 'deload'));
  // high-rep-only compound has no e1RM → skipped
  ws.push(workout(31, [ex('דדליפט (Deadlift)', '15-20', 100, 15)]), workout(32, [ex('דדליפט (Deadlift)', '15-20', 100, 15)]));

  const r = buildBlockReview({ blockIndex: 1, workouts: ws, weeks: 5, workoutsPerWeek: 4, now: NOW });
  assert.strictEqual(r.mainLifts.length, 3);
  assert.deepStrictEqual(r.mainLifts.map((m) => m.name), [SQUAT, BENCH, ROW]);
  const squat = r.mainLifts[0];
  assert.strictEqual(squat.startE1rm, 126.7); // 100 × (1 + 8/30)
  assert.strictEqual(squat.endE1rm, 158.3); // 125 × (1 + 8/30), not the deload 80
  assert.strictEqual(squat.changePct, 24.9);
  assert.strictEqual(r.mainLifts[2].changePct, 0);
  assert.ok(!r.mainLifts.some((m) => m.name === CURL));
});

test('mainLifts: e1RM compared within one rep range, not across a lighter high-rep day', () => {
  const LP = 'לחיצת רגליים (Leg Press)';
  const ws = [
    workout(0, [ex(LP, '8-10', 120, 8)]), workout(3, [ex(LP, '12-15', 90, 12)]),
    workout(7, [ex(LP, '8-10', 125, 8)]), workout(10, [ex(LP, '12-15', 92.5, 12)]),
    workout(14, [ex(LP, '8-10', 130, 8)]), workout(17, [ex(LP, '12-15', 95, 12)]),
  ];
  const [lp] = buildBlockReview({ blockIndex: 1, workouts: ws, weeks: 3, workoutsPerWeek: 2, now: NOW }).mainLifts;
  assert.strictEqual(lp.startE1rm, 152); // 120 × 8
  assert.strictEqual(lp.endE1rm, 164.7); // 130 × 8, not the 95 × 12 day
  assert.strictEqual(lp.changePct, 8.4);
});

test('mainLifts: an exercise with a single e1RM session has nothing to compare', () => {
  const ws = [workout(0, [ex(BENCH, '6-10', 60, 8)]), workout(2, [ex(BENCH, '6-10', 60, 14)])];
  const r = buildBlockReview({ blockIndex: 1, workouts: ws, weeks: 1, workoutsPerWeek: 2, now: NOW, isCompound: () => true });
  assert.deepStrictEqual(r.mainLifts, []);
});

test('bodyWeight: null with fewer than 2 weigh-ins, real change with 2+', () => {
  const base = { blockIndex: 1, workouts: fullBlock(), weeks: 6, workoutsPerWeek: 4, now: NOW };
  const target = { direction: 'gain', min: 0.09, max: 0.18 };
  assert.strictEqual(buildBlockReview({ ...base, weighIns: [], weeklyWeightTarget: target }).bodyWeight, null);
  assert.strictEqual(buildBlockReview({ ...base, weighIns: [{ date: day(0), weight: 80 }], weeklyWeightTarget: target }).bodyWeight, null);
  assert.strictEqual(buildBlockReview({ ...base, weighIns: undefined }).bodyWeight, null);

  const r = buildBlockReview({
    ...base,
    weeklyWeightTarget: target,
    weighIns: [{ date: day(35), weight: 81.1 }, { date: day(0), weight: 80 }, { date: day(14), weight: 80.6 }, { date: day(20), weight: 0 }],
  });
  assert.deepStrictEqual(r.bodyWeight, { start: 80, end: 81.1, change: 1.1, weeklyTarget: target, weeks: 5 });
});

test('nextBlock: echoes the caller and derives the change codes', () => {
  const base = { blockIndex: 1, workouts: [], weeks: 6, workoutsPerWeek: 4, now: NOW };
  const r = buildBlockReview({ ...base, nextBlock: { blockIndex: 2, blockLength: 6, deloadPlanned: true, experience: 'intermediate' } });
  assert.deepStrictEqual(r.nextBlock, { blockIndex: 2, blockLength: 6, deloadPlanned: true, experience: 'intermediate', changes: ['baseVolume', 'deloadPlanned'] });

  const up = buildBlockReview({ ...base, nextBlock: { blockIndex: 2, blockLength: 6, deloadPlanned: true, experience: 'intermediate', fromExperience: 'beginner' } });
  assert.deepStrictEqual(up.nextBlock.changes, ['baseVolume', 'deloadPlanned', 'levelUp']);

  const beginner = buildBlockReview({ ...base, nextBlock: { blockIndex: 2, blockLength: 6, deloadPlanned: false, experience: 'beginner' } });
  assert.deepStrictEqual(beginner.nextBlock.changes, ['baseVolume']);

  // D3: maintain never adds the extra set → no 'baseVolume'
  const maintain = buildBlockReview({ ...base, nextBlock: { blockIndex: 2, blockLength: 6, deloadPlanned: true, experience: 'intermediate', goal: 'maintain' } });
  assert.deepStrictEqual(maintain.nextBlock, { blockIndex: 2, blockLength: 6, deloadPlanned: true, experience: 'intermediate', changes: ['deloadPlanned'] });
  const maintainBeginner = buildBlockReview({ ...base, nextBlock: { blockIndex: 2, blockLength: 6, deloadPlanned: false, experience: 'beginner', goal: 'maintain' } });
  assert.deepStrictEqual(maintainBeginner.nextBlock.changes, []);
  const bulk = buildBlockReview({ ...base, nextBlock: { blockIndex: 2, blockLength: 6, deloadPlanned: true, experience: 'intermediate', goal: 'bulk' } });
  assert.deepStrictEqual(bulk.nextBlock.changes, ['baseVolume', 'deloadPlanned']);

  const given = buildBlockReview({ ...base, nextBlock: { blockIndex: 2, blockLength: 5, deloadPlanned: true, experience: 'advanced', changes: ['levelUp'] } });
  assert.deepStrictEqual(given.nextBlock.changes, ['levelUp']);

  const none = buildBlockReview(base);
  assert.deepStrictEqual(none.nextBlock, { blockIndex: 2, blockLength: null, deloadPlanned: null, experience: null, changes: ['baseVolume'] });
});

test('rangeKey matches the client parseRepRange', () => {
  assert.strictEqual(rangeKey('8-12'), '8-12');
  assert.strictEqual(rangeKey('8–12 חזרות'), '8-12');
  assert.strictEqual(rangeKey('12-8'), '8-12');
  assert.strictEqual(rangeKey('10'), '10-10');
  assert.strictEqual(rangeKey(''), null);
  assert.strictEqual(rangeKey(undefined), null);
});
