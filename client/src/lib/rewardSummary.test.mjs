import test from 'node:test';
import assert from 'node:assert/strict';
import { rewardView } from './rewardSummary.mjs';

const ev = (xpGained, totalXP, extra = {}) => ({ xpGained, totalXP, level: 3, xpForCurrentLevel: 240, xpForNextLevel: 420, ...extra });

test('one event: the amount, the level and where the bar moved', () => {
  const v = rewardView(ev(45, 330));
  assert.deepEqual(v, { xp: 45, level: 3, leveledUp: false, from: 0.25, to: 0.5, toNext: 90 });
});

test('two events from one meal are added up; the bar ends at the newest total', () => {
  const v = rewardView([ev(20, 305), ev(25, 330)]);
  assert.equal(v.xp, 45);
  assert.equal(v.to, 0.5);
  assert.equal(v.from, 0.25);
});

test('level up: the bar starts from empty in the new level', () => {
  const v = rewardView(ev(50, 438, { level: 4, leveledUp: true, xpForCurrentLevel: 420, xpForNextLevel: 640 }));
  assert.equal(v.leveledUp, true);
  assert.equal(v.level, 4);
  assert.equal(v.from, 0);
  assert.ok(v.to > 0 && v.to < 0.1);
});

test('a server that sends no thresholds: no bar, the rest still shows', () => {
  const v = rewardView({ xpGained: 30, totalXP: 900, level: 6 });
  assert.deepEqual(v, { xp: 30, level: 6, leveledUp: false, from: null, to: null, toNext: null });
});

test('nothing gained → nothing to show', () => {
  assert.equal(rewardView([]), null);
  assert.equal(rewardView([{ xpGained: 0 }, null]), null);
  assert.equal(rewardView(undefined), null);
});
