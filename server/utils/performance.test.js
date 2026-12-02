const test = require('node:test');
const assert = require('node:assert');
const { buildPerformances } = require('./performance');

const LP = 'לחיצת רגליים (Leg Press)';
const SQ = 'סקוואט (Squat)';
const d = (s) => new Date(s);
const set = (reps, weight, done = true) => ({ reps, weight, done });

// The inline loop of routes/workout.js (POST /performance) before task 1, copied as the reference.
function oldRoute(history, names) {
  const wanted = new Set(names);
  const performances = {};
  for (const w of history) {
    for (const ex of w.exercises || []) {
      if (!wanted.has(ex.name)) continue;
      const doneSets = (ex.setLog || []).filter(s => s.done);
      if (doneSets.length === 0) continue;
      if (!performances[ex.name]) {
        performances[ex.name] = {
          date: w.date,
          sets: doneSets.map(s => ({ reps: s.reps, weight: s.weight, durationSec: s.durationSec })),
          bestWeight: 0,
          recent: [],
        };
      }
      if (performances[ex.name].recent.length < 3) {
        performances[ex.name].recent.push({
          date: w.date,
          sets: doneSets.map(s => ({ reps: s.reps, weight: s.weight })),
        });
      }
      for (const s of doneSets) {
        if (s.weight > 0 && s.weight > performances[ex.name].bestWeight) {
          performances[ex.name].bestWeight = s.weight;
        }
      }
    }
  }
  return performances;
}

// Newest first, as the route sorts it.
const history = [
  { date: d('2026-11-28'), phase: 'build', exercises: [
    { name: LP, mode: 'reps', reps: '8-10', setLog: [set(9, 100), set(9, 100), set(8, 100, false)] },
  ] },
  { date: d('2026-11-26'), phase: 'build', exercises: [
    { name: LP, mode: 'reps', reps: '12-15', setLog: [set(15, 100), set(15, 100), set(14, 100)] },
    { name: SQ, mode: 'reps', reps: '6-10', setLog: [set(8, 80)] },
  ] },
  { date: d('2026-11-20'), phase: 'deload', exercises: [
    { name: LP, mode: 'reps', reps: '8-10', setLog: [set(8, 90)] },
  ] },
  { date: d('2026-11-10'), exercises: [ // old record: no phase, no reps, no tooHard
    { name: LP, mode: 'reps', setLog: [set(10, 120), set(10, 110)] },
    { name: 'Other', mode: 'reps', setLog: [set(10, 10)] },
  ] },
  { date: d('2026-11-05'), exercises: [
    { name: LP, mode: 'reps', reps: '8-10', setLog: [set(10, 95, false)] }, // no done sets, no flag → skipped
  ] },
];

test('Leg Press sessions in two ranges both appear with their targetReps', () => {
  const p = buildPerformances(history, [LP])[LP];
  assert.deepEqual(p.recent.map((r) => r.targetReps), ['8-10', '12-15', '8-10', null]);
  assert.deepEqual(p.recent[1].sets, [
    { reps: 15, weight: 100, durationSec: undefined },
    { reps: 15, weight: 100, durationSec: undefined },
    { reps: 14, weight: 100, durationSec: undefined },
  ]);
  assert.equal(p.recent[0].sets.length, 2); // only done sets
  assert.equal(p.recent[2].phase, 'deload');
});

test('an old record without reps/phase/tooHard gets null, build, false', () => {
  const r = buildPerformances(history, [LP])[LP].recent[3];
  assert.equal(r.targetReps, null);
  assert.equal(r.phase, 'build');
  assert.equal(r.tooHard, false);
  assert.deepEqual(r.date, d('2026-11-10'));
});

test('date/sets/bestWeight: latest session with done sets, any range or phase; best over all history', () => {
  const p = buildPerformances(history, [LP])[LP];
  assert.deepEqual(p.date, d('2026-11-28'));
  assert.deepEqual(p.sets.map((s) => [s.reps, s.weight]), [[9, 100], [9, 100]]);
  assert.equal(p.bestWeight, 120);
});

test('only requested names; names may be a Set', () => {
  const out = buildPerformances(history, new Set([SQ]));
  assert.deepEqual(Object.keys(out), [SQ]);
  assert.equal(out[SQ].recent[0].targetReps, '6-10');
  assert.deepEqual(buildPerformances(history, []), {});
  assert.deepEqual(buildPerformances([], [LP]), {});
});

test('a "too hard" placeholder carries the flag but never changes date/sets/bestWeight', () => {
  const placeholder = { date: d('2026-11-29'), phase: 'build', exercises: [
    { name: LP, muscleGroup: 'רגליים', mode: 'reps', sets: 0, reps: '8-10', setLog: [], tooHard: true },
    { name: 'לחיצת רגליים קלה', mode: 'reps', reps: '8-10', setLog: [set(10, 60)] },
  ] };
  const withIt = buildPerformances([placeholder, ...history], [LP])[LP];
  const without = buildPerformances(history, [LP])[LP];
  assert.deepEqual(withIt.recent[0], { date: d('2026-11-29'), targetReps: '8-10', phase: 'build', tooHard: true, sets: [] });
  assert.deepEqual(withIt.date, without.date);
  assert.deepEqual(withIt.sets, without.sets);
  assert.equal(withIt.bestWeight, without.bestWeight);
  assert.deepEqual(withIt.recent.slice(1), without.recent.slice(0, 4));
});

test('a performed exercise flagged too hard keeps its sets and the flag', () => {
  const h = [{ date: d('2026-11-29'), phase: 'build', exercises: [
    { name: LP, mode: 'reps', reps: '8-10', tooHard: true, setLog: [set(6, 110)] },
  ] }, ...history];
  const p = buildPerformances(h, [LP])[LP];
  assert.equal(p.recent[0].tooHard, true);
  assert.deepEqual(p.sets.map((s) => s.weight), [110]);
  assert.deepEqual(p.date, d('2026-11-29'));
});

test('a name seen only as placeholders is left out, as the old route left it out', () => {
  const h = [{ date: d('2026-11-29'), exercises: [{ name: SQ, sets: 0, reps: '6-10', setLog: [], tooHard: true }] }];
  assert.deepEqual(buildPerformances(h, [SQ]), {});
});

test('recent is capped at 6, newest first', () => {
  const many = [];
  for (let i = 0; i < 10; i++) {
    many.push({ date: d(`2026-10-${String(30 - i).padStart(2, '0')}`), exercises: [{ name: LP, reps: '8-10', setLog: [set(8, 100 + i)] }] });
  }
  const p = buildPerformances(many, [LP])[LP];
  assert.equal(p.recent.length, 6);
  assert.deepEqual(p.recent.map((r) => r.sets[0].weight), [100, 101, 102, 103, 104, 105]);
  assert.equal(p.bestWeight, 109); // best over the whole given history, not only recent
});

test('timed sets keep durationSec (done with reps 0 still counts, as before)', () => {
  const h = [{ date: d('2026-11-29'), exercises: [
    { name: 'פלאנק (Plank)', mode: 'time', reps: '45-60 שניות', setLog: [{ reps: 0, weight: 0, durationSec: 50, done: true }] },
  ] }];
  const p = buildPerformances(h, ['פלאנק (Plank)'])['פלאנק (Plank)'];
  assert.deepEqual(p.sets, [{ reps: 0, weight: 0, durationSec: 50 }]);
  assert.deepEqual(p.recent[0].sets, [{ reps: 0, weight: 0, durationSec: 50 }]);
  assert.equal(p.bestWeight, 0);
});

test('old fields equal the old route code for the same history (no placeholders)', () => {
  const names = [LP, SQ, 'Other', 'Missing'];
  const oldOut = oldRoute(history, names);
  const newOut = buildPerformances(history, names);
  assert.deepEqual(Object.keys(newOut).sort(), Object.keys(oldOut).sort());
  for (const name of Object.keys(oldOut)) {
    assert.deepEqual(newOut[name].date, oldOut[name].date, name);
    assert.deepEqual(newOut[name].sets, oldOut[name].sets, name);
    assert.equal(newOut[name].bestWeight, oldOut[name].bestWeight, name);
    const firstThree = newOut[name].recent.slice(0, 3).map((r) => ({
      date: r.date, sets: r.sets.map((s) => ({ reps: s.reps, weight: s.weight })),
    }));
    assert.deepEqual(firstThree, oldOut[name].recent, name);
  }
});
