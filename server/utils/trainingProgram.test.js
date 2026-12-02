// The long-term training program engine (tasks 6, 8, 9; contract C5).
//
// Run: cd server && node --test utils/trainingProgram.test.js
const test = require('node:test');
const assert = require('node:assert');
const { startOfUserDay } = require('./dates');
const {
  BLOCK_RULES, RETURN_GAP_DAYS, weekStartOf, programStatus, stampForNewWorkout, detectPlateau,
  postponeDeload, acceptDeload, upgradeEligibility, respondUpgrade,
} = require('./trainingProgram');

const IL = 'Asia/Jerusalem';
const NY = 'America/New_York';

// Local wall-clock instant: `ymd` + `days`, at `hour` local time in tz.
function at(tz, ymd, days = 0, hour = 18) {
  const noonUtc = new Date(Date.parse(`${ymd}T12:00:00Z`) + days * 86400000);
  return new Date(startOfUserDay(tz, noonUtc).getTime() + hour * 3600000);
}
const SUN0 = '2026-01-04'; // a Sunday; block 1 week 1 in most tests

const sets = (weight, reps, n = 3) => Array.from({ length: n }, () => ({ reps, weight, done: true }));
const ex = (name, range, weight, reps, extra = {}) => ({ name, reps: range, mode: 'reps', muscleGroup: 'x', setLog: sets(weight, reps), ...extra });
const BENCH = 'לחיצת חזה שטוח (Bench Press)';
const SQUAT = 'סקוואט (Squat)';
const CURL = 'כפיפת מרפק (Bicep Curl)';
const LATERAL = 'הרמה צדדית (Lateral Raise)';

// A user whose every workout is stamped by the engine the way /workout/complete does it
// (status computed BEFORE the workout is saved).
function makeUser({ experience = 'intermediate', goal = 'bulk', tz = IL, startedAt = at(tz, SUN0, 0, 0) } = {}) {
  const u = {
    tz,
    profile: { experience, goal, timezone: tz },
    program: { startedAt, deloadPostponedBlock: null, deloadAcceptedWeek: null, upgradeOffer: { level: null, status: 'none' }, reviews: [] },
    workouts: [],
    status(now) { return programStatus({ workouts: u.workouts, program: u.program, profile: u.profile, now, tz: u.tz }); },
    train(now, exercises = [ex(CURL, '10-12', 10, 10)]) {
      const s = u.status(now);
      u.workouts.push({ date: now, ...stampForNewWorkout(s), exercises });
      return s;
    },
    patch(p) { u.program = { ...u.program, ...p }; },
  };
  return u;
}
// Week k of the program, day d (0 = Sunday), local evening.
const wk = (u, k, d = 2) => at(u.tz, SUN0, 7 * k + d);

test('weekStartOf: local Sunday 00:00, also across DST changes (Israel and New York)', () => {
  // New York springs forward on Sunday 8 Mar 2026: Wed 11 Mar belongs to the week of Sun 8 Mar (EST midnight).
  assert.strictEqual(weekStartOf(new Date('2026-03-11T12:00:00Z'), NY).toISOString(), '2026-03-08T05:00:00.000Z');
  // New York falls back on Sunday 1 Nov 2026.
  assert.strictEqual(weekStartOf(new Date('2026-11-04T12:00:00Z'), NY).toISOString(), '2026-11-01T04:00:00.000Z');
  assert.strictEqual(weekStartOf(new Date('2026-11-08T03:00:00Z'), NY).toISOString(), '2026-11-01T04:00:00.000Z'); // Sat 22:00 EST
  // Israel falls back on Sunday 25 Oct 2026.
  assert.strictEqual(weekStartOf(new Date('2026-10-28T12:00:00Z'), IL).toISOString(), '2026-10-24T21:00:00.000Z');
  // A Sunday maps to itself.
  assert.strictEqual(weekStartOf(at(IL, SUN0, 0, 10), IL).toISOString(), at(IL, SUN0, 0, 0).toISOString());
});

test('intermediate: after 5 training weeks, week 6 is the planned deload; then week 1 of block 2', () => {
  const u = makeUser({ experience: 'intermediate' });
  const s1 = u.train(wk(u, 0));
  assert.strictEqual(s1.started, true);
  assert.strictEqual(s1.blockIndex, 1);
  assert.strictEqual(s1.weekInBlock, 1);
  assert.strictEqual(s1.blockLength, 6);
  assert.strictEqual(s1.phase, 'build');
  assert.strictEqual(s1.stage, 'build');
  assert.strictEqual(s1.nextDeloadWeekStart, at(IL, SUN0, 35, 0).toISOString());
  for (let k = 1; k < 5; k++) u.train(wk(u, k));
  const s6 = u.status(wk(u, 5, 1));
  assert.strictEqual(s6.phase, 'deload');
  assert.strictEqual(s6.weekInBlock, 6);
  assert.strictEqual(s6.blockLength, 6);
  assert.deepStrictEqual(s6.deload, { planned: true, early: false, suggested: false, canPostpone: true, postponed: false });
  assert.strictEqual(s6.nextDeloadWeekStart, s6.weekStart);
  assert.strictEqual(s6.trainingWeeks, 5);
  assert.deepStrictEqual(stampForNewWorkout(s6), { phase: 'deload', blockIndex: 1 });
  u.train(wk(u, 5));
  // after a deload workout this week it can no longer be postponed
  assert.strictEqual(u.status(wk(u, 5, 4)).deload.canPostpone, false);
  const s7 = u.status(wk(u, 6, 1));
  assert.strictEqual(s7.blockIndex, 2);
  assert.strictEqual(s7.weekInBlock, 1);
  assert.strictEqual(s7.phase, 'build');
  assert.strictEqual(s7.completedBlocks, 1);
  assert.strictEqual(s7.trainingWeeks, 6);

  // The same history without any stamps (old records / replay by rules) gives the same answer.
  const bare = u.workouts.map(({ date, exercises }) => ({ date, exercises }));
  const s7b = programStatus({ workouts: bare, program: u.program, profile: u.profile, now: wk(u, 6, 1), tz: IL });
  assert.strictEqual(s7b.blockIndex, 2);
  assert.strictEqual(s7b.weekInBlock, 1);
  const s6b = programStatus({ workouts: bare.slice(0, 5), program: u.program, profile: u.profile, now: wk(u, 5, 1), tz: IL });
  assert.strictEqual(s6b.phase, 'deload');
});

test('advanced: 4 build + 1 deload', () => {
  const u = makeUser({ experience: 'advanced' });
  for (let k = 0; k < 4; k++) u.train(wk(u, k));
  const s = u.status(wk(u, 4));
  assert.strictEqual(s.phase, 'deload');
  assert.strictEqual(s.blockLength, 5);
  assert.strictEqual(s.weekInBlock, 5);
});

test('an empty week in the middle does not advance the block', () => {
  const u = makeUser({ experience: 'intermediate' });
  u.train(wk(u, 0, 2));
  u.train(wk(u, 1, 6)); // Saturday
  // week 2: nothing (vacation); week 3 Monday → gap 9 days, not a return
  const s = u.status(wk(u, 3, 1));
  assert.strictEqual(s.phase, 'build');
  assert.strictEqual(s.weekInBlock, 3);
  assert.strictEqual(s.trainingWeeks, 2);
  // the deload moves back by the empty week
  assert.strictEqual(s.nextDeloadWeekStart, at(IL, SUN0, 7 * 6, 0).toISOString());
});

test('return from a break (D2): 15 days without a workout → return, and that week is not counted', () => {
  const u = makeUser({ experience: 'intermediate' });
  for (let k = 0; k < 3; k++) u.train(wk(u, k)); // Tuesdays, last 20 Jan
  const last = wk(u, 2);
  const d13 = new Date(last.getTime() + 13 * 86400000); // Mon of week 4
  assert.strictEqual(u.status(d13).phase, 'build');
  const d15 = new Date(last.getTime() + 15 * 86400000); // Wed of week 4
  const s = u.status(d15);
  assert.strictEqual(RETURN_GAP_DAYS, 14);
  assert.strictEqual(s.phase, 'return');
  assert.strictEqual(s.weekInBlock, 4);
  assert.deepStrictEqual(stampForNewWorkout(s), { phase: 'return', blockIndex: 1 });
  // the next deload moves by the uncounted return week: weeks 4 (return), 5, 6 build → 7 deload
  assert.strictEqual(s.nextDeloadWeekStart, at(IL, SUN0, 7 * 7, 0).toISOString());
  u.train(d15);
  const next = u.status(wk(u, 5, 1));
  assert.strictEqual(next.phase, 'build');
  assert.strictEqual(next.weekInBlock, 4); // weeks 0,1,2 counted; the return week was not
  assert.strictEqual(next.trainingWeeks, 3);
  // without stamps the gap rule gives the same
  const bare = u.workouts.map(({ date, exercises }) => ({ date, exercises }));
  assert.strictEqual(programStatus({ workouts: bare, program: u.program, profile: u.profile, now: wk(u, 5, 1), tz: IL }).weekInBlock, 4);
});

test('a break when the deload was already due replaces the deload: the return week opens the next block (R5)', () => {
  const u = makeUser({ experience: 'intermediate' });
  for (let k = 0; k < 5; k++) u.train(wk(u, k));
  const s = u.status(wk(u, 7, 3)); // 3 weeks later
  assert.strictEqual(s.phase, 'return');
  assert.strictEqual(s.blockIndex, 2);
  assert.strictEqual(s.weekInBlock, 1);
  assert.strictEqual(s.completedBlocks, 1);
});

test('postpone (once per block, by one week): the second postpone in the same block is rejected', () => {
  const u = makeUser({ experience: 'intermediate' });
  for (let k = 0; k < 5; k++) u.train(wk(u, k));
  let s = u.status(wk(u, 5, 1));
  const first = postponeDeload(u.program, s);
  assert.deepStrictEqual(first, { ok: true, patch: { deloadPostponedBlock: 1 } });
  u.patch(first.patch);
  s = u.status(wk(u, 5, 1));
  assert.strictEqual(s.phase, 'build');
  assert.strictEqual(s.weekInBlock, 6);
  assert.strictEqual(s.blockLength, 7);
  assert.strictEqual(s.deload.postponed, true);
  assert.strictEqual(s.nextDeloadWeekStart, at(IL, SUN0, 7 * 6, 0).toISOString());
  assert.deepStrictEqual(postponeDeload(u.program, s), { ok: false, code: 'cannotPostpone' });
  u.train(wk(u, 5));
  s = u.status(wk(u, 6, 1));
  assert.strictEqual(s.phase, 'deload');
  assert.strictEqual(s.weekInBlock, 7);
  assert.strictEqual(s.deload.canPostpone, false);
  assert.deepStrictEqual(postponeDeload(u.program, s), { ok: false, code: 'cannotPostpone' });
  u.train(wk(u, 6));
  s = u.status(wk(u, 7, 1));
  assert.strictEqual(s.blockIndex, 2);
  assert.strictEqual(s.weekInBlock, 1);
  // block 2 may postpone again
  for (let k = 7; k < 12; k++) u.train(wk(u, k));
  s = u.status(wk(u, 12, 1));
  assert.strictEqual(s.phase, 'deload');
  assert.strictEqual(postponeDeload(u.program, s).ok, true);
  // a build week cannot be "postponed"
  assert.deepStrictEqual(postponeDeload(u.program, u.status(wk(u, 7, 3))), { ok: false, code: 'cannotPostpone' });
});

test('postponed history is kept by the stamps when deloadPostponedBlock is later overwritten', () => {
  const u = makeUser({ experience: 'intermediate' });
  for (let k = 0; k < 5; k++) u.train(wk(u, k));
  u.patch(postponeDeload(u.program, u.status(wk(u, 5, 1))).patch);
  for (let k = 5; k < 7; k++) u.train(wk(u, k)); // week 6 build (postponed), week 7 deload
  for (let k = 7; k < 12; k++) u.train(wk(u, k)); // block 2 build weeks 1-5
  u.patch(postponeDeload(u.program, u.status(wk(u, 12, 1))).patch); // block 2 postpones too
  const s = u.status(wk(u, 12, 1));
  assert.strictEqual(s.blockIndex, 2);
  assert.strictEqual(s.weekInBlock, 6);
  assert.strictEqual(s.phase, 'build');
});

test("inconsistent 'build' stamps never keep a planned block open past one extra week; 400 workouts stay fast", () => {
  const workouts = [];
  for (let k = 0; k < 200; k++) {
    for (const d of [1, 4]) {
      workouts.push({ date: at(IL, SUN0, 7 * k + d), phase: 'build', blockIndex: null, exercises: [ex(SQUAT, '8-12', 60 + k, 8), ex(BENCH, '8-12', 50 + k, 8)] });
    }
  }
  const t0 = Date.now();
  const s = programStatus({ workouts, program: { startedAt: at(IL, SUN0, 0, 0) }, profile: { experience: 'intermediate' }, now: at(IL, SUN0, 7 * 200 + 2), tz: IL });
  const ms = Date.now() - t0;
  // 7-week blocks (5 build + 1 tolerated + forced deload): 196 weeks = 28 blocks, then 4 counted → week 5
  assert.strictEqual(s.blockIndex, 29);
  assert.strictEqual(s.weekInBlock, 5);
  assert.ok(ms < 1000, `programStatus took ${ms} ms`);
});

test('beginner without a plateau never gets a deload; blocks of 6 build weeks', () => {
  const u = makeUser({ experience: 'beginner' });
  for (let k = 0; k < 20; k++) {
    const s = u.train(wk(u, k), [ex(SQUAT, '8-12', 40 + 2.5 * k, 10), ex(BENCH, '8-12', 30 + 2.5 * k, 10)]);
    assert.strictEqual(s.phase, 'build', `week ${k}`);
    assert.strictEqual(s.deload.planned, false);
    assert.strictEqual(s.deload.suggested, false);
    assert.strictEqual(s.nextDeloadWeekStart, null);
    assert.strictEqual(s.blockLength, 6);
    if (k === 0) assert.strictEqual(s.stage, 'foundation');
  }
  const s = u.status(wk(u, 20));
  assert.strictEqual(s.blockIndex, 4);
  assert.strictEqual(s.weekInBlock, 3);
  assert.strictEqual(s.stage, 'build');
  assert.strictEqual(s.completedBlocks, 3);
});

test('beginner with a general plateau: deload suggested, starts only after acceptDeload, closes the block', () => {
  const u = makeUser({ experience: 'beginner' });
  const stuck = () => [ex(SQUAT, '8-12', 60, 8), ex(BENCH, '8-12', 50, 8)];
  for (let k = 0; k < 3; k++) u.train(wk(u, k), stuck());
  let s = u.status(wk(u, 3, 1));
  assert.strictEqual(s.plateau.general, true);
  assert.strictEqual(s.plateau.reason, 'compounds');
  assert.strictEqual(s.deload.suggested, true);
  assert.strictEqual(s.phase, 'build'); // nothing changes without the user's tap
  assert.deepStrictEqual(postponeDeload(u.program, s), { ok: false, code: 'cannotPostpone' });
  const acc = acceptDeload(u.program, s);
  assert.strictEqual(acc.ok, true);
  assert.strictEqual(new Date(acc.patch.deloadAcceptedWeek).toISOString(), s.weekStart);
  u.patch(acc.patch);
  s = u.status(wk(u, 3, 1));
  assert.strictEqual(s.phase, 'deload');
  assert.strictEqual(s.deload.early, true);
  assert.strictEqual(s.deload.planned, false);
  assert.strictEqual(s.deload.suggested, false);
  assert.strictEqual(s.weekInBlock, 4);
  assert.strictEqual(s.blockLength, 4); // the early deload closes the block
  assert.strictEqual(s.nextDeloadWeekStart, s.weekStart);
  assert.strictEqual(s.deload.canPostpone, true); // an accepted early deload can be postponed too
  u.train(wk(u, 3), stuck());
  // once a deload workout is logged it can't
  s = u.status(wk(u, 3, 4));
  assert.strictEqual(s.deload.canPostpone, false);
  assert.deepStrictEqual(postponeDeload(u.program, s), { ok: false, code: 'cannotPostpone' });
  s = u.status(wk(u, 4, 1));
  assert.strictEqual(s.blockIndex, 2);
  assert.strictEqual(s.weekInBlock, 1);
  assert.strictEqual(s.phase, 'build');
  assert.strictEqual(s.deload.suggested, false); // not right after a deload (and the window restarted)
  // accepted deload survives a later overwrite of deloadAcceptedWeek (the stamps keep it)
  u.patch({ deloadAcceptedWeek: null });
  assert.strictEqual(u.status(wk(u, 4, 1)).blockIndex, 2);
});

test('acceptDeload without a suggestion is rejected', () => {
  const u = makeUser({ experience: 'beginner' });
  u.train(wk(u, 0));
  assert.deepStrictEqual(acceptDeload(u.program, u.status(wk(u, 1))), { ok: false, code: 'noDeloadSuggested' });
});

test('intermediate plateau can bring the planned deload forward', () => {
  const u = makeUser({ experience: 'intermediate' });
  for (let k = 0; k < 3; k++) u.train(wk(u, k), [ex(SQUAT, '6-10', 100, 6), ex(BENCH, '6-10', 70, 6)]);
  let s = u.status(wk(u, 3, 1));
  assert.strictEqual(s.deload.suggested, true);
  u.patch(acceptDeload(u.program, s).patch);
  s = u.status(wk(u, 3, 1));
  assert.strictEqual(s.phase, 'deload');
  assert.strictEqual(s.deload.early, true);
  assert.strictEqual(s.deload.canPostpone, true);
  u.train(wk(u, 3));
  assert.strictEqual(u.status(wk(u, 4)).blockIndex, 2);
});

test('postponing an accepted early deload only clears deloadAcceptedWeek; the planned deload keeps its postpone', () => {
  const u = makeUser({ experience: 'intermediate' });
  const stuck = () => [ex(SQUAT, '6-10', 100, 6), ex(BENCH, '6-10', 70, 6)];
  for (let k = 0; k < 3; k++) u.train(wk(u, k), stuck());
  u.patch(acceptDeload(u.program, u.status(wk(u, 3, 1))).patch);
  let s = u.status(wk(u, 3, 1));
  assert.strictEqual(s.phase, 'deload');
  const p = postponeDeload(u.program, s);
  assert.deepStrictEqual(p, { ok: true, patch: { deloadAcceptedWeek: null } });
  u.patch(p.patch);
  s = u.status(wk(u, 3, 1));
  assert.strictEqual(s.phase, 'build');
  assert.strictEqual(s.weekInBlock, 4);
  assert.strictEqual(s.deload.postponed, false);
  assert.strictEqual(u.program.deloadPostponedBlock, null);
  assert.strictEqual(s.deload.suggested, true); // may show again this week (client has a per-week "not now")
  // the planned deload of this block can still be postponed once
  for (let k = 3; k < 5; k++) u.train(wk(u, k), [ex(CURL, '10-12', 10, 10)]);
  s = u.status(wk(u, 5, 1));
  assert.strictEqual(s.phase, 'deload');
  assert.strictEqual(s.deload.planned, true);
  assert.strictEqual(s.deload.canPostpone, true);
  assert.deepStrictEqual(postponeDeload(u.program, s), { ok: true, patch: { deloadPostponedBlock: 1 } });
});

test("goal 'maintain': no planned deload, the block keeps its length", () => {
  const u = makeUser({ experience: 'intermediate', goal: 'maintain' });
  for (let k = 0; k < 5; k++) u.train(wk(u, k));
  const s = u.status(wk(u, 5));
  assert.strictEqual(s.phase, 'build');
  assert.strictEqual(s.blockLength, 6);
  assert.strictEqual(s.nextDeloadWeekStart, null);
  u.train(wk(u, 5));
  assert.strictEqual(u.status(wk(u, 6)).blockIndex, 2);
});

test('Asia/Jerusalem vs America/New_York around a DST change: weeks bucketed by each local Sunday', () => {
  // Saturday 23:30 New York is already Sunday morning in Israel. New York springs forward on 8 Mar 2026.
  const instants = [];
  for (let k = 0; k < 4; k++) {
    instants.push(at(NY, '2026-03-07', 7 * k, 23.5)); // Sat 23:30 NY
    instants.push(at(NY, '2026-03-08', 7 * k, 10)); // Sun 10:00 NY
  }
  const workouts = instants.map((date) => ({ date, exercises: [ex(CURL, '10-12', 10, 10)] }));
  const now = new Date('2026-04-01T12:00:00Z');
  const forTz = (tz) => programStatus({
    workouts,
    program: { startedAt: weekStartOf(new Date('2026-03-02T12:00:00Z'), tz) },
    profile: { experience: 'intermediate', goal: 'bulk', timezone: tz },
    now,
  });
  const ny = forTz(NY);
  const il = forTz(IL);
  // NY: weeks of 1, 8, 15, 22 Mar are past training weeks; 29 Mar is the current one.
  assert.strictEqual(ny.weekStart, '2026-03-29T04:00:00.000Z');
  assert.strictEqual(ny.weekInBlock, 5);
  // Israel: both workouts of each weekend fall in one week (8, 15, 22 Mar); 29 Mar is current.
  assert.strictEqual(il.weekStart, '2026-03-28T21:00:00.000Z');
  assert.strictEqual(il.weekInBlock, 4);
  assert.strictEqual(ny.trainingWeeks, 5);
  assert.strictEqual(il.trainingWeeks, 4);
});

test('existing user: startedAt in the future → not started, stamp blockIndex null, plan unchanged', () => {
  const now = at(IL, SUN0, 3); // Wednesday
  const nextSunday = at(IL, SUN0, 7, 0);
  const workouts = [{ date: at(IL, SUN0, -40), exercises: [] }, { date: at(IL, SUN0, 1), exercises: [] }];
  const s = programStatus({ workouts, program: { startedAt: nextSunday }, profile: { experience: 'intermediate' }, now, tz: IL });
  assert.strictEqual(s.started, false);
  assert.strictEqual(s.startsAt, nextSunday.toISOString());
  assert.strictEqual(s.phase, 'build');
  assert.strictEqual(s.blockIndex, 1);
  assert.deepStrictEqual(stampForNewWorkout(s), { phase: 'build', blockIndex: null });
  assert.strictEqual(s.upgrade.show, false);
  // no program document / startedAt null
  const none = programStatus({ workouts: [], program: null, profile: { experience: 'beginner' }, now, tz: IL });
  assert.strictEqual(none.started, false);
  assert.strictEqual(none.startsAt, null);
  assert.strictEqual(none.stage, 'foundation');
  // on the start Sunday the program begins at block 1 week 1, the earlier workouts don't count
  const s2 = programStatus({ workouts, program: { startedAt: nextSunday }, profile: { experience: 'intermediate' }, now: at(IL, SUN0, 8), tz: IL });
  assert.strictEqual(s2.started, true);
  assert.strictEqual(s2.weekInBlock, 1);
  assert.strictEqual(s2.trainingWeeks, 0);
});

// ── plateau (task 8) ──────────────────────────────────────────────────────────────────────────
const sess = (day, exercises, phase) => ({ date: at(IL, SUN0, day), phase, exercises });
const NOW_P = at(IL, SUN0, 15);

test('plateau: 3 sessions of 60×8 over 3 weeks → plateau', () => {
  const w = [0, 7, 14].map((d) => sess(d, [ex(BENCH, '8-12', 60, 8)]));
  const p = detectPlateau(w, { now: NOW_P, tz: IL });
  assert.strictEqual(p.exercises.length, 1);
  assert.deepStrictEqual(p.exercises[0], { name: BENCH, targetReps: '8-12', sessions: 3, bestE1rm: 76 });
  assert.strictEqual(p.general, false); // one compound is not a general plateau
});

test('plateau: only 2 sessions → none; an improvement → none; span < 14 days → none', () => {
  assert.strictEqual(detectPlateau([0, 7].map((d) => sess(d, [ex(BENCH, '8-12', 60, 8)])), { now: NOW_P, tz: IL }).exercises.length, 0);
  const better = [sess(0, [ex(BENCH, '8-12', 60, 8)]), sess(7, [ex(BENCH, '8-12', 60, 8)]), sess(14, [ex(BENCH, '8-12', 60, 9)])];
  assert.strictEqual(detectPlateau(better, { now: NOW_P, tz: IL }).exercises.length, 0);
  const short = [0, 4, 8].map((d) => sess(d, [ex(BENCH, '8-12', 60, 8)]));
  assert.strictEqual(detectPlateau(short, { now: NOW_P, tz: IL }).exercises.length, 0);
});

test('plateau: different rep ranges do not mix; "8-12", "8–12" and "8-12 חזרות" are one range', () => {
  const mixed = [sess(0, [ex(BENCH, '8-12', 60, 8)]), sess(7, [ex(BENCH, '12-15', 40, 12)]), sess(14, [ex(BENCH, '8-12', 60, 8)])];
  assert.strictEqual(detectPlateau(mixed, { now: NOW_P, tz: IL }).exercises.length, 0);
  const spelled = [sess(0, [ex(BENCH, '8-12', 60, 8)]), sess(7, [ex(BENCH, '8–12', 60, 8)]), sess(14, [ex(BENCH, '8-12 חזרות', 60, 8)])];
  assert.strictEqual(detectPlateau(spelled, { now: NOW_P, tz: IL }).exercises.length, 1);
});

test('plateau: above 12 reps the reps at the top weight are compared', () => {
  const flat = [0, 7, 14].map((d) => sess(d, [ex(LATERAL, '12-15', 8, 15)]));
  const p = detectPlateau(flat, { now: NOW_P, tz: IL });
  assert.strictEqual(p.exercises.length, 1);
  assert.strictEqual(p.exercises[0].bestE1rm, null);
  const moreReps = [sess(0, [ex(LATERAL, '12-15', 8, 15)]), sess(7, [ex(LATERAL, '12-15', 8, 15)]), sess(14, [ex(LATERAL, '12-15', 8, 16)])];
  assert.strictEqual(detectPlateau(moreReps, { now: NOW_P, tz: IL }).exercises.length, 0);
});

test('plateau: deload / return sessions are not build sessions and restart the window; stale groups are ignored', () => {
  const w = [sess(0, [ex(BENCH, '8-12', 60, 8)]), sess(7, [ex(BENCH, '8-12', 60, 8)], 'deload'), sess(14, [ex(BENCH, '8-12', 60, 8)])];
  assert.strictEqual(detectPlateau(w, { now: NOW_P, tz: IL }).exercises.length, 0);
  const old = [0, 7, 14].map((d) => sess(d, [ex(BENCH, '8-12', 60, 8)]));
  assert.strictEqual(detectPlateau(old, { now: at(IL, SUN0, 40), tz: IL }).exercises.length, 0);
});

test('general plateau: two compounds stuck or declining; one isolation is not enough', () => {
  const declining = [sess(0, [ex(SQUAT, '6-10', 100, 8), ex(CURL, '10-12', 12, 10)]), sess(3, [ex(SQUAT, '6-10', 100, 7), ex(CURL, '10-12', 12, 10)]), sess(6, [ex(SQUAT, '6-10', 95, 7), ex(CURL, '10-12', 12, 10)])];
  const withBench = declining.map((w, i) => ({ ...w, exercises: [...w.exercises, ex(BENCH, '6-10', 70, 8 - i)] }));
  const p = detectPlateau(withBench, { now: at(IL, SUN0, 7), tz: IL });
  assert.strictEqual(p.general, true);
  assert.strictEqual(p.reason, 'compounds');
  assert.strictEqual(p.exercises.length, 0); // short span: declining, not plateau
  assert.deepStrictEqual(p.declining.map((e) => e.name).sort(), [BENCH, SQUAT].sort());
  const curlOnly = detectPlateau(declining, { now: at(IL, SUN0, 7), tz: IL });
  assert.strictEqual(curlOnly.general, false);
});

test("general plateau: 'too hard' on 2 different exercises within 7 days (placeholders count for the flag only)", () => {
  const placeholder = (name) => ({ name, reps: '8-12', mode: 'reps', sets: 0, setLog: [], tooHard: true });
  const w = [sess(10, [placeholder(BENCH), ex('שכיבות סמיכה בשיפוע (Incline Push Ups)', '8-12', 0, 10)]), sess(14, [placeholder(SQUAT)])];
  const p = detectPlateau(w, { now: NOW_P, tz: IL });
  assert.strictEqual(p.general, true);
  assert.strictEqual(p.reason, 'tooHard');
  assert.strictEqual(p.exercises.length, 0);
  // more than 7 days apart from now → no
  assert.strictEqual(detectPlateau([sess(2, [placeholder(BENCH)]), sess(14, [placeholder(SQUAT)])], { now: NOW_P, tz: IL }).general, false);
  // the same exercise twice → no
  assert.strictEqual(detectPlateau([sess(12, [placeholder(BENCH)]), sess(14, [placeholder(BENCH)])], { now: NOW_P, tz: IL }).general, false);
});

// ── level upgrade (task 9) ────────────────────────────────────────────────────────────────────
test('upgrade: beginner after 24 training weeks + 4 blocks → eligible; 23 weeks → not', () => {
  const u = makeUser({ experience: 'beginner' });
  for (let k = 0; k < 23; k++) u.train(wk(u, k));
  let s = u.status(wk(u, 23, 0));
  assert.strictEqual(s.trainingWeeks, 23);
  assert.deepStrictEqual(s.upgrade, { eligible: false, to: 'intermediate', show: false });
  u.train(wk(u, 23));
  s = u.status(wk(u, 24, 0));
  assert.strictEqual(s.trainingWeeks, 24);
  assert.strictEqual(s.completedBlocks, 4);
  assert.strictEqual(s.blockIndex, 5);
  assert.strictEqual(s.stage, 'progress');
  assert.deepStrictEqual(s.upgrade, { eligible: true, to: 'intermediate', show: true });
});

test("upgrade: 'later' hides the offer for 2 blocks", () => {
  const u = makeUser({ experience: 'beginner' });
  for (let k = 0; k < 24; k++) u.train(wk(u, k));
  let s = u.status(wk(u, 24, 0));
  const later = respondUpgrade(u.program, s, false);
  assert.strictEqual(later.ok, true);
  assert.strictEqual(later.experience, null);
  assert.deepStrictEqual(later.patch.upgradeOffer, { level: 'intermediate', status: 'later', fromLevel: 'beginner', respondedAtBlock: 5, effectiveBlock: null });
  u.patch(later.patch);
  assert.strictEqual(u.status(wk(u, 24, 0)).upgrade.show, false);
  for (let k = 24; k < 36; k++) {
    s = u.train(wk(u, k));
    assert.strictEqual(s.upgrade.show, false, `week ${k} block ${s.blockIndex}`);
  }
  s = u.status(wk(u, 36, 0));
  assert.strictEqual(s.blockIndex, 7);
  assert.strictEqual(s.upgrade.show, true);
  assert.strictEqual(s.effectiveExperience, 'beginner');
});

test('upgrade: accept → effectiveExperience switches at effectiveBlock (next block boundary)', () => {
  const u = makeUser({ experience: 'beginner' });
  for (let k = 0; k < 24; k++) u.train(wk(u, k));
  // accepted in block 5 before any workout in it → effective from block 5 now
  const s0 = u.status(wk(u, 24, 0));
  assert.strictEqual(s0.blockWorkouts, 0);
  assert.strictEqual(respondUpgrade(u.program, s0, true).patch.upgradeOffer.effectiveBlock, 5);
  // accepted after a workout in block 5 → effective from block 6
  u.train(wk(u, 24));
  const s1 = u.status(wk(u, 24, 4));
  const acc = respondUpgrade(u.program, s1, true);
  assert.strictEqual(acc.ok, true);
  assert.strictEqual(acc.experience, 'intermediate');
  assert.deepStrictEqual(acc.patch.upgradeOffer, { level: 'intermediate', status: 'accepted', fromLevel: 'beginner', respondedAtBlock: 5, effectiveBlock: 6 });
  u.patch(acc.patch);
  u.profile = { ...u.profile, experience: 'intermediate' }; // the route updates the profile right away
  let s = u.status(wk(u, 24, 4));
  assert.strictEqual(s.effectiveExperience, 'beginner');
  assert.strictEqual(s.blockLength, 6);
  assert.strictEqual(s.nextDeloadWeekStart, null);
  assert.strictEqual(s.upgrade.show, false);
  assert.strictEqual(respondUpgrade(u.program, s, true).ok, false); // nothing to answer twice
  for (let k = 25; k < 30; k++) u.train(wk(u, k));
  s = u.status(wk(u, 30, 1));
  assert.strictEqual(s.blockIndex, 6);
  assert.strictEqual(s.effectiveExperience, 'intermediate');
  assert.strictEqual(s.blockLength, 6);
  assert.strictEqual(s.nextDeloadWeekStart, at(IL, SUN0, 7 * 35, 0).toISOString());
  assert.strictEqual(s.levelSince, at(IL, SUN0, 7 * 30, 0).toISOString());
  assert.deepStrictEqual(s.upgrade, { eligible: false, to: 'advanced', show: false });
});

test('upgrade: intermediate → advanced after 18 months at intermediate', () => {
  const program = { startedAt: at(IL, '2025-01-05', 0, 0), upgradeOffer: { status: 'none' } };
  const status = { started: true, effectiveExperience: 'intermediate', blockIndex: 14, levelSince: program.startedAt.toISOString() };
  const profile = { timezone: IL };
  assert.strictEqual(upgradeEligibility({ status, program, profile, now: at(IL, '2026-07-04', 0, 12) }).eligible, false);
  assert.deepStrictEqual(upgradeEligibility({ status, program, profile, now: at(IL, '2026-07-05', 0, 12) }), { eligible: true, to: 'advanced', show: true });
  // advanced has nowhere to go
  assert.deepStrictEqual(upgradeEligibility({ status: { ...status, effectiveExperience: 'advanced' }, program, profile, now: at(IL, '2030-01-01') }), { eligible: false, to: null, show: false });
});

test('BLOCK_RULES and stampForNewWorkout follow the contract', () => {
  assert.deepStrictEqual(BLOCK_RULES, {
    beginner: { buildWeeks: 6, plannedDeload: false },
    intermediate: { buildWeeks: 5, plannedDeload: true },
    advanced: { buildWeeks: 4, plannedDeload: true },
  });
  assert.deepStrictEqual(stampForNewWorkout({ started: true, phase: 'return', blockIndex: 3 }), { phase: 'return', blockIndex: 3 });
  assert.deepStrictEqual(stampForNewWorkout({ started: false, phase: 'build', blockIndex: 1 }), { phase: 'build', blockIndex: null });
});
