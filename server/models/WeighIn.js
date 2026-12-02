const mongoose = require('mongoose');

// A dated body-weight reading (Dec 2026, user-approved). One per user per local
// day: `day` is the start of the user's local day (utils/dates.js startOfUserDay
// with profile.timezone), so a second reading the same day replaces the first.
// Written by POST /user/onboarding and by PUT /user/profile when the weight
// actually changes (utils/weighIns.js shouldRecordWeighIn). profile.weight stays
// the current weight; this is only the history, used by the block review
// (utils/blockReview.js bodyWeight). Included in export, reset-data and account
// deletion (routes/user.js).
const weighInSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: Date, required: true },
    weight: { type: Number, required: true, min: 30, max: 300 },
    source: { type: String, enum: ['onboarding', 'profile'], default: 'profile' },
  },
  { timestamps: true }
);

weighInSchema.index({ userId: 1, day: 1 }, { unique: true });

module.exports = mongoose.model('WeighIn', weighInSchema);
