import test from 'node:test';
import assert from 'node:assert/strict';
import {
  progressPct, exerciseProgressPct, volumeProgressPct, averagePct, progressTone, progressBadge, progressText,
} from './workoutProgress.mjs';
import { HE, EN } from './testTr.mjs';

test('42.5×10 against 40×10 is +6%', () => {
  assert.equal(progressPct({ weight: 42.5, reps: 10 }, { weight: 40, reps: 10 }), 6);
});

test('more reps at the same weight, fewer reps, and no change', () => {
  assert.equal(progressPct({ weight: 40, reps: 12 }, { weight: 40, reps: 10 }), 20);
  assert.equal(progressPct({ weight: 40, reps: 9 }, { weight: 40, reps: 10 }), -10);
  assert.equal(progressPct({ weight: 40, reps: 10 }, { weight: 40, reps: 10 }), 0);
});

test('body-weight sets compare reps; timed sets compare seconds', () => {
  assert.equal(progressPct({ reps: 12 }, { reps: 10 }), 20);
  assert.equal(progressPct({ weight: 0, reps: 15 }, { weight: null, reps: 10 }), 50);
  assert.equal(progressPct({ durationSec: 60 }, { durationSec: 45 }, 'time'), 33);
});

test('nothing to compare against gives null, never a made-up number', () => {
  assert.equal(progressPct({ weight: 40, reps: 10 }, undefined), null);
  assert.equal(progressPct({ weight: 40, reps: 10 }, null), null);
  assert.equal(progressPct({ weight: 40, reps: 0 }, { weight: 40, reps: 10 }), null);
  assert.equal(progressPct({ weight: 40, reps: 10 }, { weight: 40, reps: 0 }), null);
  assert.equal(progressPct({ durationSec: 0 }, { durationSec: 45 }, 'time'), null);
  // one weighted, the other not: not comparable
  assert.equal(progressPct({ weight: 20, reps: 10 }, { weight: 0, reps: 10 }), null);
  assert.equal(progressPct({ weight: 0, reps: 10 }, { weight: 20, reps: 10 }), null);
  assert.equal(progressPct({ weight: 'x', reps: 'y' }, { weight: 40, reps: 10 }), null);
});

test('an exercise adds up the done sets against the same-position previous sets', () => {
  const prev = [{ weight: 40, reps: 10 }, { weight: 40, reps: 10 }, { weight: 40, reps: 10 }];
  const cur = [
    { weight: 42.5, reps: 10, done: true },
    { weight: 42.5, reps: 10, done: true },
    { weight: 42.5, reps: 10, done: false },
  ];
  // 850 / 800 = +6%, the third (not done) is left out
  assert.equal(exerciseProgressPct(cur, prev, 'reps'), 6);
  // with onlyDone off, all three count (same ratio here)
  assert.equal(exerciseProgressPct(cur, prev, 'reps', { onlyDone: false }), 6);
});

test('extra sets without a previous partner are ignored; no done set means null', () => {
  const prev = [{ weight: 40, reps: 10 }];
  const cur = [
    { weight: 40, reps: 10, done: true },
    { weight: 100, reps: 10, done: true },
  ];
  assert.equal(exerciseProgressPct(cur, prev, 'reps'), 0);
  assert.equal(exerciseProgressPct([{ weight: 40, reps: 10, done: false }], prev, 'reps'), null);
  assert.equal(exerciseProgressPct(cur, [], 'reps'), null);
  assert.equal(exerciseProgressPct(null, prev, 'reps'), null);
});

test('weighted and unweighted sets never mix into one number', () => {
  const prev = [{ weight: 40, reps: 10 }, { weight: 0, reps: 10 }];
  const cur = [{ weight: 44, reps: 10, done: true }, { weight: 0, reps: 20, done: true }];
  assert.equal(exerciseProgressPct(cur, prev, 'reps'), 10); // only the weighted pair: 440/400
});

test('timed exercise', () => {
  const prev = [{ durationSec: 40 }];
  assert.equal(exerciseProgressPct([{ durationSec: 50, done: true }], prev, 'time'), 25);
});

test('workout volume: needs two real numbers', () => {
  assert.equal(volumeProgressPct(5400, 5000), 8);
  assert.equal(volumeProgressPct(4500, 5000), -10);
  assert.equal(volumeProgressPct(5000, 5000), 0);
  assert.equal(volumeProgressPct(5000, null), null);
  assert.equal(volumeProgressPct(0, 5000), null);
  assert.equal(volumeProgressPct(5000, 0), null);
});

test('average of the exercise percentages that exist', () => {
  assert.equal(averagePct([10, 20, null, undefined]), 15);
  assert.equal(averagePct([]), null);
  assert.equal(averagePct([null]), null);
  assert.equal(averagePct(null), null);
});

test('tone, badge and sentence: a drop is never called progress', () => {
  assert.equal(progressTone(6), 'up');
  assert.equal(progressTone(0), 'flat');
  assert.equal(progressTone(-3), 'down');
  assert.equal(progressTone(null), null);

  assert.equal(progressBadge(6), '+6%');
  assert.equal(progressBadge(-3), '−3%');
  assert.equal(progressBadge(0), '0%');
  assert.equal(progressBadge(null), '');

  assert.equal(progressText(5, HE.tr), 'התקדמות של 5% לעומת האימון הקודם');
  assert.equal(progressText(5, EN.tr), 'Progress of 5% vs. your last workout');
  assert.equal(progressText(-3, HE.tr), '⁦−3%⁩ לעומת האימון הקודם');
  assert.equal(progressText(-3, EN.tr), '⁦−3%⁩ vs. your last workout');
  assert.equal(progressText(0, HE.tr), 'ללא שינוי לעומת האימון הקודם');
  assert.equal(progressText(0, EN.tr), 'No change vs. your last workout');
  assert.equal(progressText(null, HE.tr), '');
  assert.doesNotMatch(progressText(-3, HE.tr), /התקדמות/);
  assert.doesNotMatch(progressText(-3, EN.tr), /Progress/);
});
