const test = require('node:test');
const assert = require('node:assert/strict');
const { CODE_ALPHABET, CODE_LENGTH, newCode, normalizeCode, shiftEarnedDays, activeUntil } = require('./adFree');
const { readSubscription, PRODUCT_ID } = require('./playBilling');

const DAY = 86_400_000;
const NOW = new Date('2026-12-10T12:00:00Z');
const at = (days) => new Date(NOW.getTime() + days * DAY);

test('invite codes: readable letters only, and typing them is forgiving', () => {
  for (let i = 0; i < 50; i++) {
    const code = newCode();
    assert.equal(code.length, CODE_LENGTH);
    assert.ok([...code].every((c) => CODE_ALPHABET.includes(c)), code);
    assert.equal(normalizeCode(`  ${code.toLowerCase()} `), code);
  }
  for (const bad of [null, undefined, 42, {}, '', 'ABC', 'ABCDEFGHJ', 'ABCDEFG0', "{$ne:null}"]) {
    assert.equal(normalizeCode(bad), null, String(bad));
  }
});

test('earned days wait while a new subscription runs', () => {
  // 60 days earned, then a first month is bought: the 60 days start when the month ends.
  const out = shiftEarnedDays(at(60), { previousEnd: null, newEnd: at(30), renewal: false, now: NOW });
  assert.deepEqual(out, at(90));
});

test('a renewal pushes the earned days on by one more period, even when we hear of it late', () => {
  const onTime = shiftEarnedDays(at(90), { previousEnd: at(30), newEnd: at(60), renewal: true, now: at(29) });
  assert.deepEqual(onTime, at(120));
  const late = shiftEarnedDays(at(90), { previousEnd: at(30), newEnd: at(60), renewal: true, now: at(33) });
  assert.deepEqual(late, at(120));
});

test('asking again with nothing new changes nothing', () => {
  assert.deepEqual(shiftEarnedDays(at(90), { previousEnd: at(30), newEnd: at(30), renewal: true, now: at(10) }), at(90));
  // restoring an old, finished purchase takes nothing away
  assert.deepEqual(shiftEarnedDays(at(20), { previousEnd: null, newEnd: at(-40), renewal: false, now: NOW }), at(20));
});

test('a refund gives the earned days back from today, not after the refunded month', () => {
  assert.deepEqual(shiftEarnedDays(at(90), { previousEnd: at(30), newEnd: at(5), renewal: true, now: at(5) }), at(65));
});

test('nothing earned, or all of it used before subscribing again: unchanged', () => {
  assert.equal(shiftEarnedDays(null, { previousEnd: null, newEnd: at(30), renewal: false, now: NOW }), null);
  assert.deepEqual(shiftEarnedDays(at(-3), { previousEnd: at(-10), newEnd: at(30), renewal: false, now: NOW }), at(-3));
});

test('no ads until the later of the two, and only while it is ahead', () => {
  assert.deepEqual(activeUntil({ adFreeUntil: at(10), subscription: { expiresAt: at(40) } }, NOW), at(40));
  assert.deepEqual(activeUntil({ adFreeUntil: at(70), subscription: { expiresAt: at(40) } }, NOW), at(70));
  assert.equal(activeUntil({ adFreeUntil: at(-1) }, NOW), null);
  assert.equal(activeUntil({}, NOW), null);
});

const google = (state, expiry, extra = {}) => ({
  subscriptionState: `SUBSCRIPTION_STATE_${state}`,
  lineItems: [{ productId: PRODUCT_ID, expiryTime: expiry.toISOString(), autoRenewingPlan: { autoRenewEnabled: true } }],
  ...extra,
});

test('Google answers: active, in grace and canceled still count; on hold and expired do not', () => {
  for (const state of ['ACTIVE', 'IN_GRACE_PERIOD', 'CANCELED']) {
    assert.deepEqual(readSubscription(google(state, at(20)), NOW).expiresAt, at(20), state);
  }
  for (const state of ['ON_HOLD', 'PAUSED', 'PENDING', 'EXPIRED']) {
    assert.ok(readSubscription(google(state, at(20)), NOW).expiresAt <= NOW, state);
  }
  assert.equal(readSubscription(google('ACTIVE', at(20), { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING' }), NOW).needsAcknowledge, true);
});

test('a purchase of some other product is not ours', () => {
  assert.equal(readSubscription({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', lineItems: [{ productId: 'x', expiryTime: at(5).toISOString() }] }), null);
  assert.equal(readSubscription({}), null);
});
