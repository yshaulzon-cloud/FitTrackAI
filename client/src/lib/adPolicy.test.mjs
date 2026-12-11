import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  AD_NUMBER_LIMITS, BANNER_GAP, afterInterstitial, afterReward, bannerMargin, bannerWanted, countMeals, emptyAdState,
  onAdBreak, rewardOffered,
} from './adPolicy.mjs';

const server = createRequire(import.meta.url)('../../../server/utils/adSettings.js');
const NOW = new Date(2026, 11, 10, 12, 0).getTime();
const MIN = 60_000;
const on = (extra = {}) => ({ ...server.toSettings(null), enabled: true, ...extra });

test('the limits are the same as the server\'s', () => {
  for (const [name, { min, max }] of Object.entries(server.NUMBERS)) {
    assert.deepEqual(AD_NUMBER_LIMITS[name], { min, max }, name);
  }
  assert.equal(Object.keys(AD_NUMBER_LIMITS).length, Object.keys(server.NUMBERS).length);
});

test('main switch off: no banner, no full screen, no video offer', () => {
  const off = server.toSettings(null);
  assert.equal(bannerWanted(off, emptyAdState(), 'overview', NOW), false);
  assert.equal(onAdBreak(off, emptyAdState(), 'workout', NOW).show, false);
  assert.equal(rewardOffered(off, emptyAdState(), NOW), false);
  assert.equal(bannerWanted(null, emptyAdState(), 'overview', NOW), false);
  assert.equal(onAdBreak(null, emptyAdState(), 'tab', NOW).show, false);
});

test('the banner appears only on the chosen screens, never on workout or settings', () => {
  const s = on({ bannerOnNutrition: false, bannerOnJourney: true });
  const st = emptyAdState();
  assert.equal(bannerWanted(s, st, 'overview', NOW), true);
  assert.equal(bannerWanted(s, st, 'nutrition', NOW), false);
  for (const tab of ['progress', 'goals', 'xp']) assert.equal(bannerWanted(s, st, tab, NOW), true, tab);
  for (const tab of ['workout', 'settings', 'admin']) assert.equal(bannerWanted(s, st, tab, NOW), false, tab);
  assert.equal(bannerWanted(on({ bannerEnabled: false }), st, 'overview', NOW), false);
});

test('full screen after a workout, up to the daily maximum and with the minimum gap', () => {
  const s = on({ interstitialMaxPerDay: 2, interstitialMinMinutes: 30 });
  let r = onAdBreak(s, emptyAdState(), 'workout', NOW);
  assert.equal(r.show, true);
  let state = afterInterstitial(r.state, NOW);
  assert.equal(onAdBreak(s, state, 'workout', NOW + 10 * MIN).show, false, 'too soon');
  r = onAdBreak(s, state, 'workout', NOW + 40 * MIN);
  assert.equal(r.show, true);
  state = afterInterstitial(r.state, NOW + 40 * MIN);
  assert.equal(onAdBreak(s, state, 'workout', NOW + 90 * MIN).show, false, 'daily maximum');
  assert.equal(onAdBreak(s, state, 'workout', NOW + 24 * 60 * MIN).show, true, 'a new day');
});

test('full screen after meals: only every N meals, and 0 means never', () => {
  const s = on({ interstitialEveryMeals: 3 });
  assert.equal(onAdBreak(s, countMeals(emptyAdState(), 2), 'tab', NOW).show, false);
  assert.equal(onAdBreak(s, countMeals(emptyAdState(), 3), 'tab', NOW).show, true);
  assert.equal(onAdBreak(on(), countMeals(emptyAdState(), 50), 'tab', NOW).show, false);
  assert.equal(afterInterstitial(countMeals(emptyAdState(), 3), NOW).meals, 0);
});

test('each kind can be turned off', () => {
  assert.equal(onAdBreak(on({ interstitialEnabled: false }), emptyAdState(), 'workout', NOW).show, false);
  assert.equal(onAdBreak(on({ interstitialAfterWorkout: false }), emptyAdState(), 'workout', NOW).show, false);
  assert.equal(rewardOffered(on({ rewardedEnabled: false }), emptyAdState(), NOW), false);
  assert.equal(rewardOffered(on({ bannerEnabled: false, interstitialEnabled: false }), emptyAdState(), NOW), false);
});

test('a watched video removes every ad for the set hours, then they come back', () => {
  const s = on({ rewardedAdFreeHours: 12 });
  const state = afterReward(s, emptyAdState(), NOW);
  const later = NOW + 11 * 60 * MIN;
  assert.equal(bannerWanted(s, state, 'overview', later), false);
  assert.equal(onAdBreak(s, state, 'workout', later).show, false);
  assert.equal(rewardOffered(s, state, later), false);
  const after = NOW + 13 * 60 * MIN;
  assert.equal(bannerWanted(s, state, 'overview', after), true);
  assert.equal(rewardOffered(s, state, after), true);
});

test('the banner sits right above the bar: the system inset is counted once', () => {
  // 81px of bar plus a 48px system inset, which the native side adds again by itself.
  assert.equal(bannerMargin(129, 48), 81 + BANNER_GAP);
  assert.equal(bannerMargin(81, 0), 81 + BANNER_GAP);
  assert.equal(bannerMargin(0, 48), BANNER_GAP, 'never negative');
});

test('an account without ads (subscription or invited friends): nothing at all until it ends', () => {
  const s = on({ interstitialEveryMeals: 1, bannerOnNutrition: true });
  const state = { ...countMeals(emptyAdState(), 5), entitledUntil: NOW + 60 * MIN };
  assert.equal(bannerWanted(s, state, 'overview', NOW), false);
  assert.equal(onAdBreak(s, state, 'workout', NOW).show, false);
  assert.equal(onAdBreak(s, state, 'tab', NOW).show, false);
  assert.equal(rewardOffered(s, state, NOW), false);
  assert.equal(bannerWanted(s, state, 'overview', NOW + 61 * MIN), true);
});
