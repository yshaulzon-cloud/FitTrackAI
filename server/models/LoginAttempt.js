const mongoose = require('mongoose');

// Failed sign-in counters per account (security round 3, task 5). Keyed by `key`, an HMAC tag of the
// e-mail (utils/securityLog.js emailTag, prefixed by the purpose, e.g. "login:" / "reset:"), so the
// collection never holds an address. Counted whether or not an account exists, so the counter itself
// cannot tell which addresses are registered. Each document lives 24 hours from the first failure
// (TTL index on expiresAt) and is cleared by a successful sign-in / reset, and on account deletion.
// The update logic is utils/loginGuard.js; no route writes this model directly.
const loginAttemptSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, maxlength: 80 },
    fails: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    // Whether the last attempt arrived during a lock (read back by utils/loginGuard.js).
    lastBlocked: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('LoginAttempt', loginAttemptSchema);
