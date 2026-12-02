// Run with:  node --test src/lib/workoutAdapt.test.mjs   (from client/)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRepRange, weightStep, sameRange, loadProfile, stepFor, roundToStep, isPerHand, sessionsFor, prefillSets,
  recommend, planNextTime, easeForSleep, markTooHard, restoreTooHard, tooHardAtFor, clearTooHard, tooHardKey,
  isAdaptEnabled, setAdaptEnabled, explain,
} from './workoutAdapt.mjs';

// A session in the C6 shape: sess(date, targetReps, [reps, weight], ...)
const sess = (date, targetReps, ...sets) => ({ date, targetReps, phase: 'build', tooHard: false, sets: sets.map(([reps, weight]) => ({ reps, weight })) });
const timedSess = (date, targetReps, ...secs) => ({ date, targetReps, phase: 'build', tooHard: false, sets: secs.map((durationSec) => ({ reps: 0, weight: null, durationSec })) });
const three = (reps, weight) => [[reps, weight], [reps, weight], [reps, weight]];
const mem = () => {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, dump: () => ({ ...m }) };
};

const BENCH = 'לחיצת חזה שטוח (Bench Press)';
const SQUAT = 'סקוואט (Squat)';
const LEG_PRESS = 'לחיצת רגליים (Leg Press)';
const LATERAL = 'הרמה צדדית (Lateral Raise)';
const PUSH_UPS = 'שכיבות סמיכה (Push Ups)';
const PLANK = 'פלאנק (Plank)';
const KNEE_PLANK = 'פלאנק על הברכיים (Knee Plank)';
const CRUNCHES = 'כפיפות בטן (Crunches)';
const LEG_EXT = 'יישור רגל (Leg Extension)';
const DB_BENCH = 'לחיצת חזה שטוח דמבלים (DB Bench Press)';

test('parseRepRange', () => {
  assert.deepEqual(parseRepRange('8-12'), { min: 8, max: 12 });
  assert.deepEqual(parseRepRange('12'), { min: 12, max: 12 });
  assert.deepEqual(parseRepRange('10–15 חזרות'), { min: 10, max: 15 });
  assert.equal(parseRepRange(''), null);
  assert.equal(parseRepRange(undefined), null);
});

test('weightStep grows with the load (fallback for exercises outside the library)', () => {
  assert.deepEqual([10, 40, 100].map(weightStep), [1, 2.5, 5]);
});

// ── Task 1: same rep range only ────────────────────────────────────────────
test('sameRange: "8-12", "8–12" and "8-12 חזרות" are equal; unknown never matches', () => {
  assert.equal(sameRange('8-12', '8–12'), true);
  assert.equal(sameRange('8-12 חזרות', '8-12'), true);
  assert.equal(sameRange('8-10', '12-15'), false);
  assert.equal(sameRange(null, '8-12'), false);
  assert.equal(sameRange(null, null), false);
});

test('sessionsFor: build sessions with sets only, newest first; placeholders and deload/return left out', () => {
  const recent = [
    { date: '2026-11-20', targetReps: '8-12', phase: 'build', tooHard: true, sets: [] },  // placeholder
    { ...sess('2026-11-18', '8-12', ...three(8, 36)), phase: 'deload' },
    sess('2026-11-15', '12-15', ...three(12, 30)),
    sess('2026-11-11', '8-12', ...three(10, 40)),
    { date: '2026-11-01', sets: [{ reps: 9, weight: 40 }] },                              // old format
  ];
  const { same, anyBuild } = sessionsFor(recent, '8–12');
  assert.deepEqual(same.map((s) => s.date), ['2026-11-11']);
  assert.deepEqual(anyBuild.map((s) => s.date), ['2026-11-15', '2026-11-11', '2026-11-01']);
});

test('Leg Press: 15×100 in 12-15 and 9×100 in 8-10 → on the 8-10 day "same weight", not an increase (both orders)', () => {
  const strength = sess('2026-11-10', '8-10', ...three(9, 100));
  const hyper = sess('2026-11-07', '12-15', ...three(15, 100));
  for (const recent of [[strength, hyper], [{ ...hyper, date: '2026-11-10' }, { ...strength, date: '2026-11-07' }]]) {
    const r = recommend({ recent, targetReps: '8-10', name: LEG_PRESS });
    assert.equal(r.action, 'hold');
    assert.equal(r.weight, 100);
    assert.equal(r.reps, 10);
    assert.equal(r.reason.code, 'building');
  }
});

test('no session in this range → weight of the latest build session, no increase, firstInRange', () => {
  const r = recommend({ recent: [sess('2026-11-07', '12-15', ...three(15, 100)), sess('2026-11-03', '12-15', ...three(15, 100))], targetReps: '8-10', name: LEG_PRESS });
  assert.deepEqual([r.action, r.weight, r.reps, r.firstInRange, r.reason.code], ['hold', 100, 8, true, 'firstInRange']);
  assert.match(explain(r, true), /פעם ראשונה בטווח 8-10/);
  assert.match(explain(r, true), /בחר משקל שאיתו תגיע ל-10 חזרות ועוד יישארו לך 2–3 בבטן/);
  assert.match(explain(r, false), /First time in the 8-10 range/);
});

test('no history at all → action first with the first-time sentence', () => {
  const r = recommend({ recent: [], targetReps: '8-12', name: BENCH });
  assert.deepEqual([r.action, r.weight, r.reason.code], ['first', null, 'firstEver']);
  assert.equal(explain(r, true), 'בחר משקל שאיתו תגיע ל-12 חזרות ועוד יישארו לך 2–3 בבטן. מהאימון הבא נציע לבד.');
  assert.match(explain(r, false), /12 reps.*2–3 left in the tank/);
  // only a placeholder or only empty sets: still nothing to build on
  assert.equal(recommend({ recent: [{ date: 'd', targetReps: '8-12', tooHard: true, sets: [] }], targetReps: '8-12' }).action, 'first');
  assert.equal(recommend({ recent: [{ date: 'd', sets: [] }], targetReps: '8-12' }).action, 'first');
  // unreadable target in reps mode → null, as before
  assert.equal(recommend({ recent: [sess('d', '8-12', [10, 40])], targetReps: 'max' }), null);
});

test('old-format recent (no targetReps, no phase) never throws: firstInRange with the old weight', () => {
  const recent = [{ date: '2026-11-01', sets: [{ reps: 12, weight: 40 }, { reps: 12, weight: 40 }] }, { date: '2026-10-28', sets: [{ reps: 12, weight: 40 }] }];
  const r = recommend({ recent, targetReps: '8-12', name: BENCH });
  assert.deepEqual([r.action, r.weight, r.firstInRange], ['hold', 40, true]);
  assert.doesNotThrow(() => recommend({ recent: [{}, null, { sets: null }, { sets: [{}] }], targetReps: '8-12' }));
  assert.doesNotThrow(() => recommend({ recent: undefined, targetReps: '8-12' }));
});

test('deload / return sessions never count for decisions', () => {
  // two "top" sessions, but the newer one was a deload week → only ONE build session at the top
  const recent = [
    { ...sess('2026-11-15', '8-12', ...three(12, 40)), phase: 'deload' },
    { ...sess('2026-11-12', '8-12', ...three(12, 40)), phase: 'return' },
    sess('2026-11-08', '8-12', ...three(12, 40)),
  ];
  const r = recommend({ recent, targetReps: '8-12', name: BENCH });
  assert.deepEqual([r.action, r.weight, r.reason.code], ['hold', 40, 'oneMore']);
  // only deload sessions → nothing to build on
  assert.equal(recommend({ recent: [recent[0]], targetReps: '8-12', name: BENCH }).action, 'first');
});

// ── Task 2: R1 two sessions in a row, D8 % by category, R4 reps first ──────
// INTENTIONAL CHANGE (task 2, R1): the 1.3.x engine increased after ONE session at the
// top of the range. Now one session holds (oneMore) and two in a row increase.
test('Bench 40 kg 12/12/12 in 8-12: once → hold with oneMore; twice → 42.5 × 8 (readyTwice)', () => {
  const s1 = sess('2026-11-01', '8-12', ...three(12, 40));
  const once = recommend({ recent: [s1], targetReps: '8-12', name: BENCH });
  assert.deepEqual([once.action, once.weight, once.reps, once.reason.code], ['hold', 40, 12, 'oneMore']);
  assert.equal(explain(once, true), 'עוד אימון אחד כזה ועולים במשקל');
  const twice = recommend({ recent: [sess('2026-11-04', '8-12', ...three(12, 40)), s1], targetReps: '8-12', name: BENCH });
  assert.deepEqual([twice.action, twice.weight, twice.reps, twice.reason.code], ['increase', 42.5, 8, 'readyTwice']);
  assert.equal(explain(twice, true), 'פעמיים ברצף הגעת ל-12 חזרות בכל הסטים עם 40 ק״ג');
  assert.equal(explain(twice, false), 'Twice in a row you hit 12 reps on every set at 40 kg');
  assert.equal(twice.perHand, false);
});

test('Bench 14/14/14 in 8-12 once (top+2) → increase immediately', () => {
  const r = recommend({ recent: [sess('2026-11-01', '8-12', ...three(14, 40))], targetReps: '8-12', name: BENCH });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['increase', 42.5, 8, 'topPlusTwo']);
});

test('the two sessions must be in a row in the same range at the same load', () => {
  // a miss in between breaks the run
  const broken = [sess('2026-11-08', '8-12', ...three(12, 40)), sess('2026-11-04', '8-12', ...three(10, 40)), sess('2026-11-01', '8-12', ...three(12, 40))];
  assert.equal(recommend({ recent: broken, targetReps: '8-12', name: BENCH }).reason.code, 'oneMore');
  // a session in ANOTHER range in between does not break it (it is simply not compared)
  const mixed = [sess('2026-11-08', '8-12', ...three(12, 40)), sess('2026-11-06', '6-8', ...three(6, 50)), sess('2026-11-01', '8-12', ...three(12, 40))];
  assert.equal(recommend({ recent: mixed, targetReps: '8-12', name: BENCH }).reason.code, 'readyTwice');
  // the older session at a LIGHTER weight does not count
  const lighter = [sess('2026-11-08', '8-12', ...three(12, 40)), sess('2026-11-01', '8-12', ...three(12, 37.5))];
  assert.equal(recommend({ recent: lighter, targetReps: '8-12', name: BENCH }).reason.code, 'oneMore');
});

test('Squat 100 kg 10/10/10 in 6-10 twice → 105 × 6 (lower-body compound 5 %)', () => {
  const r = recommend({ recent: [sess('2026-11-04', '6-10', ...three(10, 100)), sess('2026-11-01', '6-10', ...three(10, 100))], targetReps: '6-10', name: SQUAT });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['increase', 105, 6, 'readyTwice']);
});

test('Lateral Raise 8 kg (step > 10 %): 15/15/15 twice → 8 kg × 17 (repsFirst); 17 twice → 9 × 12', () => {
  const s15a = sess('2026-11-01', '12-15', ...three(15, 8));
  const s15b = sess('2026-11-04', '12-15', ...three(15, 8));
  const once = recommend({ recent: [s15a], targetReps: '12-15', name: LATERAL });
  assert.deepEqual([once.action, once.weight, once.reps, once.reason.code], ['hold', 8, 15, 'oneMore']);
  const r = recommend({ recent: [s15b, s15a], targetReps: '12-15', name: LATERAL });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['hold', 8, 17, 'repsFirst']);
  assert.equal(r.perHand, true);
  assert.equal(explain(r, true), 'הקפיצה הבאה גדולה מדי, אז קודם עוד 2 חזרות');
  const s17a = sess('2026-11-08', '12-15', ...three(17, 8));
  const one17 = recommend({ recent: [s17a, s15b, s15a], targetReps: '12-15', name: LATERAL });
  assert.deepEqual([one17.action, one17.weight, one17.reps, one17.reason.code], ['hold', 8, 17, 'oneMore']);
  const two17 = recommend({ recent: [sess('2026-11-11', '12-15', ...three(17, 8)), s17a, s15b], targetReps: '12-15', name: LATERAL });
  assert.deepEqual([two17.action, two17.weight, two17.reps, two17.reason.code], ['increase', 9, 12, 'readyTwice']);
  assert.match(explain(two17, true), /17 חזרות בכל הסטים עם 8 ק״ג לכל יד/);
  assert.match(explain(two17, false), /8 kg per hand/);
});

test('increase rounding is never below one real step', () => {
  // Leg Extension (machine, isolation 2.5 %) at 40 kg: 1 kg → one 2.5 kg step
  const legExt = recommend({ recent: [sess('2026-11-04', '10-12', ...three(12, 40)), sess('2026-11-01', '10-12', ...three(12, 40))], targetReps: '10-12', name: LEG_EXT });
  assert.equal(legExt.weight, 42.5);
  // ...at 20 kg the 2.5 kg step is > 10 % (R4) → reps first instead
  const light = recommend({ recent: [sess('2026-11-04', '10-12', ...three(12, 20)), sess('2026-11-01', '10-12', ...three(12, 20))], targetReps: '10-12', name: LEG_EXT });
  assert.deepEqual([light.action, light.weight, light.reps, light.reason.code], ['hold', 20, 14, 'repsFirst']);
  // DB Bench 30 kg per hand (upper 2.5 % = 0.75) → one 2 kg dumbbell step
  const db = recommend({ recent: [sess('2026-11-04', '8-12', ...three(12, 30)), sess('2026-11-01', '8-12', ...three(12, 30))], targetReps: '8-12', name: DB_BENCH });
  assert.deepEqual([db.weight, db.perHand], [32, true]);
  // a heavy squat gets the full 5 %, rounded to the 2.5 kg plate: 140 → 147.5
  const heavy = recommend({ recent: [sess('2026-11-04', '6-10', ...three(10, 140)), sess('2026-11-01', '6-10', ...three(10, 140))], targetReps: '6-10', name: SQUAT });
  assert.equal(heavy.weight, 147.5);
});

test('loadProfile / stepFor / roundToStep / isPerHand follow C0 and D8', () => {
  assert.deepEqual(loadProfile(LEG_PRESS), { category: 'lower-compound', equipment: 'machines', perHand: false, pct: 0.05 });
  assert.equal(loadProfile(BENCH).category, 'upper-compound');
  assert.equal(loadProfile(LATERAL).category, 'isolation');
  assert.equal(loadProfile(PLANK).category, 'core');
  assert.equal(loadProfile(PLANK).equipment, 'none');
  assert.equal(loadProfile('מתח בסיוע גומייה (Assisted Pull Ups)').equipment, 'none');
  assert.deepEqual(loadProfile('לא קיים'), { category: null, equipment: null, perHand: false, pct: null });
  assert.deepEqual([stepFor(BENCH, 40), stepFor(LEG_PRESS, 100), stepFor(LATERAL, 8), stepFor(LATERAL, 10), stepFor(LATERAL, 14)], [2.5, 2.5, 1, 2, 2]);
  assert.equal(stepFor('לא קיים', 100), 5); // fallback weightStep
  assert.deepEqual([roundToStep(36, 2.5), roundToStep(7.2, 1), roundToStep(0.1 + 0.2, 0.1)], [35, 7, 0.3]);
  assert.deepEqual([isPerHand(LATERAL), isPerHand(BENCH), isPerHand(null)], [true, false, false]);
});

test('exercise outside the library: old weightStep (40 → 42.5 after two sessions)', () => {
  const r = recommend({ recent: [sess('2026-11-04', '8-12', ...three(12, 40)), sess('2026-11-01', '8-12', ...three(12, 40))], targetReps: '8-12' });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['increase', 42.5, 8, 'readyTwice']);
});

test('inside the range → same weight, one more rep, capped at the top', () => {
  const r = recommend({ recent: [sess('2026-11-01', '8-12', [9, 40], [8, 40], [8, 40])], targetReps: '8-12' });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['hold', 40, 9, 'building']);
  const capped = recommend({ recent: [sess('2026-11-01', '8-12', [12, 40], [12, 40], [11, 40])], targetReps: '8-12' });
  assert.equal(capped.reps, 12);
});

test('missing the minimum once holds; twice in a row lowers by ~10 % (real step for library exercises)', () => {
  const once = recommend({ recent: [sess('2026-11-01', '8-12', [6, 40], [6, 40])], targetReps: '8-12' });
  assert.deepEqual([once.action, once.weight, once.reason.code], ['hold', 40, 'missedOnce']);
  const recent = [sess('2026-11-08', '8-12', [6, 40]), sess('2026-11-01', '8-12', [7, 40])];
  const twice = recommend({ recent, targetReps: '8-12' });
  assert.deepEqual([twice.action, twice.weight, twice.reps, twice.reason.code], ['decrease', 36, 8, 'missedTwice']); // unknown: old rounding
  const bench = recommend({ recent, targetReps: '8-12', name: BENCH });
  assert.deepEqual([bench.action, bench.weight], ['decrease', 35]); // 36 → nearest 2.5 kg plate
  const db = recommend({ recent: [sess('2026-11-08', '12-15', [9, 8]), sess('2026-11-01', '12-15', [10, 8])], targetReps: '12-15', name: LATERAL });
  assert.deepEqual([db.action, db.weight], ['decrease', 7]); // 7.2 → 7 kg dumbbell
});

test('a lighter warm-up set does not mask or fake a result', () => {
  const s = (d) => sess(d, '8-12', [15, 20], [12, 60], [12, 60]);
  assert.deepEqual([recommend({ recent: [s('2026-11-01')], targetReps: '8-12' }).weight, recommend({ recent: [s('2026-11-01')], targetReps: '8-12' }).reason.code], [60, 'oneMore']);
  const r = recommend({ recent: [s('2026-11-04'), s('2026-11-01')], targetReps: '8-12' });
  assert.deepEqual([r.action, r.weight], ['increase', 65]);
});

// ── Task 3: bodyweight and timed ──────────────────────────────────────────
test('Push Ups 15/15/15 in 10-15 twice → harder: Decline Push Ups (once → oneMore)', () => {
  const s1 = sess('2026-11-01', '10-15', ...three(15, 0));
  const once = recommend({ recent: [s1], targetReps: '10-15', name: PUSH_UPS, location: 'home' });
  assert.deepEqual([once.action, once.reason.code], ['hold', 'oneMore']);
  assert.match(explain(once, true), /עולים שלב/);
  const r = recommend({ recent: [sess('2026-11-04', '10-15', ...three(15, 0)), s1], targetReps: '10-15', name: PUSH_UPS, location: 'home' });
  assert.equal(r.action, 'harder');
  assert.equal(r.reason.code, 'harder');
  assert.equal(r.harder.name, 'שכיבות סמיכה רגליים מוגבהות (Decline Push Ups)');
  assert.equal(r.reps, 10);
  assert.match(explain(r, true), /נסה גרסה קשה יותר: שכיבות סמיכה רגליים מוגבהות$/);
  assert.match(explain(r, false), /Try a harder version: Decline Push Ups$/);
});

test('bodyweight without a harder variant (D7): +1 rep up to top+5, then +1 set up to 5, then the limit', () => {
  const bw = (d, reps, sets = 3) => sess(d, '10-15', ...Array.from({ length: sets }, () => [reps, 0]));
  // Crunches have no harder version
  const r1 = recommend({ recent: [bw('2026-11-04', 15), bw('2026-11-01', 15)], targetReps: '10-15', name: CRUNCHES, setCount: 3 });
  assert.deepEqual([r1.action, r1.reps, r1.reason.code], ['increase', 16, 'bwAddRep']);
  const r2 = recommend({ recent: [bw('2026-11-08', 19), bw('2026-11-04', 18)], targetReps: '10-15', name: CRUNCHES, setCount: 3 });
  assert.equal(r2.reps, 20); // top+5 is the cap
  const r3 = recommend({ recent: [bw('2026-11-11', 20), bw('2026-11-08', 20)], targetReps: '10-15', name: CRUNCHES, setCount: 3 });
  assert.deepEqual([r3.action, r3.sets, r3.reps, r3.reason.code], ['addSet', 4, 15, 'bwAddSet']);
  // keeps the added set while building reps again
  const r4 = recommend({ recent: [bw('2026-11-14', 15, 4), bw('2026-11-11', 20)], targetReps: '10-15', name: CRUNCHES, setCount: 3 });
  assert.deepEqual([r4.action, r4.reps, r4.sets], ['increase', 16, 4]);
  const r5 = recommend({ recent: [bw('2026-11-20', 20, 5), bw('2026-11-17', 20, 5)], targetReps: '10-15', name: CRUNCHES, setCount: 3 });
  assert.deepEqual([r5.action, r5.reason.code, r5.sets], ['hold', 'atMax', 5]);
  // unknown bodyweight exercise (no name): same D7 path
  assert.equal(recommend({ recent: [bw('2026-11-04', 15), bw('2026-11-01', 15)], targetReps: '10-15' }).reason.code, 'bwAddRep');
});

test('Plank 60/60/60 → next target 65 s; +5 s steps stop at 90 s', () => {
  const r = recommend({ recent: [timedSess('2026-11-01', '45-60 שניות', 60, 60, 60)], targetReps: '45-60 שניות', name: PLANK, mode: 'time' });
  assert.deepEqual([r.action, r.durationSec, r.reason.code], ['increase', 65, 'timeAdd']);
  assert.match(explain(r, true), /החזקת 60 שניות בכל הסטים. הפעם 65 שניות/);
  const near = recommend({ recent: [timedSess('2026-11-01', '45-60 שניות', 88)], targetReps: '45-60 שניות', name: PLANK, mode: 'time' });
  assert.equal(near.durationSec, 90);
  // plank has no harder version: at 90 s it stays at the limit
  const max = recommend({ recent: [timedSess('2026-11-04', '45-60 שניות', 90), timedSess('2026-11-01', '45-60 שניות', 90)], targetReps: '45-60 שניות', name: PLANK, mode: 'time' });
  assert.deepEqual([max.action, max.durationSec, max.reason.code], ['hold', 90, 'atMax']);
});

test('timed: 90 s twice in a row → the harder variant (Knee Plank → Plank); once → oneMore', () => {
  const once = recommend({ recent: [timedSess('2026-11-01', '45-60 שניות', 90)], targetReps: '45-60 שניות', name: KNEE_PLANK, mode: 'time' });
  assert.deepEqual([once.action, once.reason.code], ['hold', 'oneMore']);
  const r = recommend({ recent: [timedSess('2026-11-04', '45-60 שניות', 90, 90), timedSess('2026-11-01', '45-60 שניות', 95)], targetReps: '45-60 שניות', name: KNEE_PLANK, mode: 'time' });
  assert.deepEqual([r.action, r.harder.name, r.durationSec, r.reason.code], ['harder', PLANK, 45, 'timeHarder']);
});

// ── Task 4: "too hard" from the saved workout, per-user storage ───────────
test('a flag saved in a workout (placeholder, sets []) → decrease next time, even with empty storage', () => {
  const recent = [
    { date: '2026-11-08T10:00:00Z', targetReps: '8-12', phase: 'build', tooHard: true, sets: [] },
    sess('2026-11-04T10:00:00Z', '8-12', ...three(10, 40)),
  ];
  const now = new Date('2026-11-10T10:00:00Z').getTime();
  const r = recommend({ recent, targetReps: '8-12', name: BENCH, now, tooHardAt: tooHardAtFor(BENCH, { userId: 'u1', storage: mem() }) });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['decrease', 35, 8, 'tooHard']);
  // a performed exercise flagged in the same workout counts too
  const performed = [{ ...sess('2026-11-08T10:00:00Z', '8-12', ...three(10, 40)), tooHard: true }];
  assert.equal(recommend({ recent: performed, targetReps: '8-12', name: BENCH, now }).reason.code, 'tooHard');
  // a flag OLDER than the latest real session is history, not a signal
  const stale = [sess('2026-11-08T10:00:00Z', '8-12', ...three(10, 40)), { date: '2026-11-04T10:00:00Z', targetReps: '8-12', tooHard: true, sets: [] }];
  assert.equal(recommend({ recent: stale, targetReps: '8-12', name: BENCH, now }).action, 'hold');
  // outside the 14-day window
  assert.equal(recommend({ recent, targetReps: '8-12', name: BENCH, now: new Date('2026-11-30T10:00:00Z').getTime() }).action, 'hold');
});

test('"too hard" flag from storage newer than the last session lowers the load; older or expired flags are ignored', () => {
  const recent = [sess('2026-11-01T10:00:00Z', '8-12', [10, 40], [10, 40])];
  const now = new Date('2026-11-05T10:00:00Z').getTime();
  const r = recommend({ recent, targetReps: '8-12', tooHardAt: '2026-11-03T10:00:00Z', now });
  assert.deepEqual([r.action, r.weight, r.reason.code], ['decrease', 36, 'tooHard']);
  assert.equal(recommend({ recent, targetReps: '8-12', tooHardAt: '2026-10-30T10:00:00Z', now }).action, 'hold');
  const later = new Date('2026-11-30T10:00:00Z').getTime();
  assert.equal(recommend({ recent, targetReps: '8-12', tooHardAt: '2026-11-03T10:00:00Z', now: later }).action, 'hold');
});

test('two userIds on one storage do not see each other\'s flags; the old shared key is removed and never read', () => {
  const st = mem();
  st.setItem('areto:adapt:tooHard', JSON.stringify({ [BENCH]: '2026-11-01T00:00:00.000Z' }));
  assert.equal(tooHardAtFor(BENCH, { userId: 'u1', storage: st }), null); // old key never read
  assert.equal(st.getItem('areto:adapt:tooHard'), null);                   // ...and gone
  markTooHard(BENCH, { userId: 'u1', storage: st, now: new Date('2026-11-03T00:00:00Z') });
  assert.equal(tooHardAtFor(BENCH, { userId: 'u1', storage: st }), '2026-11-03T00:00:00.000Z');
  assert.equal(tooHardAtFor(BENCH, { userId: 'u2', storage: st }), null);
  assert.equal(tooHardKey('u1'), 'areto:adapt:tooHard:u1');
  assert.equal(tooHardKey(null), 'areto:adapt:tooHard:anon');
  // clearTooHard after a successful save
  markTooHard(SQUAT, { userId: 'u1', storage: st, now: new Date('2026-11-03T00:00:00Z') });
  clearTooHard([BENCH], { userId: 'u1', storage: st });
  assert.equal(tooHardAtFor(BENCH, { userId: 'u1', storage: st }), null);
  assert.equal(tooHardAtFor(SQUAT, { userId: 'u1', storage: st }), '2026-11-03T00:00:00.000Z');
  clearTooHard(SQUAT, { userId: 'u1', storage: st });
  assert.equal(st.getItem(tooHardKey('u1')), null);
});

test('flags and the on/off preference round-trip through storage (legacy positional form lands on anon)', () => {
  const st = mem();
  assert.equal(isAdaptEnabled(st), true);
  setAdaptEnabled(false, st);
  assert.equal(isAdaptEnabled(st), false);
  markTooHard('Squat', st, new Date('2026-11-03T00:00:00Z'));
  assert.equal(tooHardAtFor('Squat', st), '2026-11-03T00:00:00.000Z');
  assert.equal(tooHardAtFor('Squat', { storage: st }), '2026-11-03T00:00:00.000Z'); // same 'anon' bucket
  assert.equal(tooHardAtFor('Row', st), null);
  // no storage at all (node / blocked storage) → never throws
  assert.doesNotThrow(() => markTooHard('Squat', { userId: 'u', storage: undefined }));
});

test('restoreTooHard: undoing an "easier version" swap puts the flag back (or removes it)', () => {
  const st = mem();
  const o = (now) => ({ userId: 'u1', storage: st, now });
  const before = tooHardAtFor('Squat', o());
  markTooHard('Squat', o(new Date('2026-11-03T00:00:00Z')));
  restoreTooHard('Squat', before, o());
  assert.equal(tooHardAtFor('Squat', o()), null);
  markTooHard('Row', o(new Date('2026-10-01T00:00:00Z')));
  const old = tooHardAtFor('Row', o());
  markTooHard('Row', o(new Date('2026-11-03T00:00:00Z')));
  restoreTooHard('Row', old, o());
  assert.equal(tooHardAtFor('Row', o()), '2026-10-01T00:00:00.000Z');
  markTooHard('Curl', o(new Date('2026-11-02T00:00:00Z')));
  restoreTooHard('Row', null, o());
  assert.equal(tooHardAtFor('Curl', o()), '2026-11-02T00:00:00.000Z');
  // another user is untouched
  assert.equal(tooHardAtFor('Curl', { userId: 'u2', storage: st }), null);
});

// ── Deload / return / plateau ─────────────────────────────────────────────
test('phase deload → 90 % of the last build weight on a real step, bottom of the range, never an increase', () => {
  const recent = [sess('2026-11-04', '6-10', ...three(10, 100)), sess('2026-11-01', '6-10', ...three(10, 100))];
  const r = recommend({ recent, targetReps: '6-10', name: SQUAT, phase: 'deload' });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['deload', 90, 6, 'deload']);
  const bench = recommend({ recent: [sess('2026-11-04', '8-12', ...three(12, 40)), sess('2026-11-01', '8-12', ...three(12, 40))], targetReps: '8-12', name: BENCH, phase: 'deload' });
  assert.deepEqual([bench.action, bench.weight, bench.reps], ['deload', 35, 8]);
  // the last build weight, not the deload one
  const withDeload = [{ ...sess('2026-11-08', '6-10', ...three(6, 90)), phase: 'deload' }, ...recent];
  assert.equal(recommend({ recent: withDeload, targetReps: '6-10', name: SQUAT, phase: 'deload' }).weight, 90);
});

test('phase return → −10 % on a real step, bottom of the range', () => {
  const r = recommend({ recent: [sess('2026-10-01', '6-10', ...three(8, 100))], targetReps: '6-10', name: SQUAT, phase: 'return' });
  assert.deepEqual([r.action, r.weight, r.reps, r.reason.code], ['return', 90, 6, 'return']);
});

test('plateau → −10 % rounded with the plateau sentence', () => {
  const r = recommend({ recent: [sess('2026-11-15', '8-12', ...three(8, 60))], targetReps: '8-12', name: BENCH, plateau: true });
  assert.deepEqual([r.action, r.weight, r.reason.code], ['decrease', 55, 'plateau']); // 54 → 55
  assert.equal(explain(r, true), 'תקוע 3 אימונים: נוריד 10% ונבנה חזרה');
});

// ── prefill and "next time" ───────────────────────────────────────────────
test('prefillSets: same range per set, any-range weight only, deload lowered, nothing → null', () => {
  const perf = { recent: [sess('2026-11-08', '12-15', [15, 80], [14, 80]), sess('2026-11-04', '8-10', [10, 100], [9, 100], [8, 100])] };
  assert.deepEqual(prefillSets({ perf, targetReps: '8-10', setCount: 3 }), [{ weight: 100, reps: 10 }, { weight: 100, reps: 9 }, { weight: 100, reps: 8 }]);
  assert.deepEqual(prefillSets({ perf, targetReps: '12-15', setCount: 3 }), [{ weight: 80, reps: 15 }, { weight: 80, reps: 14 }, { weight: 80, reps: 14 }]);
  assert.deepEqual(prefillSets({ perf, targetReps: '6-8', setCount: 2 }), [{ weight: 80, reps: null }, { weight: 80, reps: null }]);
  assert.deepEqual(prefillSets({ perf, targetReps: '8-10', setCount: 2, phase: 'deload', name: LEG_PRESS }), [{ weight: 90, reps: 8 }, { weight: 90, reps: 8 }]);
  // deload sessions are never the source
  const onlyDeload = { recent: [{ ...sess('2026-11-08', '8-10', [8, 90]), phase: 'deload' }] };
  assert.equal(prefillSets({ perf: onlyDeload, targetReps: '8-10', setCount: 3 }), null);
  assert.equal(prefillSets({ perf: null, targetReps: '8-10' }), null);
  // old response without `recent`
  assert.deepEqual(prefillSets({ perf: { date: 'd', sets: [{ reps: 10, weight: 50 }] }, targetReps: '8-10', setCount: 1 }), [{ weight: 50, reps: null }]);
});

test('planNextTime: exercises that go up next time, plus those one session away', () => {
  const performances = {
    [BENCH]: { recent: [sess('2026-11-01', '8-12', ...three(12, 40))] },
    [SQUAT]: { recent: [] },
    [LATERAL]: { recent: [sess('2026-11-01', '12-15', ...three(15, 8))] },
  };
  const done = (reps, weight, n = 3) => Array.from({ length: n }, () => ({ reps, weight, done: true }));
  const res = planNextTime({
    exercises: [
      { name: BENCH, targetReps: '8-12', mode: 'reps', sets: done(12, 40) },                  // 2nd at the top → increase
      { name: SQUAT, targetReps: '6-10', mode: 'reps', sets: done(10, 100) },                 // 1st at the top → oneMore
      { name: LATERAL, targetReps: '12-15', mode: 'reps', sets: done(12, 8) },                // building → not listed
      { name: PLANK, targetReps: '45-60 שניות', mode: 'time', sets: [{ durationSec: 60, done: true }] },
      { name: CRUNCHES, targetReps: '10-15', mode: 'reps', sets: [{ reps: 15, weight: 0, done: false }] }, // nothing done
    ],
    performances, now: new Date('2026-11-04T10:00:00Z').getTime(),
  });
  assert.deepEqual(res.map((x) => [x.name, x.kind, x.weight, x.reps]), [
    [BENCH, 'increase', 42.5, 8], [SQUAT, 'oneMore', 100, 10], [PLANK, 'increase', 0, null],
  ]);
  assert.equal(res[2].durationSec, 65);
  // a deload week never promises a "next time" increase
  assert.deepEqual(planNextTime({ exercises: [{ name: BENCH, targetReps: '8-12', sets: done(12, 40) }], performances, phase: 'deload' }), []);
});

// ── sleep ease, explanations, determinism ─────────────────────────────────
test('easeForSleep uses the real step when the exercise is known', () => {
  const hold = (weight, name) => ({ action: 'hold', weight, reps: 8, name, reason: { code: 'building', reps: 8 } });
  assert.equal(easeForSleep(hold(100, SQUAT)).weight, 97.5);  // barbell 2.5, not the old 5
  assert.equal(easeForSleep(hold(12, LATERAL)).weight, 10);   // dumbbell 2 kg step
  assert.equal(easeForSleep(hold(100), SQUAT).weight, 97.5);  // name as the 2nd argument
  assert.equal(easeForSleep(hold(100)).weight, 95);           // unknown → old step
  const deload = { action: 'deload', weight: 90, reps: 6, reason: { code: 'deload', from: 100 } };
  assert.equal(easeForSleep(deload), deload);
});

test('every reason code has a Hebrew and an English sentence', () => {
  const codes = ['readyTwice', 'topPlusTwo', 'oneMore', 'repsFirst', 'building', 'missedOnce', 'missedTwice', 'tooHard', 'plateau',
    'harder', 'bwAddRep', 'bwAddSet', 'timeAdd', 'timeHarder', 'deload', 'return', 'firstInRange', 'firstEver', 'sleepEase',
    'atMax', 'topRange', 'topRangeBodyweight'];
  for (const code of codes) {
    for (const extra of [{}, { kind: 'time' }, { kind: 'bodyweight' }, { kind: 'weight' }]) {
      for (const weight of [0, 40]) {
        const rec = { weight, perHand: false, reason: { code, reps: 10, from: 40, min: 8, max: 12, name: PUSH_UPS, to: 11, sets: 4, sec: 90, fromSec: 60, toSec: 65, ...extra } };
        const he = explain(rec, true); const en = explain(rec, false);
        assert.ok(he.length > 5 && !/undefined|null|NaN/.test(he), `${code} he: ${he}`);
        assert.ok(en.length > 5 && !/undefined|null|NaN/.test(en), `${code} en: ${en}`);
        assert.ok(/[א-ת]/.test(he), `${code} he is Hebrew`);
      }
    }
  }
  assert.equal(explain(null, true), '');
});

test('no sentence promises results or a fixed schedule', () => {
  const codes = ['readyTwice', 'topPlusTwo', 'oneMore', 'repsFirst', 'plateau', 'harder', 'bwAddRep', 'bwAddSet', 'timeAdd', 'timeHarder', 'deload', 'return', 'firstInRange', 'firstEver', 'atMax'];
  for (const code of codes) {
    const rec = { weight: 40, reason: { code, reps: 10, from: 40, min: 8, max: 12, name: PUSH_UPS, to: 11, sets: 4, sec: 90, fromSec: 60, toSec: 65 } };
    for (const s of [explain(rec, true), explain(rec, false)]) {
      assert.ok(!/שריר|שומן|muscle|fat|כל \d+ שבועות|every \d+ weeks|guarantee|מובטח/i.test(s), `${code}: ${s}`);
    }
  }
});

test('deterministic: same input twice gives the same answer', () => {
  const input = { recent: [sess('2026-11-01', '8-12', [10, 40], [9, 40])], targetReps: '8-12', name: BENCH };
  assert.deepEqual(recommend(input), recommend(input));
});
