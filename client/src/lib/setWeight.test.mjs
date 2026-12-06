import test from 'node:test';
import assert from 'node:assert/strict';
import { propagateWeight } from './setWeight.mjs';

const three = () => [
  { weight: null, reps: 10, done: false },
  { weight: null, reps: 10, done: false },
  { weight: null, reps: 8, done: false },
];

test('a weight typed on set 1 reaches the later sets, reps stay each set\'s own', () => {
  const out = propagateWeight(three(), 0, 40);
  assert.deepEqual(out.map((s) => s.weight), [40, 40, 40]);
  assert.deepEqual(out.map((s) => s.reps), [10, 10, 8]);
});

test('a lighter set 2 carries on to set 3, set 1 keeps its weight', () => {
  const after1 = propagateWeight(three(), 0, 40);
  const out = propagateWeight(after1, 1, 35);
  assert.deepEqual(out.map((s) => s.weight), [40, 35, 35]);
});

test('sets that are already done are not changed, nor are the sets before the edited one', () => {
  const sets = [
    { weight: 40, reps: 10, done: true },
    { weight: 40, reps: 10, done: false },
    { weight: 40, reps: 10, done: true },
    { weight: 40, reps: 10, done: false },
  ];
  const out = propagateWeight(sets, 1, 45);
  assert.deepEqual(out.map((s) => s.weight), [40, 45, 40, 45]);
});

test('the input is never mutated', () => {
  const sets = three();
  const copy = JSON.parse(JSON.stringify(sets));
  propagateWeight(sets, 0, 50);
  assert.deepEqual(sets, copy);
});

test('a weight of 0 (stepper taken to the bottom) carries on too', () => {
  const out = propagateWeight(propagateWeight(three(), 0, 20), 1, 0);
  assert.deepEqual(out.map((s) => s.weight), [20, 0, 0]);
});

test('a bad index or a non-array leaves things as they are', () => {
  const sets = three();
  assert.equal(propagateWeight(sets, 5, 40), sets);
  assert.equal(propagateWeight(sets, -1, 40), sets);
  assert.equal(propagateWeight(null, 0, 40), null);
});

test('the last set changes only itself', () => {
  const out = propagateWeight(three(), 2, 30);
  assert.deepEqual(out.map((s) => s.weight), [null, null, 30]);
});
