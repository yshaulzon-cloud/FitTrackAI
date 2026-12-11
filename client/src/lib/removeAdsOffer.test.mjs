import test from 'node:test';
import assert from 'node:assert/strict';
import { EVERY_MS, countFrom, offerDue, seesAds } from './removeAdsOffer.mjs';
import { emptyAdState } from './adPolicy.mjs';

const DAY = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 11, 11);
const ON = { enabled: true, bannerEnabled: true, interstitialEnabled: true };
const free = emptyAdState();

test('ten days between one time and the next', () => {
  assert.equal(EVERY_MS, 10 * DAY);
  let since = countFrom(null, START); // first open
  const due = (day) => offerDue({ since, now: START + day * DAY, settings: ON, adState: free });

  assert.equal(due(0), false, 'day 0');
  assert.equal(due(9), false, 'day 9');
  assert.equal(due(10), true, 'day 10');

  since = START + 10 * DAY; // it appeared and was closed
  assert.equal(due(10), false, 'right after closing');
  assert.equal(due(19), false, 'day 19');
  assert.equal(due(20), true, 'day 20');
});

test('never for someone who sees no ads', () => {
  const now = START + 100 * DAY;
  const due = (settings, adState) => offerDue({ since: START, now, settings, adState });

  assert.equal(due(ON, free), true);
  assert.equal(due(null, free), false, 'settings not loaded');
  assert.equal(due({ ...ON, enabled: false }, free), false, 'ads switched off');
  assert.equal(due({ ...ON, bannerEnabled: false, interstitialEnabled: false }, free), false, 'no kind of ad on');
  assert.equal(due(ON, { ...free, entitledUntil: now + DAY }), false, 'subscription or friends');
  assert.equal(due(ON, { ...free, adFreeUntil: now + 3600_000 }), false, 'hours from a video');
});

test('one kind of ad is enough, and ad-free time that ended counts as ads again', () => {
  assert.equal(seesAds({ enabled: true, bannerEnabled: false, interstitialEnabled: true }, free, START), true);
  assert.equal(seesAds(ON, { ...free, entitledUntil: START - 1 }, START), true);
});

test('where the count starts', () => {
  assert.equal(countFrom(String(START - DAY), START), START - DAY);
  for (const bad of [null, undefined, '', 'abc', '-5', String(START + DAY)]) {
    assert.equal(countFrom(bad, START), START, String(bad));
  }
});
