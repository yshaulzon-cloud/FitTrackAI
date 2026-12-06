import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS_KEY, loadOverrides, saveOverrides, setUnitChoice, loadUnits } from './unitsStore.mjs';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

test('nothing stored: the language decides', () => {
  const s = fakeStorage();
  assert.deepEqual(loadOverrides(s), {});
  assert.deepEqual(loadUnits(s, 'en-US'), { bodyWeight: 'lb', height: 'ftin', energy: 'kcal', lift: 'lb' });
  assert.deepEqual(loadUnits(s, 'he'), { bodyWeight: 'kg', height: 'cm', energy: 'kcal', lift: 'kg' });
});

test('a choice is stored alone and survives a change of language', () => {
  const s = fakeStorage();
  const o = setUnitChoice(s, {}, 'lift', 'lb');
  assert.deepEqual(o, { lift: 'lb' });
  assert.equal(s.data[UNITS_KEY], '{"lift":"lb"}');
  assert.deepEqual(loadUnits(s, 'he'), { bodyWeight: 'kg', height: 'cm', energy: 'kcal', lift: 'lb' });
  // an explicit choice that equals the language default still sticks
  const o2 = setUnitChoice(s, o, 'bodyWeight', 'kg');
  assert.deepEqual(o2, { lift: 'lb', bodyWeight: 'kg' });
  assert.deepEqual(loadUnits(s, 'en-US'), { bodyWeight: 'kg', height: 'ftin', energy: 'kcal', lift: 'lb' });
});

test('an invalid choice changes nothing', () => {
  const s = fakeStorage();
  assert.deepEqual(setUnitChoice(s, { lift: 'lb' }, 'lift', 'stone'), { lift: 'lb' });
  assert.deepEqual(setUnitChoice(s, { lift: 'lb' }, 'colour', 'lb'), { lift: 'lb' });
  assert.equal(UNITS_KEY in s.data, false);
});

test('clearing every choice removes the key', () => {
  const s = fakeStorage({ [UNITS_KEY]: '{"lift":"lb"}' });
  assert.deepEqual(saveOverrides(s, {}), {});
  assert.equal(UNITS_KEY in s.data, false);
});

test('corrupt or unavailable storage is harmless', () => {
  assert.deepEqual(loadOverrides(fakeStorage({ [UNITS_KEY]: '{oops' })), {});
  assert.deepEqual(loadOverrides(null), {});
  assert.deepEqual(loadUnits(null, 'en-AU'), { bodyWeight: 'kg', height: 'cm', energy: 'kj', lift: 'kg' });
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  assert.deepEqual(loadOverrides(broken), {});
  assert.deepEqual(setUnitChoice(broken, {}, 'energy', 'kj'), { energy: 'kj' }); // still returns the choice for this session
});
