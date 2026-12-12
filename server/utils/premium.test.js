const test = require('node:test');
const assert = require('node:assert/strict');
const { costNano, nanoToUsd } = require('./aiCost');
const { summarize, monthRange } = require('./aiReport');
const { checkImage, parseResult } = require('./photoScan');
const { periodStart, entitledUntil, MAX_UNVERIFIED_MS, RECHECK_MS } = require('./premium');
const { readSubscription } = require('./playBilling');
const { PLANS, FREE_SCANS_PER_MONTH, planOf, PREMIUM_PRODUCT_ID } = require('./premiumPlans');

test('Haiku 5.5 cost: $0.10 in and $0.50 out per million tokens, exact to the nano-dollar', () => {
  assert.equal(costNano('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 0 }), 100_000_000);
  assert.equal(costNano('claude-haiku-5-5', { input_tokens: 0, output_tokens: 1_000_000 }), 500_000_000);
  // a typical scan: 2,000 in, 800 out = $0.0002 + $0.0004
  assert.equal(nanoToUsd(costNano('claude-haiku-5-5', { input_tokens: 2000, output_tokens: 800 })), 0.0006);
  assert.equal(costNano('claude-haiku-5-5', undefined), 0);
  assert.throws(() => costNano('claude-unknown', { input_tokens: 1 }));
});

test('cache tokens are priced too, so turning caching on later stays exact', () => {
  const u = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 };
  assert.equal(costNano('claude-haiku-5-5', u), 10_000_000 + 125_000_000);
});

test('the plans: one monthly, one yearly, an unknown plan gets the stricter limit', () => {
  assert.equal(PREMIUM_PRODUCT_ID, 'premium');
  assert.equal(FREE_SCANS_PER_MONTH, 3);
  assert.equal(planOf('monthly'), PLANS.monthly);
  assert.equal(planOf('something-new'), PLANS.yearly);
  assert.ok(PLANS.yearly.scansPerMonth < PLANS.monthly.scansPerMonth);
});

test('a paid period starts one plan-length before it ends', () => {
  assert.deepEqual(periodStart(new Date('2026-12-15T10:00:00Z'), 'monthly'), new Date('2026-11-15T10:00:00Z'));
  assert.deepEqual(periodStart(new Date('2027-12-15T10:00:00Z'), 'yearly'), new Date('2026-12-15T10:00:00Z'));
});

const NOW = new Date('2026-12-20T12:00:00Z');
const premiumGoogle = (state, expiry, extra = {}) => ({
  subscriptionState: `SUBSCRIPTION_STATE_${state}`,
  latestOrderId: 'GPA.1234-5678-9012-34567',
  lineItems: [{
    productId: PREMIUM_PRODUCT_ID,
    expiryTime: expiry.toISOString(),
    offerDetails: { basePlanId: 'monthly' },
    autoRenewingPlan: { autoRenewEnabled: true, recurringPrice: { currencyCode: 'ILS', units: '19', nanos: 900000000 } },
  }],
  ...extra,
});

test('Google\'s answer for Premium: plan, order and price are read; another product is not ours', () => {
  const found = readSubscription(premiumGoogle('ACTIVE', new Date('2027-01-10T00:00:00Z')), NOW, PREMIUM_PRODUCT_ID);
  assert.equal(found.plan, 'monthly');
  assert.equal(found.orderId, 'GPA.1234-5678-9012-34567');
  assert.equal(found.currency, 'ILS');
  assert.equal(found.priceMicros, 19_900_000);
  assert.deepEqual(found.expiresAt, new Date('2027-01-10T00:00:00Z'));
  // the "remove ads" product id does not match a Premium answer, and the other way round
  assert.equal(readSubscription(premiumGoogle('ACTIVE', new Date('2027-01-10T00:00:00Z')), NOW), null);
  const expired = readSubscription(premiumGoogle('EXPIRED', new Date('2026-12-01T00:00:00Z')), NOW, PREMIUM_PRODUCT_ID);
  assert.ok(expired.expiresAt <= NOW);
});

test('month ranges', () => {
  assert.deepEqual(monthRange('2026-12').start, new Date('2026-12-01T00:00:00Z'));
  assert.deepEqual(monthRange('2026-12').end, new Date('2027-01-01T00:00:00Z'));
  for (const bad of ['2026-13', '2026-1', '12-2026', '', null, undefined, '2026-12-01']) assert.equal(monthRange(bad), null, String(bad));
});

test('the monthly report: AI cost is the sum of the days, income is the payments minus Google\'s 15%', () => {
  const days = [
    { day: '2026-12-01', scans: 100, notFood: 2, refused: 0, failed: 1, inputTokens: 200_000, outputTokens: 80_000, costNano: 60_000_000 },
    { day: '2026-12-02', scans: 50, notFood: 0, refused: 0, failed: 0, inputTokens: 100_000, outputTokens: 40_000, costNano: 30_000_000 },
  ];
  const orders = [
    { plan: 'monthly', currency: 'ILS', priceMicros: 19_900_000 },
    { plan: 'monthly' }, // Google did not state the price: the list price, 19.90
    { plan: 'yearly', currency: 'ILS', priceMicros: 199_000_000 },
    { plan: 'monthly', currency: 'USD', priceMicros: 5_000_000 }, // counted, not converted
  ];
  const r = summarize({ month: '2026-12', days, orders, activeByPlan: { monthly: 2, yearly: 1 }, fx: 3.5 });
  assert.equal(r.ai.scans, 150);
  assert.equal(r.ai.calls, 153);
  assert.equal(r.ai.inputTokens, 300_000);
  assert.equal(r.ai.costUsd, 0.09);
  assert.equal(r.ai.costIls, 0.32); // 0.09 * 3.5 = 0.315
  assert.equal(r.income.payments, 4);
  assert.equal(r.income.grossIls, 238.8); // 19.90 + 19.90 + 199
  assert.equal(r.income.googleFeeIls, 35.82);
  assert.equal(r.income.afterGoogleIls, 202.98);
  assert.equal(r.income.unconvertedPayments, 1);
  assert.equal(r.income.byPlan.monthly.payments, 3);
  assert.equal(r.netIls, 202.67); // 202.98 - 0.315 = 202.665, rounded after subtracting the unrounded cost
  assert.deepEqual(r.subscribersNow, { monthly: 2, yearly: 1 });
  assert.equal(r.assumptions.usdIls, 3.5);
});

test('an empty month is all zeros, not an error', () => {
  const r = summarize({ month: '2026-12', days: [], orders: [], fx: 3.5 });
  assert.equal(r.ai.calls, 0);
  assert.equal(r.income.grossIls, 0);
  assert.equal(r.netIls, 0);
});

// A tiny valid JPEG header + padding (the check looks at the type bytes, size and encoding, not at pixels).
const jpegB64 = (extra = 300) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(extra, 1)]).toString('base64');

test('the photo check: right type, plain base64, sane size, and the bytes match the type', () => {
  assert.equal(checkImage(jpegB64(), 'image/jpeg').ok, true);
  assert.equal(checkImage(jpegB64(), 'image/png').ok, false, 'JPEG bytes sent as PNG');
  assert.equal(checkImage(jpegB64(), 'image/gif').ok, false);
  assert.equal(checkImage('data:image/jpeg;base64,' + jpegB64(), 'image/jpeg').ok, false, 'no data: prefix');
  assert.equal(checkImage('hello', 'image/jpeg').ok, false, 'too short');
  assert.equal(checkImage(Buffer.alloc(400, 65).toString('base64'), 'image/jpeg').ok, false, 'text is not a JPEG');
  assert.equal(checkImage(jpegB64(800 * 1024), 'image/jpeg').ok, false, 'over 700 KB');
  for (const bad of [null, undefined, 42, {}, []]) assert.equal(checkImage(bad, 'image/jpeg').ok, false);
  assert.equal(checkImage(jpegB64(), undefined).ok, false);
});

const answer = (o) => JSON.stringify({
  isFood: true, confidence: 'medium', note: 'oil is hidden',
  items: [
    { name: 'Rice', grams: 180, calories: 234, protein: 4.4, carbs: 50.8, fat: 0.5 },
    { name: 'Chicken', grams: 120, calories: 198, protein: 37, carbs: 0, fat: 4.3 },
  ],
  ...o,
});

test('the model\'s answer: parsed, totals added up by us, anything odd is refused', () => {
  const r = parseResult('```json\n' + answer() + '\n```'); // a code fence around it is tolerated
  assert.equal(r.isFood, true);
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.totals, { calories: 432, protein: 41.4, carbs: 50.8, fat: 4.8 });
  assert.equal(r.confidence, 'medium');

  const notFood = parseResult(JSON.stringify({ isFood: false, confidence: 'high', note: '', items: [] }));
  assert.equal(notFood.isFood, false);
  assert.equal(notFood.totals.calories, 0);

  const item = (patch) => answer({ items: [{ name: 'X', grams: 100, calories: 100, protein: 1, carbs: 1, fat: 1, ...patch }] });
  for (const bad of [
    '', 'no json here', '{"isFood": "yes"}', '{broken', answer({ items: [] }), answer({ items: 'x' }),
    item({ calories: -1 }), item({ calories: 99999 }), item({ grams: 0.5e6 }), item({ name: '' }), item({ protein: 'a lot' }),
    item({ fat: null }), answer({ items: Array.from({ length: 13 }, () => ({ name: 'X', grams: 1, calories: 1, protein: 0, carbs: 0, fat: 0 })) }),
  ]) assert.equal(parseResult(bad), null, String(bad).slice(0, 60));
  // an unknown confidence level becomes 'low'
  assert.equal(parseResult(answer({ confidence: 'certain' })).confidence, 'low');
});

// ── who gets Premium (the rules at the top of premium.js) ────────────────────────────────────────────
test('Google says who bought it and whether it is a test purchase', () => {
  const day = new Date('2027-01-10T00:00:00Z');
  const found = readSubscription(premiumGoogle('ACTIVE', day, { externalAccountIdentifiers: { obfuscatedExternalAccountId: 'abc' } }), NOW, PREMIUM_PRODUCT_ID);
  assert.equal(found.accountId, 'abc');
  assert.equal(found.testPurchase, false);
  assert.equal(readSubscription(premiumGoogle('ACTIVE', day), NOW, PREMIUM_PRODUCT_ID).accountId, null); // not made through our app
  assert.equal(readSubscription(premiumGoogle('ACTIVE', day, { testPurchase: {} }), NOW, PREMIUM_PRODUCT_ID).testPurchase, true);
});

test('only entitled Google states give time: pending, on hold, paused, expired give none', () => {
  const day = new Date('2027-01-10T00:00:00Z');
  for (const st of ['ACTIVE', 'IN_GRACE_PERIOD', 'CANCELED']) {
    assert.deepEqual(readSubscription(premiumGoogle(st, day), NOW, PREMIUM_PRODUCT_ID).expiresAt, day, st);
  }
  for (const st of ['PENDING', 'ON_HOLD', 'PAUSED', 'EXPIRED', 'PENDING_PURCHASE_CANCELED']) {
    assert.ok(readSubscription(premiumGoogle(st, day), NOW, PREMIUM_PRODUCT_ID).expiresAt <= NOW, st);
  }
});

test('the stored end date counts only while Google\'s answer is fresh', () => {
  const end = new Date(NOW.getTime() + 20 * 86_400_000);
  const checked = (agoMs) => ({ premium: { expiresAt: end, checkedAt: new Date(NOW.getTime() - agoMs) } });
  assert.deepEqual(entitledUntil(checked(0), NOW), end);
  assert.deepEqual(entitledUntil(checked(RECHECK_MS + 1), NOW), end); // a recheck is due, but Google may be slow
  assert.deepEqual(entitledUntil(checked(MAX_UNVERIFIED_MS - 1000), NOW), end);
  assert.equal(entitledUntil(checked(MAX_UNVERIFIED_MS + 1000), NOW), null); // never confirmed for 72 h: nothing
  assert.equal(entitledUntil({ premium: { expiresAt: end } }, NOW), null); // never checked at all
  assert.equal(entitledUntil({ premium: { expiresAt: new Date(NOW.getTime() - 1), checkedAt: NOW } }, NOW), null); // ended
  for (const none of [null, undefined, {}, { premium: {} }, { premium: { checkedAt: NOW } }]) assert.equal(entitledUntil(none, NOW), null);
});

test('"no ads" follows the same rule: a Premium that is not verified removes no ads', () => {
  const { activeUntil } = require('./adFree');
  const end = new Date(NOW.getTime() + 20 * 86_400_000);
  assert.deepEqual(activeUntil({ premium: { expiresAt: end, checkedAt: NOW } }, NOW), end);
  assert.equal(activeUntil({ premium: { expiresAt: end } }, NOW), null);
  assert.equal(activeUntil({ premium: { expiresAt: end, checkedAt: new Date(NOW.getTime() - MAX_UNVERIFIED_MS - 1000) } }, NOW), null);
});
