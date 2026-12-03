// Per-account sign-in throttling (security round 3, task 5). The IP limiters in routes/auth.js stop one
// machine; this stops a slow attack on ONE account spread over many IPs.
//
//   attempts 1–5 on an address (within 24 h of the first failure): answered normally
//   attempt 6 and later: the answer is delayed 0.5 s more per attempt (max 3 s)
//   attempt 20: the account is locked for 15 minutes; then every 5th further failure locks it again
//   during a lock: even the right password gets the SAME answer as a wrong one (nothing says "locked")
//   a successful sign-in (or password reset) clears the counter
//
// The attempt is RESERVED atomically before the password is checked (one MongoDB update pipeline), so
// 25 parallel requests cannot all slip in before the counter moves. Counted for unknown addresses too,
// so the timing and the lock cannot reveal whether an account exists. Not used by /auth/google.
//
// Lock-out abuse (someone locking a victim out on purpose) is bounded: the victim can still sign in with
// Google or reset the password by e-mail code, and the lock lasts 15 minutes.
const LoginAttempt = require('../models/LoginAttempt');
const { emailTag } = require('./securityLog');

const SOFT_AFTER = 5;
const LOCK_AT = 20;
const RELOCK_EVERY = 5;
const LOCK_MS = 15 * 60 * 1000;
const WINDOW_MS = 24 * 60 * 60 * 1000;
const STEP_DELAY_MS = 500;
const MAX_DELAY_MS = 3000;

const keyFor = (purpose, email) => {
  const tag = emailTag(email, 32);
  return tag ? `${purpose}:${tag}` : null;
};

// Delay for the n-th attempt (n counts this one).
function delayFor(n) {
  if (!Number.isFinite(n) || n <= SOFT_AFTER) return 0;
  return Math.min(MAX_DELAY_MS, (n - SOFT_AFTER) * STEP_DELAY_MS);
}

function reservePipeline(now) {
  const expires = new Date(now.getTime() + WINDOW_MS);
  const lockUntil = new Date(now.getTime() + LOCK_MS);
  return [
    { $set: { _fresh: { $or: [{ $eq: [{ $type: '$expiresAt' }, 'missing'] }, { $lte: ['$expiresAt', now] }] } } },
    {
      $set: {
        fails: { $cond: ['$_fresh', 0, { $ifNull: ['$fails', 0] }] },
        lockedUntil: { $cond: ['$_fresh', null, { $ifNull: ['$lockedUntil', null] }] },
        expiresAt: { $cond: ['$_fresh', expires, '$expiresAt'] },
      },
    },
    { $set: { lastBlocked: { $gt: ['$lockedUntil', now] } } },
    { $set: { fails: { $cond: ['$lastBlocked', '$fails', { $add: ['$fails', 1] }] } } },
    {
      $set: {
        lockedUntil: {
          $cond: [
            '$lastBlocked',
            '$lockedUntil',
            {
              $cond: [
                { $and: [{ $gte: ['$fails', LOCK_AT] }, { $eq: [{ $mod: [{ $subtract: ['$fails', LOCK_AT] }, RELOCK_EVERY] }, 0] }] },
                lockUntil,
                null,
              ],
            },
          ],
        },
      },
    },
    { $unset: ['_fresh'] },
  ];
}

async function upsertPipeline(key, pipeline) {
  const run = () => LoginAttempt.findOneAndUpdate({ key }, pipeline, { upsert: true, new: true }).lean();
  try {
    return await run();
  } catch (err) {
    if (err && err.code === 11000) return run(); // two first attempts raced on the upsert
    throw err;
  }
}

// → { blocked, fails, delayMs, lockedNow }. `blocked`: answer as a wrong password without checking.
async function reserveAttempt(email, { purpose = 'login', now = new Date() } = {}) {
  const key = keyFor(purpose, email);
  if (!key) return { blocked: false, fails: 0, delayMs: 0, lockedNow: false };
  const doc = await upsertPipeline(key, reservePipeline(now));
  const blocked = !!doc.lastBlocked;
  const lockedNow = !blocked && !!doc.lockedUntil && new Date(doc.lockedUntil) > now;
  return { blocked, fails: doc.fails, delayMs: blocked ? MAX_DELAY_MS : delayFor(doc.fails), lockedNow };
}

async function clearAttempts(email, { purpose = 'login' } = {}) {
  const key = keyFor(purpose, email);
  if (key) await LoginAttempt.deleteOne({ key });
}

// A plain counter in a fixed window (no lock): e.g. reset codes sent to one address per hour.
async function bumpCounter(email, { purpose, windowMs, now = new Date() }) {
  const key = keyFor(purpose, email);
  if (!key) return 0;
  const expires = new Date(now.getTime() + windowMs);
  const doc = await upsertPipeline(key, [
    { $set: { _fresh: { $or: [{ $eq: [{ $type: '$expiresAt' }, 'missing'] }, { $lte: ['$expiresAt', now] }] } } },
    {
      $set: {
        fails: { $add: [{ $cond: ['$_fresh', 0, { $ifNull: ['$fails', 0] }] }, 1] },
        expiresAt: { $cond: ['$_fresh', expires, '$expiresAt'] },
        lockedUntil: null,
      },
    },
    { $unset: ['_fresh'] },
  ]);
  return doc.fails;
}

// Account deletion: every counter of this address goes too.
async function deleteAllFor(email) {
  const keys = ['login', 'reset'].map((p) => keyFor(p, email)).filter(Boolean);
  if (keys.length) await LoginAttempt.deleteMany({ key: { $in: keys } });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
  reserveAttempt, clearAttempts, bumpCounter, deleteAllFor, delayFor, reservePipeline, sleep,
  SOFT_AFTER, LOCK_AT, RELOCK_EVERY, LOCK_MS, WINDOW_MS, MAX_DELAY_MS,
};
