const mongoose = require('mongoose');

// One line per e-mail address that has already counted for an invite, kept as a keyed hash only (no
// name, no address, no user id). It stays when the account is deleted, so deleting and signing up again
// cannot earn the inviter a second month. See utils/adFree.js.
const referralClaimSchema = new mongoose.Schema(
  { emailTag: { type: String, required: true, unique: true } },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.model('ReferralClaim', referralClaimSchema);
