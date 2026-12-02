// Run: cd server && node --test utils/trainingProgress.test.js
const test = require('node:test');
const assert = require('node:assert');
const { buildTrainingProgress, weekStartOf } = require('./trainingProgress');

const BENCH = 'לחיצת חזה שטוח (Bench Press)';
const SQUAT = 'סקוואט (Squat)';
const CURL = 'כפיפת מרפק (Bicep Curl)';
const PLANK = 'פלאנק (Plank)';

const JLM = 'Asia/Jerusalem';
const NY = 'America/New_York';
// Tue 1 Dec 2026, 12:00 UTC. Jerusalem week starts Sun 29 Nov (= 28 Nov 22:00Z).
const NOW = new Date('2026-12-01T12:00:00Z');
const daysAgo = (n, hourUtc = 15) => {
  const d = new Date(NOW.getTime() - n * 86400000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
};
const sets = (weight, reps, n = 3) => Array.from({ length: n }, () => ({ weight, reps, done: true }));
const ex = (name, reps, weight, doneReps, muscleGroup = 'חזה', extra = {}) => ({
  name, reps, muscleGroup, mode: 'reps', setLog: sets(weight, doneReps), ...extra,
});
const workout = (date, exercises, extra = {}) => ({ date, exercises, ...extra });

test('empty input → empty series, every window week listed with zeros, no milestones', () => {
  const r = buildTrainingProgress({ workouts: [], profile: { workoutsPerWeek: 3 }, weeks: 12, now: NOW, tz: JLM });
  assert.strictEqual(r.weeks, 12);
  assert.deepStrictEqual(r.exercises, []);
  assert.deepStrictEqual(r.milestones, []);
  assert.strictEqual(r.muscleVolume.length, 12);
  assert.strictEqual(r.adherence.length, 12);
  assert.ok(r.muscleVolume.every((w) => Object.keys(w.sets).length === 0));
  assert.ok(r.adherence.every((w) => w.workouts === 0 && w.target === 3));
  assert.strictEqual(r.adherence[11].weekStart, '2026-11-28T22:00:00.000Z'); // current local Sunday
  assert.strictEqual(r.adherence[0].weekStart, '2026-09-12T21:00:00.000Z'); // Sun 13 Sep, 11 weeks earlier (summer time)
  const none = buildTrainingProgress({ now: NOW });
  assert.deepStrictEqual(none.exercises, []);
  assert.strictEqual(none.adherence[0].target, 4);
});

test('weeks other than 12 / 26 / 52 → 12', () => {
  for (const w of [undefined, 0, 4, 13, '26x', 100]) {
    assert.strictEqual(buildTrainingProgress({ workouts: [], weeks: w, now: NOW, tz: JLM }).weeks, 12);
  }
  assert.strictEqual(buildTrainingProgress({ workouts: [], weeks: 26, now: NOW, tz: JLM }).adherence.length, 26);
  assert.strictEqual(buildTrainingProgress({ workouts: [], weeks: '52', now: NOW, tz: JLM }).muscleVolume.length, 52);
});

test('series only for exercises with ≥2 weighted sessions, most frequent first', () => {
  const ws = [
    workout(daysAgo(20), [ex(BENCH, '6-10', 60, 8), ex(SQUAT, '6-10', 100, 8, 'רגליים'), ex(CURL, '10-12', 12, 12, 'זרועות')]),
    workout(daysAgo(13), [ex(BENCH, '6-10', 62.5, 8), ex(SQUAT, '6-10', 105, 8, 'רגליים')]),
    workout(daysAgo(6), [ex(BENCH, '6-10', 65, 7)], { phase: 'deload' }),
    // bodyweight and timed: no load → not a weighted session
    workout(daysAgo(5), [ex('מתח (Pull Ups)', '6-10', null, 8, 'גב'), ex('מתח (Pull Ups)', '6-10', null, 9, 'גב'),
      { name: PLANK, muscleGroup: 'ליבה', mode: 'time', setLog: [{ durationSec: 60, done: true }] }]),
    workout(daysAgo(4), [ex('מתח (Pull Ups)', '6-10', null, 8, 'גב')]),
  ];
  const r = buildTrainingProgress({ workouts: ws, profile: {}, weeks: 12, now: NOW, tz: JLM });
  assert.deepStrictEqual(r.exercises.map((e) => [e.name, e.sessions]), [[BENCH, 3], [SQUAT, 2]]);
  const bench = r.exercises[0];
  assert.deepStrictEqual(bench.points[0], { date: daysAgo(20).toISOString(), e1rm: 76, topWeight: 60, topReps: 8, phase: 'build' });
  assert.strictEqual(bench.points[2].phase, 'deload');
  assert.ok(bench.points.every((p, i) => i === 0 || p.date > bench.points[i - 1].date));
});

test('e1rm is null when every set had more than 12 reps; topWeight / topReps still given', () => {
  const ws = [
    workout(daysAgo(10), [ex(CURL, '12-20', 10, 15, 'זרועות')]),
    workout(daysAgo(3), [{ name: CURL, reps: '12-20', muscleGroup: 'זרועות', mode: 'reps',
      setLog: [{ weight: 12, reps: 14, done: true }, { weight: 10, reps: 12, done: true }] }]),
  ];
  const r = buildTrainingProgress({ workouts: ws, weeks: 12, now: NOW, tz: JLM });
  const [first, second] = r.exercises[0].points;
  assert.strictEqual(first.e1rm, null);
  assert.strictEqual(first.topWeight, 10);
  assert.strictEqual(first.topReps, 15);
  assert.strictEqual(second.e1rm, 14); // the 10 × 12 set; the 12 × 14 set has no e1RM
  assert.strictEqual(second.topWeight, 12);
});

test('workouts before the window are not in the series, volume or adherence', () => {
  const ws = [
    workout(daysAgo(120), [ex(BENCH, '6-10', 50, 8)]),
    workout(daysAgo(100), [ex(BENCH, '6-10', 52.5, 8)]),
    workout(daysAgo(3), [ex(BENCH, '6-10', 60, 8)]),
  ];
  const r = buildTrainingProgress({ workouts: ws, weeks: 12, now: NOW, tz: JLM });
  assert.deepStrictEqual(r.exercises, []);
  assert.strictEqual(r.adherence.reduce((s, w) => s + w.workouts, 0), 1);
  const r26 = buildTrainingProgress({ workouts: ws, weeks: 26, now: NOW, tz: JLM });
  assert.strictEqual(r26.exercises[0].sessions, 3);
});

test('muscleVolume: done sets per muscle, timed holds, legacy sets, placeholders ignored', () => {
  const ws = [workout(daysAgo(1), [
    { name: BENCH, reps: '6-10', muscleGroup: 'חזה', mode: 'reps', setLog: [
      { weight: 60, reps: 8, done: true }, { weight: 60, reps: 8, done: true },
      { weight: 60, reps: 8, done: false }, { weight: 60, reps: 0, done: true }] },
    { name: PLANK, muscleGroup: 'ליבה', mode: 'time', setLog: [{ durationSec: 45, done: true }, { durationSec: 45, done: true }] },
    { name: 'פרפר (Pec Fly)', reps: '10-12', muscleGroup: 'חזה', sets: 3 }, // old record without setLog
    { name: SQUAT, reps: '6-10', muscleGroup: 'רגליים', sets: 0, setLog: [], tooHard: true }, // C3 placeholder
    { name: 'משהו', reps: '10', setLog: sets(10, 10) }, // no muscleGroup
  ])];
  const r = buildTrainingProgress({ workouts: ws, weeks: 12, now: NOW, tz: JLM });
  assert.deepStrictEqual(r.muscleVolume[11].sets, { חזה: 5, ליבה: 2 });
  assert.strictEqual(r.adherence[11].workouts, 1);
});

test('local week boundary: Saturday night in New York is Sunday morning in Jerusalem', () => {
  // 2026-11-29T03:30Z = Sun 29 Nov 05:30 in Jerusalem, Sat 28 Nov 22:30 in New York.
  const ws = [workout(new Date('2026-11-29T03:30:00Z'), [ex(BENCH, '6-10', 60, 8)])];
  const jlm = buildTrainingProgress({ workouts: ws, weeks: 12, now: NOW, tz: JLM });
  assert.deepStrictEqual(jlm.muscleVolume[11].sets, { חזה: 3 });
  assert.deepStrictEqual(jlm.muscleVolume[10].sets, {});
  assert.strictEqual(jlm.adherence[11].workouts, 1);

  const ny = buildTrainingProgress({ workouts: ws, weeks: 12, now: NOW, tz: NY });
  assert.strictEqual(ny.muscleVolume[11].weekStart, '2026-11-29T05:00:00.000Z'); // Sun 00:00 EST
  assert.deepStrictEqual(ny.muscleVolume[11].sets, {});
  assert.deepStrictEqual(ny.muscleVolume[10].sets, { חזה: 3 });
  assert.strictEqual(ny.adherence[10].workouts, 1);

  // tz falls back to profile.timezone
  const viaProfile = buildTrainingProgress({ workouts: ws, profile: { timezone: NY }, weeks: 12, now: NOW });
  assert.strictEqual(viaProfile.adherence[10].workouts, 1);
});

test('weekStartOf stays on Sunday across the spring-forward change', () => {
  // Israel moved to summer time on Fri 27 Mar 2026; Sat 28 Mar belongs to the week of Sun 22 Mar.
  assert.strictEqual(weekStartOf(JLM, new Date('2026-03-28T10:00:00Z')).toISOString(), '2026-03-21T22:00:00.000Z');
  // New York: summer time from Sun 8 Mar 2026; Sat 14 Mar → Sun 8 Mar 00:00 EST.
  assert.strictEqual(weekStartOf(NY, new Date('2026-03-14T18:00:00Z')).toISOString(), '2026-03-08T05:00:00.000Z');
  // Autumn: Jerusalem back to winter time on Sun 25 Oct 2026; Sat 31 Oct → Sun 25 Oct 00:00 IDT.
  assert.strictEqual(weekStartOf(JLM, new Date('2026-10-31T10:00:00Z')).toISOString(), '2026-10-24T21:00:00.000Z');
});

test('adherence per local week against workoutsPerWeek; placeholder-only workouts do not count', () => {
  const ws = [
    workout(daysAgo(9), [ex(BENCH, '6-10', 60, 8)]),
    workout(daysAgo(8), [ex(BENCH, '6-10', 60, 8)]),
    workout(daysAgo(2), [ex(BENCH, '6-10', 60, 8)]),
    workout(daysAgo(1), [{ name: BENCH, reps: '6-10', sets: 0, setLog: [], tooHard: true }]),
  ];
  const r = buildTrainingProgress({ workouts: ws, profile: { workoutsPerWeek: 3 }, weeks: 12, now: NOW, tz: JLM });
  assert.deepStrictEqual(r.adherence.slice(-2).map((w) => [w.workouts, w.target]), [[2, 3], [1, 3]]);
});

// 20 weeks of history ending last week: 3 workouts each week, block 2 from week 7, deload in week 6.
function history({ gapWeek = null } = {}) {
  const ws = [];
  const firstSunday = new Date('2026-07-12T09:00:00Z'); // Sun 12 Jul 2026
  for (let w = 0; w < 20; w++) {
    if (w === gapWeek) continue;
    for (let d = 0; d < 3; d++) {
      const date = new Date(firstSunday.getTime() + (w * 7 + d * 2) * 86400000);
      const phase = w === 5 ? 'deload' : 'build';
      const load = phase === 'deload' ? 50 : 60 + Math.floor(w / 2) * 2.5; // bench rises every 2nd week
      ws.push(workout(date, [ex(BENCH, '6-10', load, 8), ex(CURL, '10-12', 12, 12, 'זרועות')], {
        phase, blockIndex: w < 6 ? 1 : 2,
      }));
    }
  }
  return ws;
}

test('milestones from real data: each with the date it was first reached', () => {
  const ws = history();
  const r = buildTrainingProgress({ workouts: ws, profile: { workoutsPerWeek: 3 }, weeks: 12, now: NOW, tz: JLM });
  const m = Object.fromEntries(r.milestones.map((x) => [x.code, x.date]));
  // week 4's third workout (Thu 6 Aug)
  assert.strictEqual(m.fourWeeksOnTarget, new Date('2026-08-06T09:00:00Z').toISOString());
  // bench went 60 → 62.5 in week 3 (Sun 26 Jul), same range, build
  assert.strictEqual(m.firstWeightIncrease, new Date('2026-07-26T09:00:00Z').toISOString());
  assert.strictEqual(m.firstDeload, new Date('2026-08-16T09:00:00Z').toISOString());
  assert.strictEqual(m.blockCompleted, new Date('2026-08-23T09:00:00Z').toISOString());
  // first e1RM 76 → ≥ 83.6 needs ≥ 66.0 kg × 8 → 67.5 kg in week 7 (Sun 23 Aug)
  assert.strictEqual(m.e1rmPlus10, new Date('2026-08-23T09:00:00Z').toISOString());
  // 182 days after 12 Jul = 10 Jan 2027: not reached yet
  assert.strictEqual(m.sixMonths, undefined);
  // sorted by date
  assert.ok(r.milestones.every((x, i) => i === 0 || x.date >= r.milestones[i - 1].date));

  const later = buildTrainingProgress({ workouts: ws, profile: { workoutsPerWeek: 3 }, weeks: 12, now: new Date('2027-02-01T00:00:00Z'), tz: JLM });
  assert.strictEqual(later.milestones.find((x) => x.code === 'sixMonths').date, new Date('2027-01-10T09:00:00Z').toISOString());
});

test('milestones: an empty week breaks the on-target run; a stored review can date blockCompleted', () => {
  const ws = history({ gapWeek: 2 }).filter((w) => w.blockIndex === 1);
  const program = { reviews: [{ blockIndex: 1, createdAt: new Date('2026-08-23T07:00:00Z'), summary: {} }] };
  const r = buildTrainingProgress({ workouts: ws, profile: { workoutsPerWeek: 3 }, weeks: 12, now: NOW, tz: JLM, program });
  const m = Object.fromEntries(r.milestones.map((x) => [x.code, x.date]));
  assert.strictEqual(m.fourWeeksOnTarget, undefined); // weeks 0–1, gap, 3–5: never 4 in a row
  assert.strictEqual(m.blockCompleted, '2026-08-23T07:00:00.000Z');
  assert.strictEqual(m.e1rmPlus10, undefined); // never +10% within weeks 0–5 build sessions
});

test('milestones ignore deload and return for weight / e1RM, and need two sessions in the same range', () => {
  const ws = [
    workout(daysAgo(30), [ex(BENCH, '6-10', 60, 8)]),
    // other range, heavier and a higher e1RM (98 vs 76): neither a weight increase nor +10% e1RM
    workout(daysAgo(27), [ex(BENCH, '12-15', 70, 12)]),
    workout(daysAgo(20), [ex(BENCH, '6-10', 80, 8)], { phase: 'deload' }),
    workout(daysAgo(18), [ex(BENCH, '6-10', 80, 8)], { phase: 'return' }),
  ];
  const r = buildTrainingProgress({ workouts: ws, weeks: 12, now: NOW, tz: JLM });
  const codes = r.milestones.map((x) => x.code);
  assert.ok(!codes.includes('firstWeightIncrease'));
  assert.ok(!codes.includes('e1rmPlus10'));
  assert.ok(codes.includes('firstDeload'));
});
