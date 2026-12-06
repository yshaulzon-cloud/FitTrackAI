// Run with:  node --test src/lib/bodyWeightReview.test.mjs   (from client/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyAverage, formatSignedKg, weeklyTargetText, MIN_WEEKS_FOR_AVERAGE } from './bodyWeightReview.mjs';

test('weekly average: change / weeks, only from 2 weeks between the readings', () => {
  assert.equal(MIN_WEEKS_FOR_AVERAGE, 2);
  assert.equal(weeklyAverage({ start: 80, end: 81.1, change: 1.1, weeks: 5 }), 0.22);
  assert.equal(weeklyAverage({ start: 80, end: 78.5, weeks: 6 }), -0.25); // no `change` field
  assert.equal(weeklyAverage({ start: 80, end: 80.4, change: 0.4, weeks: 1.4 }), null);
  assert.equal(weeklyAverage({ start: 80, end: 80, change: 0, weeks: 4 }), 0);
  assert.equal(weeklyAverage(null), null);
  assert.equal(weeklyAverage({ weeks: 4 }), null);
});

test('signed kg: minus sign, plus sign, plain zero', () => {
  assert.equal(formatSignedKg(0.22), '+0.22');
  assert.equal(formatSignedKg(-0.25), '−0.25');
  assert.equal(formatSignedKg(0), '0');
  assert.equal(formatSignedKg(-0.001), '0');
  assert.equal(formatSignedKg(undefined), '');
});

test('weekly target: the calculateWeeklyWeightTarget object as a range', () => {
  assert.equal(weeklyTargetText({ direction: 'loss', min: 0.4, max: 0.8 }), '−0.4 – −0.8');
  assert.equal(weeklyTargetText({ direction: 'loss', min: 0, max: 0.24 }), '0 – −0.24');
  assert.equal(weeklyTargetText({ direction: 'gain', min: 0.09, max: 0.18, monthlyMin: 0.4 }), '+0.09 – +0.18');
  assert.equal(weeklyTargetText({ direction: 'stable', min: 0, max: 0.5 }), '±0.5');
  assert.equal(weeklyTargetText({ direction: 'loss', min: 0.4, max: 0.8 }, 1 / 0.45359237), '−0.9 – −1.8');
  assert.equal(formatSignedKg(-0.25, 1 / 0.45359237), '−0.6');
  assert.equal(formatSignedKg(0.001, 1 / 0.45359237), '0');
  assert.equal(weeklyTargetText(0.2), '');      // an old number-shaped value: nothing shown
  assert.equal(weeklyTargetText(null), '');
  assert.equal(weeklyTargetText({ direction: 'sideways', min: 1, max: 2 }), '');
});
