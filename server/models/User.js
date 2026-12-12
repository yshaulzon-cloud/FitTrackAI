const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'אימייל הוא שדה חובה'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'כתובת אימייל לא תקינה'],
    },
    password: {
      type: String,
      required: [true, 'סיסמה היא שדה חובה'],
      minlength: [8, 'הסיסמה חייבת להכיל לפחות 8 תווים'],
      select: false,
    },
    passwordChangedAt: { type: Date, select: false },
    // Raised by POST /auth/logout-all and by every password change: a token issued with an older
    // version is refused (middleware/auth.js, utils/tokens.js). Missing on old documents = 0.
    tokenVersion: { type: Number, default: 0, min: 0, select: false },
    name: { type: String, trim: true, maxlength: 50 },
    profile: {
      age: { type: Number, min: 13, max: 120 },
      height: { type: Number, min: 100, max: 250 },
      weight: { type: Number, min: 30, max: 300 },
      gender: { type: String, enum: ['male', 'female'] },
      goal: {
        type: String,
        enum: ['bulk', 'cut', 'recomp', 'maintain'],
      },
      workoutsPerWeek: { type: Number, min: 1, max: 7 },
      experience: {
        type: String,
        enum: ['beginner', 'intermediate', 'advanced'],
      },
      bodyFatPercentage: { type: Number, min: 3, max: 60 },
      city: { type: String, trim: true, maxlength: 60 },
      // The first eight are what onboarding collects today. 'home' and 'gym'
      // are the pre-2026 coarse values, kept in the enum so existing profiles
      // still validate on save — Mongoose would otherwise reject an untouched
      // legacy doc the moment the user edits their weight. normalizeEquipment()
      // in server/utils/equipment.js maps them forward on read.
      equipment: [{
        type: String,
        enum: [
          'dumbbells', 'barbell', 'machines', 'bands', 'trx', 'pullup_bar', 'dip_bars', 'kettlebell', 'none',
          'home', 'gym',
        ],
      }],
      // IANA timezone (e.g. "Asia/Jerusalem"). Drives the user's local-day
      // boundary for all streak/day calculations; falls back to Israel when
      // absent (see server/utils/dates.js).
      timezone: { type: String, trim: true, maxlength: 64, default: 'Asia/Jerusalem' },
      // Permanent "swap this exercise" choices, applied on top of the generated
      // plan (server/utils/planSwaps.js). Empty for everyone until they use it.
      planSwaps: {
        type: [{ _id: false, from: { type: String, maxlength: 120 }, to: { type: String, maxlength: 120 }, muscleGroup: { type: String, maxlength: 30 } }],
        default: [],
      },
    },
    onboardingComplete: { type: Boolean, default: false },
    isAdmin: { type: Boolean, default: false },
    // "Remove ads" (utils/adFree.js). adFreeUntil = the end of the days earned from invited friends.
    adFreeUntil: { type: Date, default: null },
    // This account's invite code, made the first time it is asked for. No default: the unique index
    // skips accounts that do not have the field at all.
    referralCode: { type: String },
    referralCount: { type: Number, default: 0, min: 0 },
    // The Google Play subscription. The purchase token is needed to ask Google again after a renewal
    // and never leaves the server.
    subscription: {
      purchaseToken: { type: String, select: false },
      expiresAt: { type: Date },
      autoRenewing: { type: Boolean },
      checkedAt: { type: Date },
    },
    // The Premium subscription (photo scans + no ads): a separate Google Play product, kept apart from
    // `subscription` so the older "remove ads" subscription and its friend-days logic are untouched.
    premium: {
      purchaseToken: { type: String, select: false },
      plan: { type: String },          // base plan id: 'monthly' | 'yearly'
      expiresAt: { type: Date },
      autoRenewing: { type: Boolean },
      checkedAt: { type: Date },
    },
    // Password-reset state. Stored as a sha256 hash of the 6-digit code (the
    // plaintext code exists only in the email). select:false keeps these out
    // of every routine user query — only the reset endpoint opts in.
    resetCode: { type: String, default: null, select: false },
    resetCodeExpires: { type: Date, default: null, select: false },
    resetCodeAttempts: { type: Number, default: 0, select: false },
  },
  { timestamps: true }
);

userSchema.index({ referralCode: 1 }, { unique: true, sparse: true });
userSchema.index({ 'subscription.purchaseToken': 1 }, { unique: true, sparse: true });
userSchema.index({ 'premium.purchaseToken': 1 }, { unique: true, sparse: true });

// Hash password before saving; stamp passwordChangedAt so old tokens are rejected
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  if (!this.isNew) {
    this.passwordChangedAt = new Date(Date.now() - 1000);
  }
  next();
});

// Compare password method
// Never throws: a non-string candidate (undefined, an object from a crafted body) or a document loaded
// without its hash is simply "no match" instead of a 500.
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (typeof candidatePassword !== 'string' || candidatePassword === '' || typeof this.password !== 'string') return false;
  try {
    return await bcrypt.compare(candidatePassword, this.password);
  } catch {
    return false;
  }
};

// Every token issued before this call stops working (see middleware/auth.js). The document must have
// been loaded with +tokenVersion; saved by the caller.
userSchema.methods.revokeTokens = function () {
  this.tokenVersion = (this.tokenVersion || 0) + 1;
};

module.exports = mongoose.model('User', userSchema);
