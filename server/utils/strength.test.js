// Run: cd server && node --test utils/strength.test.js
const test = require('node:test');
const assert = require('node:assert');
const { doneSets, e1rm, topSet, bestE1rm } = require('./strength');

test('e1rm: Epley up to 12 reps, null above it or without a load', () => {
  assert.strictEqual(e1rm(100, 10), 133.3);
  assert.strictEqual(e1rm(60, 8), 76);
  assert.strictEqual(e1rm(100, 1), 103.3);
  assert.strictEqual(e1rm(40, 13), null);
  assert.strictEqual(e1rm(0, 10), null);
  assert.strictEqual(e1rm(null, 10), null);
  assert.strictEqual(e1rm(50, 0), null);
});

test('doneSets keeps only done sets with reps', () => {
  const sets = doneSets([
    { reps: 10, weight: 40, done: true },
    { reps: 10, weight: 40, done: false },
    { reps: null, durationSec: 60, done: true },
    { reps: 0, weight: 40, done: true },
  ]);
  assert.deepStrictEqual(sets, [{ reps: 10, weight: 40, done: true }]);
  assert.deepStrictEqual(doneSets(undefined), []);
});

test('topSet: heaviest set, more reps on a tie, null for bodyweight', () => {
  assert.deepStrictEqual(topSet([{ weight: 40, reps: 12 }, { weight: 45, reps: 6 }, { weight: 45, reps: 8 }]), { weight: 45, reps: 8 });
  assert.strictEqual(topSet([{ weight: null, reps: 15 }]), null);
  assert.strictEqual(topSet([]), null);
});

test('bestE1rm ignores sets above 12 reps', () => {
  assert.strictEqual(bestE1rm([{ weight: 40, reps: 15 }, { weight: 50, reps: 6 }]), 60);
  assert.strictEqual(bestE1rm([{ weight: 40, reps: 15 }]), null);
});
