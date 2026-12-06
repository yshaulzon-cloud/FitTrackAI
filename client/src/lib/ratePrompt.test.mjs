import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAY_URL, THRESHOLD_SEC, LATER_DELAY_MS, MAX_TICK_SEC, STORAGE_KEY,
  initialState, parseState, serializeState, usageDelta, addUsage, shouldPrompt,
  markShown, answerRate, answerDecline, answerLater,
} from './ratePrompt.mjs';

const NOW = 1_800_000_000_000;
const ask = (over = {}) => ({ usageSec: THRESHOLD_SEC, state: initialState(), now: NOW, isNative: true, calm: true, ...over });

test('the store link points at the app', () => {
  assert.equal(PLAY_URL, 'https://play.google.com/store/apps/details?id=com.areto.app');
  assert.equal(STORAGE_KEY, 'areto:rate');
});

test('threshold: asks at exactly 15 minutes of use, not before', () => {
  assert.equal(shouldPrompt(ask({ usageSec: THRESHOLD_SEC - 1 })), false);
  assert.equal(shouldPrompt(ask({ usageSec: THRESHOLD_SEC })), true);
  assert.equal(shouldPrompt(ask({ usageSec: THRESHOLD_SEC * 5 })), true);
  assert.equal(THRESHOLD_SEC, 900);
});

test('web build never asks', () => {
  assert.equal(shouldPrompt(ask({ isNative: false, usageSec: 99999 })), false);
});

test('a busy moment waits: not calm now, asks at the next calm moment', () => {
  assert.equal(shouldPrompt(ask({ calm: false })), false);
  assert.equal(shouldPrompt(ask({ calm: false, usageSec: 5000 })), false);
  assert.equal(shouldPrompt(ask({ calm: true, usageSec: 5000 })), true);
});

test('garbage input does not ask', () => {
  assert.equal(shouldPrompt(ask({ state: null })), false);
  assert.equal(shouldPrompt(ask({ usageSec: NaN })), false);
  assert.equal(shouldPrompt(ask({ usageSec: undefined })), false);
});

test('once shown it is not asked again until an answer says so (e.g. app restarted with the sheet open)', () => {
  assert.equal(shouldPrompt(ask({ state: markShown(initialState()) })), false);
});

test('"rate": never again, whatever the clock says', () => {
  const s = answerRate(markShown(initialState()));
  assert.equal(s.status, 'rated');
  assert.equal(shouldPrompt(ask({ state: s, usageSec: 1e7, now: NOW + 10 * LATER_DELAY_MS })), false);
});

test('"no thanks": never again', () => {
  const s = answerDecline(markShown(initialState()));
  assert.equal(shouldPrompt(ask({ state: s, usageSec: 1e7, now: NOW + 10 * LATER_DELAY_MS })), false);
});

test('"maybe later": needs 7 days AND 15 more minutes, then asks once more', () => {
  const first = markShown(initialState());
  const later = answerLater(first, NOW, 1000);
  assert.equal(later.status, 'later');
  assert.equal(later.laterAt, NOW);
  assert.equal(later.usageAtLater, 1000);

  const week = NOW + LATER_DELAY_MS;
  // 7 days but not enough new use
  assert.equal(shouldPrompt(ask({ state: later, usageSec: 1000 + THRESHOLD_SEC - 1, now: week })), false);
  // enough new use but not 7 days
  assert.equal(shouldPrompt(ask({ state: later, usageSec: 1000 + THRESHOLD_SEC, now: week - 1 })), false);
  // both
  assert.equal(shouldPrompt(ask({ state: later, usageSec: 1000 + THRESHOLD_SEC, now: week })), true);
  // both, but at a busy moment
  assert.equal(shouldPrompt(ask({ state: later, usageSec: 1000 + THRESHOLD_SEC, now: week, calm: false })), false);
  // both, on the web
  assert.equal(shouldPrompt(ask({ state: later, usageSec: 1000 + THRESHOLD_SEC, now: week, isNative: false })), false);
});

test('the second ask is the last: any answer ends it, even "maybe later" or just closing the sheet', () => {
  const second = markShown(answerLater(markShown(initialState()), NOW, 1000));
  assert.equal(second.shown, 2);
  const again = answerLater(second, NOW + LATER_DELAY_MS, 3000);
  assert.equal(again.status, 'declined');
  assert.equal(shouldPrompt(ask({ state: again, usageSec: 1e7, now: NOW + 100 * LATER_DELAY_MS })), false);
  // and "later" state that somehow already counts two asks does not ask a third time
  assert.equal(shouldPrompt(ask({ state: { ...answerLater(markShown(initialState()), NOW, 0), shown: 2 }, usageSec: 1e7, now: NOW + 100 * LATER_DELAY_MS })), false);
  assert.equal(markShown(second).shown, 2); // never counts past the maximum
});

test('usage: only visible time counts, a long gap is capped, a clock that went back adds nothing', () => {
  assert.equal(usageDelta({ lastTickMs: 0, nowMs: 15000, visible: true }), 15);
  assert.equal(usageDelta({ lastTickMs: 0, nowMs: 15000, visible: false }), 0);
  // phone slept for two hours between two ticks: not two hours of use
  assert.equal(usageDelta({ lastTickMs: 0, nowMs: 2 * 3600 * 1000, visible: true }), MAX_TICK_SEC);
  assert.equal(usageDelta({ lastTickMs: 5000, nowMs: 4000, visible: true }), 0);
  assert.equal(usageDelta({ lastTickMs: undefined, nowMs: 4000, visible: true }), 0);
});

test('an app that sits in the background all the time never reaches the threshold', () => {
  let s = initialState();
  for (let i = 0; i < 10000; i++) s = addUsage(s, usageDelta({ lastTickMs: i * 15000, nowMs: (i + 1) * 15000, visible: false }));
  assert.equal(s.usageSec, 0);
  assert.equal(shouldPrompt(ask({ usageSec: s.usageSec, state: s })), false);
});

test('15 minutes add up over many short visits', () => {
  let s = initialState();
  for (let visit = 0; visit < 30; visit++) {
    for (let tick = 0; tick < 2; tick++) s = addUsage(s, usageDelta({ lastTickMs: 0, nowMs: 15000, visible: true }));
  }
  assert.equal(s.usageSec, 900);
  assert.equal(shouldPrompt(ask({ usageSec: s.usageSec, state: s })), true);
});

test('addUsage ignores zero and negative amounts', () => {
  const s = initialState();
  assert.equal(addUsage(s, 0), s);
  assert.equal(addUsage(s, -5), s);
});

test('storage round trip, and broken storage becomes a clean state', () => {
  const s = answerLater(markShown({ ...initialState(), usageSec: 1234.5 }), NOW, 1234.5);
  assert.deepEqual(parseState(serializeState(s)), s);
  for (const bad of [null, undefined, '', 'not json', '[]', '"x"', '123', { status: 'weird', usageSec: -4, shown: 99 }]) {
    const p = parseState(bad);
    assert.equal(p.status === 'new' || p.status === 'later', true);
    assert.ok(p.usageSec >= 0 && p.shown <= 2);
  }
  assert.deepEqual(parseState('not json'), initialState());
  // a "later" without a time cannot be trusted: it is not treated as waiting
  assert.equal(parseState({ status: 'later', usageSec: 10, shown: 1 }).laterAt, null);
  assert.equal(shouldPrompt(ask({ state: parseState({ status: 'later', usageSec: 99999, shown: 1 }), usageSec: 99999, now: NOW + 100 * LATER_DELAY_MS })), false);
});
