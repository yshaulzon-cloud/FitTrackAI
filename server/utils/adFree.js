// "Remove ads": the two ways an account gets there (a friend who signs up with its invite code, or a
// Google Play subscription) and until when it has no ads.
//
// user.adFreeUntil is the end of the days earned from friends. They are used before paid time: with a
// subscription that renews (also one bought while days are left), they push the next payment back
// (postponePayment). Where that cannot be done (a cancelled subscription, Google unreachable) they
// wait behind the paid period, so paying never eats them (shiftEarnedDays).
const crypto = require('crypto');
const User = require('../models/User');
const ReferralClaim = require('../models/ReferralClaim');
const { emailTag, logError } = require('./securityLog');
const { withUserLock } = require('./userLock');
const play = require('./playBilling');
const premium = require('./premium'); // Premium includes "no ads"; premium.js never requires this file

const DAY_MS = 86_400_000;
const FRIEND_DAYS = 30;
const CODE_LENGTH = 8;
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // nothing that reads like something else
const RECHECK_MS = 60 * 60 * 1000; // how often an ended subscription is asked about again
const MAX_DEFER_MS = 365 * DAY_MS; // the most a payment is moved at once; the rest goes next time

function newCode() {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

// What a person typed, or what arrived in a link → the code as stored, or null.
function normalizeCode(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

// This account's code, made the first time it is asked for.
async function ensureReferralCode(userId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const user = await User.findById(userId).select('referralCode').lean();
    if (!user) return null;
    if (user.referralCode) return user.referralCode;
    try {
      await User.updateOne(
        { _id: userId, referralCode: { $exists: false } },
        { $set: { referralCode: newCode() } },
        { timestamps: false }
      );
    } catch (err) {
      if (err?.code !== 11000) throw err; // someone else has that code: try another
    }
  }
  throw new Error('could not make an invite code');
}

// A new account that came with a code: its inviter gets 30 more days without ads, added after what they
// already have. → true when it counted. An unknown code, or an address that counted before, does nothing.
async function creditInviter(newUser, rawCode, { now = new Date() } = {}) {
  const code = normalizeCode(rawCode);
  if (!code) return false;
  const inviter = await User.findOne({ referralCode: code }).select('_id').lean();
  if (!inviter || String(inviter._id) === String(newUser._id)) return false;
  try {
    await ReferralClaim.create({ emailTag: emailTag(newUser.email, 40) });
  } catch (err) {
    if (err?.code === 11000) return false;
    throw err;
  }
  // One update, so two friends signing up at the same moment both count.
  await User.updateOne({ _id: inviter._id }, [{
    $set: {
      adFreeUntil: {
        $add: [
          { $max: [now, { $ifNull: ['$adFreeUntil', now] }, { $ifNull: ['$subscription.expiresAt', now] }] },
          FRIEND_DAYS * DAY_MS,
        ],
      },
      referralCount: { $add: [{ $ifNull: ['$referralCount', 0] }, 1] },
    },
  }], { timestamps: false });
  postponePayment(inviter._id); // not awaited: the friend's sign-up does not wait for Google
  return true;
}

// The subscription's end moved from previousEnd to newEnd: earned days that were not used yet move with
// it. `renewal` = the same purchase as before (also when we only hear of it a day late).
// All arguments are Dates or null. → the new adFreeUntil (Date or null).
function shiftEarnedDays(adFreeUntil, { previousEnd, newEnd, renewal, now }) {
  if (!adFreeUntil) return null;
  const from = renewal && previousEnd
    ? previousEnd.getTime()
    : Math.max(previousEnd?.getTime() || 0, now.getTime());
  const earned = adFreeUntil.getTime();
  if (earned <= from || (!renewal && newEnd.getTime() <= from)) return adFreeUntil;
  return new Date(earned + (newEnd.getTime() - from));
}

// Until when the account has no ads, or null.
function activeUntil(user, now = new Date()) {
  const end = Math.max(
    user?.adFreeUntil?.getTime() || 0,
    user?.subscription?.expiresAt?.getTime() || 0,
    premium.entitledUntil(user, now)?.getTime() || 0 // Premium includes "no ads", under Premium's own rules
  );
  return end > now.getTime() ? new Date(end) : null;
}

// Writes what Google says about a purchase onto the account. Call under the user's lock.
async function saveSubscription(user, purchaseToken, found, now = new Date()) {
  const renewal = user.subscription?.purchaseToken === purchaseToken;
  user.adFreeUntil = shiftEarnedDays(user.adFreeUntil, {
    previousEnd: user.subscription?.expiresAt || null, newEnd: found.expiresAt, renewal, now,
  });
  user.subscription = { purchaseToken, expiresAt: found.expiresAt, autoRenewing: found.autoRenewing, checkedAt: now };
  await user.save();
}

const loadForBilling = (userId) => User.findById(userId).select('+subscription.purchaseToken');

// Earned days past the end of a subscription that is going to renew (Google moves a payment by a
// whole day at least).
function canPostpone(user, now) {
  const sub = user.subscription;
  return !!(sub?.purchaseToken && sub.autoRenewing && sub.expiresAt > now
    && user.adFreeUntil && user.adFreeUntil - sub.expiresAt >= DAY_MS);
}

// Friend days come before payment: moves the next payment by them. Safe to call at any time, does
// nothing when there is nothing to move, and a failure keeps the days (the next status request tries again).
async function postponePayment(userId, { now = new Date() } = {}) {
  if (!play.billingReady()) return;
  try {
    await withUserLock(userId, async () => {
      const user = await loadForBilling(userId);
      if (!user || !canPostpone(user, now)) return;
      const token = user.subscription.purchaseToken;
      const found = await play.fetchSubscription(token); // the newest end date, and the etag
      if (!found) return;
      await saveSubscription(user, token, found, now);
      if (!canPostpone(user, now)) return;
      const ms = Math.min(user.adFreeUntil - user.subscription.expiresAt, MAX_DEFER_MS);
      const newEnd = await play.deferSubscription(token, found.etag, ms)
        || new Date(user.subscription.expiresAt.getTime() + ms);
      if (user.adFreeUntil <= newEnd) user.adFreeUntil = null;
      user.subscription.expiresAt = newEnd;
      await user.save();
    });
  } catch (err) {
    logError('Postpone payment error:', err);
  }
}

// A purchase (or a restore) reported by the phone. → 'ok' | 'unknown' | 'taken' | 'noUser'
async function applyPurchase(userId, purchaseToken) {
  const found = await play.fetchSubscription(purchaseToken);
  if (!found) return 'unknown';
  const owner = await User.findOne({ 'subscription.purchaseToken': purchaseToken }).select('_id').lean();
  if (owner && String(owner._id) !== String(userId)) return 'taken';
  const result = await withUserLock(userId, async () => {
    const user = await loadForBilling(userId);
    if (!user) return 'noUser';
    await saveSubscription(user, purchaseToken, found);
    return 'ok';
  });
  // After the save: if this fails the phone reports the purchase again on the next start.
  if (result === 'ok' && found.needsAcknowledge) await play.acknowledgeSubscription(purchaseToken);
  return result;
}

// A subscription whose paid period is over may have renewed: ask Google (at most once an hour).
async function refreshIfEnded(userId, user, now) {
  const sub = user.subscription;
  if (!sub?.purchaseToken || !play.billingReady()) return user;
  if (sub.expiresAt > now || (sub.checkedAt && now - sub.checkedAt < RECHECK_MS)) return user;
  try {
    const found = await play.fetchSubscription(sub.purchaseToken);
    return await withUserLock(userId, async () => {
      const fresh = await loadForBilling(userId);
      if (!fresh) return user;
      await saveSubscription(fresh, sub.purchaseToken, found || { expiresAt: sub.expiresAt, autoRenewing: false }, now);
      return fresh;
    });
  } catch (err) {
    logError('Subscription check error:', err); // keep what we know; the next request tries again
    return user;
  }
}

// The answer of GET /user/ad-free.
async function adFreeStatus(userId, { now = new Date() } = {}) {
  // Premium removes the ads too: ask Google about it first, so a refunded Premium shows ads again.
  await premium.refreshFor(userId, now).catch((err) => logError('Premium refresh error:', err));
  let user = await loadForBilling(userId);
  if (!user) return null;
  user = await refreshIfEnded(userId, user, now);
  if (play.billingReady() && canPostpone(user, now)) {
    await postponePayment(userId, { now });
    user = (await loadForBilling(userId)) || user;
  }
  const subscribed = user.subscription?.expiresAt > now;
  return {
    adFreeUntil: activeUntil(user, now),
    subscribedUntil: subscribed ? user.subscription.expiresAt : null,
    autoRenewing: !!(subscribed && user.subscription.autoRenewing),
    friends: user.referralCount || 0,
    friendDays: FRIEND_DAYS,
    billingReady: play.billingReady(),
    productId: play.PRODUCT_ID,
  };
}

module.exports = {
  FRIEND_DAYS, CODE_ALPHABET, CODE_LENGTH,
  newCode, normalizeCode, ensureReferralCode, creditInviter,
  shiftEarnedDays, activeUntil, applyPurchase, adFreeStatus,
};
