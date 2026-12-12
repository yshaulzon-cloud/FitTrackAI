// Premium: the Google Play subscription that gives photo scans and no ads, and how many scans a person
// has left this month. The older "remove ads" subscription lives in utils/adFree.js and is not touched.
//
// WHO GETS PREMIUM — the rules that keep it from anyone who did not pay (every one is tested in
// utils/premium.test.js and, against a fake Google, in the end-to-end script):
//   1. Only Google's answer grants it. The phone only reports a purchase token; the server asks Google, and
//      only a purchase of the "premium" product in an entitled state (active, grace period, canceled but
//      not yet ended) counts. Pending, on hold, paused, expired and refunded give nothing.
//   2. The purchase is bound to the account that bought it: Google stores the buyer's account id on the
//      purchase (setObfuscatedAccountId in the app); a token whose id is not the caller's is refused, so a
//      token passed to another account is worthless, and one token can sit on one account only.
//   3. Google test purchases (licence testers) count only for admin accounts.
//   4. It is re-checked with Google every RECHECK_MS while the app is used, so a refund, a chargeback or a
//      revoked purchase ends it within minutes, not at the end of the period.
//   5. If Google cannot be asked, what we know is kept for a short while only (MAX_UNVERIFIED_MS); after
//      that it stops until Google answers again. A server without billing set up grants nothing new.
//   6. The ads are removed by the same rule (entitledUntil), never by the stored date alone.
const User = require('../models/User');
const PremiumOrder = require('../models/PremiumOrder');
const PhotoQuota = require('../models/PhotoQuota');
const play = require('./playBilling');
const { withUserLock } = require('./userLock');
const { logError } = require('./securityLog');
const { PREMIUM_PRODUCT_ID, FREE_SCANS_PER_MONTH, planOf } = require('./premiumPlans');

const RECHECK_MS = 15 * 60 * 1000; // how often Google is asked about a subscriber (while the app is used)
const MAX_UNVERIFIED_MS = 72 * 60 * 60 * 1000; // how long a answer from Google is trusted when it cannot be renewed
const GIVE_UP_MS = 3 * 24 * 60 * 60 * 1000; // an ended, non-renewing subscription is not asked about any more after this

const monthKey = (now = new Date()) => now.toISOString().slice(0, 7); // 'YYYY-MM', UTC

const loadForBilling = (userId) => User.findById(userId).select('+premium.purchaseToken');

// The start of a paid period: its end minus the plan's length.
function periodStart(periodEnd, plan) {
  const d = new Date(periodEnd);
  d.setUTCMonth(d.getUTCMonth() - planOf(plan).months);
  return d;
}

// Writes one payment into the owner's books (models/PremiumOrder.js). The order id makes it safe to call
// again and again for the same payment. A period that is not paid (pending, on hold) is not recorded.
async function recordOrder(found, now = new Date()) {
  if (!found.orderId || !found.plan) return;
  const paid = found.expiresAt.getTime() >= found.periodEnd.getTime() || found.periodEnd <= now;
  if (!paid) return;
  try {
    await PremiumOrder.updateOne(
      { orderId: found.orderId },
      { $setOnInsert: {
        plan: found.plan,
        chargedAt: periodStart(found.periodEnd, found.plan),
        ...(found.currency && found.priceMicros ? { currency: found.currency, priceMicros: found.priceMicros } : {}),
      } },
      { upsert: true }
    );
  } catch (err) {
    if (err?.code !== 11000) logError('Premium order record error:', err);
  }
}

// Writes what Google says about a purchase onto the account. Call under the user's lock.
async function savePremium(user, purchaseToken, found, now = new Date()) {
  user.premium = {
    purchaseToken,
    plan: found.plan || user.premium?.plan,
    expiresAt: found.expiresAt,
    autoRenewing: found.autoRenewing,
    checkedAt: now,
  };
  await user.save();
  await recordOrder(found, now);
}

// A purchase (or a restore) reported by the phone. → 'ok' | 'unknown' | 'taken' | 'noUser'
// 'taken' is also the answer for a purchase made by another account (rule 2) or a Google test purchase by
// a non-admin (rule 3): the phone shows the same message and learns nothing about the other account.
async function applyPremiumPurchase(userId, purchaseToken) {
  if (typeof purchaseToken !== 'string' || purchaseToken.length < 10 || purchaseToken.length > 2000) return 'unknown';
  const found = await play.fetchSubscription(purchaseToken, PREMIUM_PRODUCT_ID);
  if (!found) return 'unknown';
  // Bound to the buyer: Google keeps the account id the app set when it opened the purchase.
  if (found.accountId !== String(userId)) return 'taken';
  const owner = await User.findOne({ 'premium.purchaseToken': purchaseToken }).select('_id').lean();
  if (owner && String(owner._id) !== String(userId)) return 'taken';
  const result = await withUserLock(userId, async () => {
    const user = await loadForBilling(userId);
    if (!user) return 'noUser';
    if (found.testPurchase && !user.isAdmin) return 'taken';
    try {
      await savePremium(user, purchaseToken, found);
    } catch (err) {
      if (err?.code === 11000) return 'taken'; // two accounts reporting one token at the same moment
      throw err;
    }
    return 'ok';
  });
  // After the save: if this fails the phone reports the purchase again on the next start.
  if (result === 'ok' && found.needsAcknowledge) await play.acknowledgeSubscription(purchaseToken, PREMIUM_PRODUCT_ID);
  return result;
}

// Asks Google again about a subscriber (at most once per RECHECK_MS per person): a renewal, a cancel, and
// above all a refund or a revoked purchase (rule 4) show up here. Google not knowing the token any more
// ends Premium at once; Google not answering keeps what we know until MAX_UNVERIFIED_MS runs out (rule 5).
async function refreshIfNeeded(userId, user, now) {
  const sub = user.premium;
  if (!sub?.purchaseToken || !play.billingReady()) return user;
  if (sub.checkedAt && now - sub.checkedAt < RECHECK_MS) return user;
  if (sub.expiresAt <= now && !sub.autoRenewing && now - sub.expiresAt > GIVE_UP_MS) return user; // long over
  try {
    const found = await play.fetchSubscription(sub.purchaseToken, PREMIUM_PRODUCT_ID);
    return await withUserLock(userId, async () => {
      const fresh = await loadForBilling(userId);
      if (!fresh) return user;
      const ended = { expiresAt: new Date(Math.min(sub.expiresAt.getTime(), now.getTime())), autoRenewing: false, periodEnd: sub.expiresAt };
      await savePremium(fresh, sub.purchaseToken, found || ended, now);
      return fresh;
    });
  } catch (err) {
    logError('Premium check error:', err); // keep what we know; the next request tries again
    return user;
  }
}

// Brings one account up to date with Google (used by the ad-free status too).
async function refreshFor(userId, now = new Date()) {
  const user = await loadForBilling(userId);
  if (user) await refreshIfNeeded(userId, user, now);
}

// The admin report asks Google about every subscriber whose period ended in our books: a renewal is only
// noticed when the person opens the app, and the report must not miss a payment because they did not.
// → how many were asked.
async function refreshAllPremium({ now = new Date(), limit = 300 } = {}) {
  if (!play.billingReady()) return 0;
  const stale = await User.find({
    'premium.purchaseToken': { $exists: true },
    'premium.expiresAt': { $lt: now },
    'premium.autoRenewing': true,
  }).select('_id').limit(limit).lean();
  let asked = 0;
  for (const { _id } of stale) {
    const user = await loadForBilling(_id);
    if (!user) continue;
    // forget the recheck rule: the report wants the truth now
    user.premium.checkedAt = undefined;
    await refreshIfNeeded(_id, user, now);
    asked += 1;
  }
  return asked;
}

// Until when the account is Premium, or null. The stored date counts only while Google's answer is fresh
// (rule 5): an account whose check has not succeeded for MAX_UNVERIFIED_MS gets nothing.
function entitledUntil(user, now = new Date()) {
  const sub = user?.premium;
  if (!sub?.expiresAt || !(sub.expiresAt > now)) return null;
  if (!sub.checkedAt || now - sub.checkedAt > MAX_UNVERIFIED_MS) return null;
  return sub.expiresAt;
}

const isActive = (user, now) => !!entitledUntil(user, now);

// What the person may scan this month: Premium's plan limit, or the free allowance.
function limitFor(user, now) {
  return isActive(user, now) ? planOf(user.premium.plan).scansPerMonth : FREE_SCANS_PER_MONTH;
}

async function usedThisMonth(userId, now) {
  const doc = await PhotoQuota.findOne({ userId, month: monthKey(now) }).select('used').lean();
  return doc?.used || 0;
}

// The answer of GET /user/premium.
async function premiumStatus(userId, { now = new Date() } = {}) {
  let user = await loadForBilling(userId);
  if (!user) return null;
  user = await refreshIfNeeded(userId, user, now);
  const active = isActive(user, now);
  const limit = limitFor(user, now);
  const used = await usedThisMonth(userId, now);
  return {
    active,
    plan: active ? user.premium.plan || null : null,
    premiumUntil: active ? user.premium.expiresAt : null,
    autoRenewing: !!(active && user.premium.autoRenewing),
    accountId: String(userId), // the app hands it to Google Play when buying (rule 2)
    scansUsed: used,
    scansLimit: limit,
    scansLeft: Math.max(0, limit - used),
    freePerMonth: FREE_SCANS_PER_MONTH,
    billingReady: play.billingReady(),
    productId: PREMIUM_PRODUCT_ID,
  };
}

// Takes one scan out of this month's allowance, atomically: two requests at the same moment cannot both
// take the last one. → { ok: true, used, limit, month } or { ok: false, premium, used, limit }.
async function consumeScan(userId, { now = new Date() } = {}) {
  let user = await loadForBilling(userId);
  if (!user) return { ok: false, premium: false, used: 0, limit: 0, noUser: true };
  user = await refreshIfNeeded(userId, user, now);
  const limit = limitFor(user, now);
  const month = monthKey(now);
  try {
    const doc = await PhotoQuota.findOneAndUpdate(
      { userId, month, used: { $lt: limit } },
      { $inc: { used: 1 } },
      { upsert: true, new: true }
    );
    return { ok: true, used: doc.used, limit, month };
  } catch (err) {
    // The month's document exists and is full: the upsert tried to make a second one.
    if (err?.code !== 11000) throw err;
    return { ok: false, premium: isActive(user, now), used: await usedThisMonth(userId, now), limit };
  }
}

// A scan that gave the person nothing (the service failed) is not held against them.
async function refundScan(userId, month) {
  await PhotoQuota.updateOne({ userId, month, used: { $gt: 0 } }, { $inc: { used: -1 } });
}

module.exports = {
  monthKey, periodStart, applyPremiumPurchase, premiumStatus, consumeScan, refundScan, refreshAllPremium,
  refreshFor, entitledUntil, isActive, limitFor, RECHECK_MS, MAX_UNVERIFIED_MS,
};
