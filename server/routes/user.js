const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, param, validationResult } = require('express-validator');
const auth = require('../middleware/auth');
const User = require('../models/User');
const Measurement = require('../models/Measurement');
const Nutrition = require('../models/Nutrition');
const Workout = require('../models/Workout');
const Sleep = require('../models/Sleep');
const Progression = require('../models/Progression');
const TrainingProgram = require('../models/TrainingProgram');
const WeighIn = require('../models/WeighIn');
const WeeklyXP = require('../models/WeeklyXP');
const BoardReport = require('../models/BoardReport');
const LeagueMember = require('../models/LeagueMember');
require('../models/League'); // for the populate() in the export
const AdSettings = require('../models/AdSettings');
const { toSettings: toAdSettings } = require('../utils/adSettings');
const { adFreeStatus, applyPurchase, ensureReferralCode, activeUntil } = require('../utils/adFree');
const { billingReady } = require('../utils/playBilling');
const premium = require('../utils/premium');
const { shouldRecordWeighIn, recordWeighIn } = require('../utils/weighIns');
const { withUserLock } = require('../utils/userLock');
const { requireRecentAuth } = require('../middleware/recentAuth');
const { strictBody, fail, isTimeZone } = require('../utils/validate');
const { signToken } = require('../utils/tokens');
const { passwordProblem } = require('../utils/passwordPolicy');
const { securityEvent, logError } = require('../utils/securityLog');
const { deleteAccount, resetUserData } = require('../utils/userData');
const programService = require('../utils/programService');
const { EQUIPMENT, LEGACY_VALUES, normalizeEquipment, parseEquipmentUpdate } = require('../utils/equipment');
const { recordSwap, MAX_SWAPS } = require('../utils/planSwaps');
const { computeTargets, describeTargetChange } = require('../utils/targetChange');
const { dailyTargetsForUser, getDailyTargets } = require('../utils/targets');
const {
  calculateWeeklyWeightTarget,
  generateWorkoutPlan,
  generateBMIAnalysis,
} = require('../utils/calculations');

// The `nutrition` block of the profile responses. `calorieTarget` / `macros`
// stay the PLAIN base (what Settings edits and shows); `today` is the target for
// the user's local day (training / rest) that the ring, bar, menus and XP use.
function nutritionPayload(t, weeklyWeightTarget) {
  return {
    tdee: t.tdee,
    ree: t.ree,
    formulaUsed: t.formulaUsed,
    calorieTarget: t.base.calories,
    macros: t.base.macros,
    weeklyWeightTarget,
    today: { calorieTarget: t.today.calories, macros: t.today.macros, dayType: t.dayType },
  };
}

// The weekly plan and the training program come together from programService:
// workoutPlan = applyProgramWeek(applyPlanSwaps(generateWorkoutPlan(profile at
// the block's effective level), planSwaps), status, profile), and `program` is
// the PROGRAM object (contract C10). If the program engine fails, the plan falls
// back to the plain generated plan + swaps and program is null.

// The body of PUT /user/profile (also returned by POST /user/program/upgrade
// when the user accepts). `before` = { targets, weight, goalChanged, experienceChanged }.
async function profileUpdateBody(user, before, { locked = false } = {}) {
  const t = await dailyTargetsForUser(user);
  const { program, workoutPlan } = await programService.programBundle(user, { locked });
  const weeklyWeightTarget = calculateWeeklyWeightTarget(
    user.profile.weight, user.profile.goal, user.profile.experience
  );
  const bmiAnalysis = generateBMIAnalysis(user.profile);
  // Weight moved by 1 kg or more, or the goal / experience level changed, and
  // the target really changed: the client shows "target updated from X to Y"
  // and rebuilds the menu. (An experience change moves the protein target.)
  const targetChange = describeTargetChange({
    before: before.targets,
    after: computeTargets(user.profile),
    weightBefore: before.weight,
    weightAfter: user.profile.weight,
    goalChanged: before.goalChanged || before.experienceChanged,
  });
  return {
    profile: user.profile,
    nutrition: nutritionPayload(t, weeklyWeightTarget),
    workoutPlan,
    bmiAnalysis,
    targetChange,
    program,
  };
}

const router = express.Router();

const MEASUREMENT_TYPES = ['waist', 'chest', 'arm', 'thigh', 'hip', 'neck', 'forearm', 'calf'];
const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced'];

// Unauthenticated — used by the pre-signup onboarding flow's "Plan Reveal"
// screen, so a generous but bounded limit.
const previewPlanLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { message: 'יותר מדי בקשות, נסה שוב בעוד כמה דקות', messageEn: 'Too many requests — try again in a few minutes' },
  standardHeaders: true,
  legacyHeaders: false,
});

// GET /user/profile
router.get('/profile', auth, async (req, res) => {
  try {
    const user = req.user;
    const response = {
      id: user._id,
      email: user.email,
      name: user.name || null,
      profile: user.profile,
      onboardingComplete: user.onboardingComplete,
      isAdmin: user.isAdmin || false,
      updatedAt: user.updatedAt,
    };

    if (user.onboardingComplete && user.profile) {
      const t = await dailyTargetsForUser(user);
      // Also creates the program document on first use and the review of a
      // block that has just ended (idempotent).
      const { program, workoutPlan } = await programService.programBundle(user);
      const weeklyWeightTarget = calculateWeeklyWeightTarget(
        user.profile.weight,
        user.profile.goal,
        user.profile.experience
      );

      const bmiAnalysis = generateBMIAnalysis(user.profile);
      response.nutrition = nutritionPayload(t, weeklyWeightTarget);
      response.workoutPlan = workoutPlan;
      response.bmiAnalysis = bmiAnalysis;
      response.program = program;
    }

    res.json(response);
  } catch (error) {
    logError('Profile error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת הפרופיל' });
  }
});

// POST /user/onboarding
const ONBOARDING_FIELDS = ['name', 'age', 'height', 'weight', 'gender', 'goal', 'workoutsPerWeek', 'experience',
  'bodyFatPercentage', 'city', 'equipment', 'timezone',
  'location']; // 'location' is sent by old clients and ignored
const timezoneRule = () => body('timezone').optional({ checkFalsy: true }).custom(isTimeZone).withMessage('אזור זמן לא תקין');

router.post(
  '/onboarding',
  auth,
  strictBody(ONBOARDING_FIELDS),
  [
    body('name').optional({ checkFalsy: true }).isString().trim().isLength({ max: 50 }).withMessage('שם לא תקין'),
    body('bodyFatPercentage').optional({ values: 'null' }).isFloat({ min: 3, max: 60 }).withMessage('אחוז שומן לא תקין'),
    body('location').optional().isIn(['gym', 'home']),
    body('age').isInt({ min: 13, max: 120 }).withMessage('גיל לא תקין'),
    body('height').isFloat({ min: 100, max: 250 }).withMessage('גובה לא תקין'),
    body('weight').isFloat({ min: 30, max: 300 }).withMessage('משקל לא תקין'),
    body('gender').isIn(['male', 'female']).withMessage('יש לבחור מין'),
    body('goal').isIn(['bulk', 'cut', 'recomp', 'maintain']).withMessage('יש לבחור מטרה'),
    body('workoutsPerWeek').isInt({ min: 1, max: 7 }).withMessage('מספר אימונים לא תקין'),
    body('experience')
      .isIn(['beginner', 'intermediate', 'advanced'])
      .withMessage('יש לבחור רמת ניסיון'),
    body('city').optional({ checkFalsy: true }).isString().isLength({ min: 1, max: 60 }).withMessage('עיר לא תקינה'),
    body('equipment').optional().isArray({ max: EQUIPMENT.length }),
    body('equipment.*').optional().isIn([...EQUIPMENT, ...LEGACY_VALUES]),
    timezoneRule(),
  ],
  async (req, res) => {
    try {
      if (fail(req, res)) return;

      const { name, age, height, weight, gender, goal, workoutsPerWeek, experience, bodyFatPercentage, city, equipment, timezone } =
        req.body;

      const profileData = { age, height, weight, gender, goal, workoutsPerWeek, experience, bodyFatPercentage };
      if (city && String(city).trim()) {
        profileData.city = String(city).trim();
      }
      if (Array.isArray(equipment) && equipment.length) {
        // Normalize on write so a legacy client can't reintroduce coarse values.
        const normalized = normalizeEquipment(equipment);
        if (normalized.length) profileData.equipment = normalized;
      }
      // Store the user's IANA timezone so all streak/day math uses their local
      // midnight, not the server's UTC (see server/utils/dates.js). Validated
      // loosely here; startOfUserDay falls back to Israel if it's unusable.
      if (timezone && String(timezone).trim()) {
        profileData.timezone = String(timezone).trim();
      }
      const updateData = {
        profile: profileData,
        onboardingComplete: true,
      };
      if (name && name.trim()) {
        updateData.name = name.trim();
      }

      const user = await User.findByIdAndUpdate(
        req.userId,
        updateData,
        { new: true, runValidators: true }
      );

      // The first dated weigh-in (models/WeighIn.js): the block review's body-weight line.
      await recordWeighIn(WeighIn, { userId: user._id, weight: user.profile.weight, tz: user.profile.timezone, source: 'onboarding' });

      const t = getDailyTargets({ profile: user.profile }); // a brand-new profile: nothing logged yet
      const { program, workoutPlan } = await programService.programBundle(user);
      const weeklyWeightTarget = calculateWeeklyWeightTarget(weight, goal, experience);

      const bmiAnalysis = generateBMIAnalysis(user.profile);
      res.json({
        profile: user.profile,
        nutrition: nutritionPayload(t, weeklyWeightTarget),
        workoutPlan,
        bmiAnalysis,
        program,
      });
    } catch (error) {
      logError('Onboarding error:', error);
      res.status(500).json({ message: 'שגיאה בשמירת הפרופיל' });
    }
  }
);

// POST /user/preview-plan — unauthenticated. Lets the pre-signup onboarding
// flow's "Plan Reveal" screen show a real (not faked) day-1 preview before
// an account exists, by running the same generateWorkoutPlan() the real
// onboarding uses. No persistence, no user lookup.
router.post(
  '/preview-plan',
  previewPlanLimiter,
  strictBody(['goal', 'workoutsPerWeek', 'experience']),
  [
    body('goal').isIn(['bulk', 'cut', 'recomp', 'maintain']).withMessage('יש לבחור מטרה'),
    body('workoutsPerWeek').isInt({ min: 1, max: 7 }).withMessage('מספר אימונים לא תקין'),
    body('experience')
      .isIn(['beginner', 'intermediate', 'advanced'])
      .withMessage('יש לבחור רמת ניסיון'),
  ],
  (req, res) => {
    try {
      if (fail(req, res)) return;
      const { goal, workoutsPerWeek, experience } = req.body;
      const workoutPlan = generateWorkoutPlan({ goal, workoutsPerWeek, experience });
      const day1 = workoutPlan?.days?.[0] || null;
      // Names + counts only, never the exercises: the reveal screen shows the
      // first couple of days as a genuine taste and blurs the rest behind the
      // signup, so shipping the full plan here would hand over the thing the
      // blur is there to hold back.
      const days = (workoutPlan?.days || []).map((d) => ({
        day: d.day,
        exerciseCount: Array.isArray(d.exercises) ? d.exercises.length : 0,
      }));
      res.json({ day1, days });
    } catch (error) {
      logError('Preview plan error:', error);
      res.status(500).json({ message: 'שגיאה ביצירת תצוגה מקדימה' });
    }
  }
);

// PUT /user/profile - update weight, height, goal, name, age, equipment
router.put(
  '/profile',
  auth,
  strictBody(['weight', 'height', 'goal', 'experience', 'workoutsPerWeek', 'gender', 'name', 'age', 'bodyFatPercentage', 'timezone', 'equipment']),
  [
    body('weight').optional().isFloat({ min: 30, max: 300 }).withMessage('משקל לא תקין'),
    body('height').optional().isFloat({ min: 100, max: 250 }).withMessage('גובה לא תקין'),
    body('goal').optional().isIn(['bulk', 'cut', 'recomp', 'maintain']).withMessage('מטרה לא תקינה'),
    body('experience').optional().isIn(EXPERIENCE_LEVELS).withMessage('רמת ניסיון לא תקינה'),
    body('workoutsPerWeek').optional().isInt({ min: 1, max: 7 }).withMessage('מספר אימונים לא תקין'),
    body('gender').optional().isIn(['male', 'female']).withMessage('מין לא תקין'),
    body('name').optional().isString().trim().isLength({ min: 1, max: 50 }).withMessage('שם לא תקין'),
    body('age').optional().isInt({ min: 13, max: 120 }).withMessage('גיל לא תקין'),
    body('bodyFatPercentage').optional().isFloat({ min: 3, max: 60 }).withMessage('אחוז שומן לא תקין'),
    timezoneRule(),
    body('equipment').optional().isArray({ max: EQUIPMENT.length }).withMessage('ציוד לא תקין'),
    body('equipment.*').optional().isIn([...EQUIPMENT, ...LEGACY_VALUES]).withMessage('ציוד לא תקין'),
  ],
  async (req, res) => {
    try {
      if (fail(req, res)) return;

      const { weight, height, goal, experience, workoutsPerWeek, gender, name, age, bodyFatPercentage, timezone, equipment } = req.body;
      // Settings → Equipment: replaces the whole list; an empty one is refused.
      let equipmentUpdate;
      if (equipment !== undefined) {
        equipmentUpdate = parseEquipmentUpdate(equipment);
        if (!equipmentUpdate) return res.status(400).json({ message: 'בחר לפחות פריט ציוד אחד' });
      }
      const user = req.user;

      // Detect a goal direction change so we can reset the journey baseline.
      const goalChanged = goal !== undefined && goal !== user.profile.goal;
      // The experience level moves the protein target and the weekly weight
      // rate, so it is announced like a goal change (task 9).
      const experienceChanged = experience !== undefined && experience !== user.profile.experience;
      // Targets before the change, to tell the user what moved (see below).
      const before = {
        targets: computeTargets(user.profile),
        weight: user.profile.weight,
        goalChanged,
        experienceChanged,
      };

      if (weight !== undefined) user.profile.weight = weight;
      if (height !== undefined) user.profile.height = height;
      if (goal !== undefined) user.profile.goal = goal;
      if (experience !== undefined) user.profile.experience = experience;
      if (gender !== undefined) user.profile.gender = gender;
      if (workoutsPerWeek !== undefined) user.profile.workoutsPerWeek = workoutsPerWeek;
      if (age !== undefined) user.profile.age = age;
      if (bodyFatPercentage !== undefined) user.profile.bodyFatPercentage = bodyFatPercentage;
      if (timezone && String(timezone).trim()) user.profile.timezone = String(timezone).trim();
      if (equipmentUpdate) user.profile.equipment = equipmentUpdate;
      if (name !== undefined) user.name = name;

      await user.save();

      // A dated weigh-in only when the weight really changed: the body screen
      // re-sends the old weight when only the goal or height was edited.
      if (weight !== undefined && shouldRecordWeighIn(before.weight, user.profile.weight)) {
        await recordWeighIn(WeighIn, { userId: user._id, weight: user.profile.weight, tz: user.profile.timezone });
      }

      // When the user picks a new goal, the journey "start line" must reset
      // to their current weight — otherwise the BMICard chart keeps drawing
      // the old start point and the progress percentage looks wrong.
      if (goalChanged) {
        await Progression.updateOne(
          { userId: user._id },
          { $set: { initialWeightDelta: null } }
        ).catch(() => {});
      }

      res.json(await profileUpdateBody(user, before));
    } catch (error) {
      logError('Profile update error:', error);
      res.status(500).json({ message: 'שגיאה בעדכון הפרופיל' });
    }
  }
);

// ────────────────────────────────────────────────────────────
// Body measurements (waist, chest, arm, thigh, …)
// ────────────────────────────────────────────────────────────

// GET /user/measurements - list all of the user's measurements
// GET /user/ads — which ads the Android app should show and how often. The same for everyone;
// the owner changes it with PUT /admin/ads.
router.get('/ads', auth, async (req, res) => {
  try {
    res.json(toAdSettings(await AdSettings.findOne({ key: 'global' }).lean()));
  } catch (error) {
    logError('Ad settings error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת הגדרות', messageHe: 'שגיאה בטעינת הגדרות', messageEn: 'Failed to load the settings' });
  }
});

// ── Remove ads (utils/adFree.js) ─────────────────────────────
// Separate from /user/ads on purpose: that one is the owner's settings, which the admin card saves back whole.
const adFreeFailed = {
  message: 'שגיאה בטעינת מצב הפרסומות', messageHe: 'שגיאה בטעינת מצב הפרסומות', messageEn: 'Failed to load your ad status',
};

router.get('/ad-free', auth, async (req, res) => {
  try {
    res.json(await adFreeStatus(req.userId));
  } catch (error) {
    logError('Ad-free status error:', error);
    res.status(500).json(adFreeFailed);
  }
});

router.post('/referral-code', auth, strictBody([]), async (req, res) => {
  try {
    res.json({ code: await ensureReferralCode(req.userId) });
  } catch (error) {
    logError('Referral code error:', error);
    res.status(500).json({ message: 'לא הצלחנו ליצור קוד הזמנה', messageHe: 'לא הצלחנו ליצור קוד הזמנה', messageEn: 'Could not create an invite code' });
  }
});

const purchaseLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `purchase:${req.userId}`,
  message: { message: 'יותר מדי בקשות, נסה שוב מאוחר יותר', messageEn: 'Too many requests, try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

// The phone reports a Google Play purchase (or a restored one); Google is asked whether it is real.
router.post(
  '/subscription',
  auth,
  purchaseLimiter,
  strictBody(['purchaseToken']),
  [body('purchaseToken').isString().isLength({ min: 10, max: 2000 })],
  async (req, res) => {
    const refuse = (status, code, he, en) => res.status(status).json({ code, message: he, messageHe: he, messageEn: en });
    try {
      if (fail(req, res)) return;
      if (!billingReady()) return refuse(503, 'BILLING_OFF', 'התשלום עוד לא זמין', 'Payment is not available yet');
      const result = await applyPurchase(req.userId, req.body.purchaseToken);
      securityEvent(req, `subscription.${result}`);
      if (result === 'unknown') return refuse(400, 'PURCHASE_UNKNOWN', 'גוגל לא זיהתה את הרכישה', 'Google did not recognise this purchase');
      if (result === 'taken') return refuse(409, 'PURCHASE_TAKEN', 'המנוי הזה כבר מחובר לחשבון אחר', 'This subscription belongs to another account');
      res.json(await adFreeStatus(req.userId));
    } catch (error) {
      logError('Subscription error:', error);
      refuse(502, 'BILLING_CHECK_FAILED', 'לא הצלחנו לאמת את הרכישה, ננסה שוב בפתיחה הבאה', 'Could not check the purchase, we will try again next time');
    }
  }
);

// ── Premium (utils/premium.js): photo scans + no ads, a separate Google Play product ──────────────
router.get('/premium', auth, async (req, res) => {
  try {
    const status = await premium.premiumStatus(req.userId);
    if (!status) return res.status(404).json({ message: 'משתמש לא נמצא', messageHe: 'משתמש לא נמצא', messageEn: 'User not found' });
    res.json(status);
  } catch (error) {
    logError('Premium status error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת Premium', messageHe: 'שגיאה בטעינת Premium', messageEn: 'Failed to load Premium' });
  }
});

// The phone reports a Premium purchase (or a restored one); Google is asked whether it is real.
router.post(
  '/premium',
  auth,
  purchaseLimiter,
  strictBody(['purchaseToken']),
  [body('purchaseToken').isString().isLength({ min: 10, max: 2000 })],
  async (req, res) => {
    const refuse = (status, code, he, en) => res.status(status).json({ code, message: he, messageHe: he, messageEn: en });
    try {
      if (fail(req, res)) return;
      if (!billingReady()) return refuse(503, 'BILLING_OFF', 'התשלום עוד לא זמין', 'Payment is not available yet');
      const result = await premium.applyPremiumPurchase(req.userId, req.body.purchaseToken);
      securityEvent(req, `premium.${result}`);
      if (result === 'unknown') return refuse(400, 'PURCHASE_UNKNOWN', 'גוגל לא זיהתה את הרכישה', 'Google did not recognise this purchase');
      if (result === 'taken') return refuse(409, 'PURCHASE_TAKEN', 'המנוי הזה כבר מחובר לחשבון אחר', 'This subscription belongs to another account');
      res.json(await premium.premiumStatus(req.userId));
    } catch (error) {
      logError('Premium purchase error:', error);
      refuse(502, 'BILLING_CHECK_FAILED', 'לא הצלחנו לאמת את הרכישה, ננסה שוב בפתיחה הבאה', 'Could not check the purchase, we will try again next time');
    }
  }
);

router.get('/measurements', auth, async (req, res) => {
  try {
    const items = await Measurement.find({ userId: req.userId })
      .sort({ type: 1, createdAt: -1 })
      .lean();

    // Group by type and compute the latest value + monthly delta
    const byType = {};
    for (const m of items) {
      if (!byType[m.type]) byType[m.type] = [];
      byType[m.type].push(m);
    }

    const summary = MEASUREMENT_TYPES.map((type) => {
      const list = byType[type] || [];
      const latest = list[0] || null;
      let delta = null;
      if (latest) {
        const monthAgo = new Date();
        monthAgo.setDate(monthAgo.getDate() - 30);
        // Find the closest prior reading at least 25 days before the latest
        const prior = list.find(
          (m) => new Date(m.createdAt) <= monthAgo
        ) || (list.length > 1 ? list[list.length - 1] : null);
        if (prior && prior._id.toString() !== latest._id.toString()) {
          delta = Math.round((latest.value - prior.value) * 10) / 10;
        }
      }
      return { type, latest, delta, history: list };
    });

    res.json({ measurements: summary });
  } catch (error) {
    logError('Measurement list error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת המדידות' });
  }
});

// POST /user/measurements - add a new measurement
router.post(
  '/measurements',
  auth,
  strictBody(['type', 'value', 'notes']),
  [
    body('type').isIn(MEASUREMENT_TYPES).withMessage('סוג מדידה לא תקין'),
    body('value').isFloat({ min: 5, max: 300 }).withMessage('ערך לא תקין'),
    body('notes').optional().isString().isLength({ max: 200 }),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }

      const { type, value, notes } = req.body;
      const measurement = await Measurement.create({
        userId: req.userId,
        type,
        value,
        notes: notes || null,
      });

      res.status(201).json({ measurement });
    } catch (error) {
      logError('Measurement create error:', error);
      res.status(500).json({ message: 'שגיאה בשמירת המדידה' });
    }
  }
);

// DELETE /user/measurements/:id
router.delete(
  '/measurements/:id',
  auth,
  [param('id').isMongoId()],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: 'מזהה לא תקין' });
      }

      const result = await Measurement.deleteOne({
        _id: req.params.id,
        userId: req.userId,
      });

      if (result.deletedCount === 0) {
        return res.status(404).json({ message: 'מדידה לא נמצאה' });
      }
      res.json({ ok: true });
    } catch (error) {
      logError('Measurement delete error:', error);
      res.status(500).json({ message: 'שגיאה במחיקת המדידה' });
    }
  }
);

// ────────────────────────────────────────────────────────────
// Export data — everything we hold about the signed-in user, as JSON (Settings → Privacy & data).
// Only the user's own documents (every query is scoped by req.userId); the password hash, reset code
// and other internal fields are never included.
// ────────────────────────────────────────────────────────────
const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  // Counted per signed-in user: `auth` has already run when this does.
  keyGenerator: (req) => `export:${req.userId}`,
  message: { message: 'יותר מדי בקשות ייצוא, נסה שוב מאוחר יותר', messageEn: 'Too many export requests — try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/export', auth, exportLimiter, requireRecentAuth(), async (req, res) => {
  try {
    securityEvent(req, 'data.export', { via: req.reauthMethod });
    const userId = req.userId;
    const own = { userId };
    const strip = '-__v -userId';
    const [user, measurements, nutrition, workouts, sleep, progression, trainingProgram, weighIns, weeklyXp, nicknameReports, memberships] = await Promise.all([
      User.findById(userId).select('email name profile onboardingComplete createdAt updatedAt adFreeUntil referralCode referralCount subscription').lean(),
      Measurement.find(own).select(strip).sort({ date: 1 }).lean(),
      Nutrition.find(own).select(strip).sort({ createdAt: 1 }).lean(),
      Workout.find(own).select(strip).sort({ createdAt: 1 }).lean(),
      Sleep.find(own).select(strip).sort({ createdAt: 1 }).lean(),
      Progression.findOne(own).select(strip).lean(),
      TrainingProgram.findOne(own).select(strip).lean(),
      WeighIn.find(own).select(strip).sort({ day: 1 }).lean(),
      WeeklyXP.find(own).select(strip).sort({ week: 1 }).lean(),
      // nicknames this person reported; who they belong to is the other user's data
      BoardReport.find(own).select('nickname createdAt -_id').sort({ createdAt: 1 }).lean(),
      LeagueMember.find(own).select('leagueId joinedAt -_id').populate('leagueId', 'code').sort({ joinedAt: 1 }).lean(),
    ]);
    if (!user) return res.status(404).json({ message: 'המשתמש לא נמצא' });
    res.json({
      format: 'areto-export-v1',
      exportedAt: new Date().toISOString(),
      account: {
        email: user.email,
        name: user.name || null,
        onboardingComplete: !!user.onboardingComplete,
        createdAt: user.createdAt || null,
        updatedAt: user.updatedAt || null,
      },
      profile: user.profile || null,
      removeAds: {
        inviteCode: user.referralCode || null,
        friendsJoined: user.referralCount || 0,
        noAdsUntil: activeUntil(user),
        subscriptionEnds: user.subscription?.expiresAt || null,
      },
      measurements,
      nutrition,
      workouts,
      sleep,
      progression: progression || null,
      trainingProgram: trainingProgram || null,
      weighIns,
      weeklyXp,
      nicknameReports,
      privateLeagues: memberships.map((m) => ({ code: m.leagueId?.code || null, joinedAt: m.joinedAt })),
    });
  } catch (error) {
    logError('Export error:', error);
    res.status(500).json({ message: 'שגיאה בייצוא הנתונים' });
  }
});

// ────────────────────────────────────────────────────────────
// Reset data — wipe all logged data but keep the account
// ────────────────────────────────────────────────────────────
router.post('/reset-data', auth, strictBody(['currentPassword']), requireRecentAuth(), async (req, res) => {
  try {
    // Under the user's lock (a workout being saved right now can't recreate the program document
    // half-way through the wipe), in one transaction where the database supports it (utils/userData.js).
    const c = await resetUserData(req.userId);
    securityEvent(req, 'data.reset', { via: req.reauthMethod });
    res.json({
      ok: true,
      deleted: {
        nutrition: c.Nutrition,
        workouts: c.Workout,
        sleep: c.Sleep,
        progression: c.Progression,
        measurements: c.Measurement,
        trainingProgram: c.TrainingProgram,
        weighIns: c.WeighIn,
      },
    });
  } catch (error) {
    logError('Reset data error:', error);
    res.status(500).json({ message: 'שגיאה באיפוס הנתונים', messageHe: 'שגיאה באיפוס הנתונים', messageEn: 'Resetting the data failed' });
  }
});

// ────────────────────────────────────────────────────────────
// Delete account — type-to-confirm flow on the client
// ────────────────────────────────────────────────────────────
router.delete(
  '/account',
  auth,
  strictBody(['confirm', 'currentPassword']),
  requireRecentAuth(),
  [body('confirm').equals('DELETE').withMessage('אישור לא תקין')],
  async (req, res) => {
    try {
      if (fail(req, res)) return;
      // All the user's data, then the User document last; one transaction on Atlas, a repeatable
      // ordered run elsewhere (utils/userData.js). A failure leaves the account in place: try again.
      const { transaction } = await deleteAccount(req.userId, req.user.email);
      securityEvent(req, 'account.delete', { via: req.reauthMethod, transaction });
      res.json({ ok: true });
    } catch (error) {
      logError('Delete account error:', error);
      res.status(500).json({ message: 'שגיאה במחיקת החשבון, נסה שוב', messageHe: 'שגיאה במחיקת החשבון, נסה שוב', messageEn: 'Deleting the account failed, please try again' });
    }
  }
);

// POST /user/set-password — set a new password for the authenticated user.
// The "Forgot password?" recovery path: the client first has the user prove identity via Google Sign-In
// (a fresh token), then lets them choose a new password. Since round 3 a token alone is not enough
// (a stolen one would take the account over for good): requireRecentAuth wants either the current
// password or a sign-in in the last 5 minutes, which the recovery flow always has.
router.post(
  '/set-password',
  auth,
  strictBody(['newPassword', 'currentPassword']),
  requireRecentAuth(),
  [body('newPassword').isString().withMessage('יש להזין סיסמה')],
  async (req, res) => {
    try {
      if (fail(req, res)) return;
      const policy = passwordProblem(req.body.newPassword, req.user.email);
      if (policy) return res.status(400).json(policy);

      const user = await User.findById(req.userId).select('+password +tokenVersion');
      if (!user) {
        return res.status(404).json({ message: 'משתמש לא נמצא', messageHe: 'משתמש לא נמצא', messageEn: 'User not found' });
      }

      user.password = req.body.newPassword;
      user.revokeTokens(); // every other device signs in again
      await user.save(); // pre-save hook hashes + stamps passwordChangedAt
      securityEvent(req, 'password.change', { via: req.reauthMethod });

      // The change invalidated every existing JWT (including the one used for this request), so a fresh
      // one goes back and the user stays signed in. It keeps the proof time of this request (a fresh
      // password check, or the recent sign-in): setting a password is not itself a sign-in.
      res.json({
        token: signToken(user, { authTime: req.authTime }),
        message: 'הסיסמה נקבעה בהצלחה',
        messageHe: 'הסיסמה נקבעה בהצלחה',
        messageEn: 'Password set successfully',
      });
    } catch (error) {
      logError('Set password error:', error);
      res.status(500).json({ message: 'שגיאה בקביעת הסיסמה', messageHe: 'שגיאה בקביעת הסיסמה', messageEn: 'Failed to set the password' });
    }
  }
);

// PUT /user/plan-swap — make an exercise swap permanent ("also in my plan").
// body: { from, to, muscleGroup? }  where `from` is the name the client shows
// now. Swapping back to the original removes the entry.
router.put(
  '/plan-swap',
  auth,
  strictBody(['from', 'to', 'muscleGroup']),
  [
    body('from').isString().trim().isLength({ min: 1, max: 120 }),
    body('to').isString().trim().isLength({ min: 1, max: 120 }),
    body('muscleGroup').optional({ checkFalsy: true }).isString().trim().isLength({ max: 30 }),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
      const { from, to, muscleGroup } = req.body;
      if (from === to) return res.status(400).json({ message: 'Nothing to swap' });

      const user = await User.findById(req.userId);
      if (!user?.profile) return res.status(404).json({ message: 'User not found' });
      const next = recordSwap(user.profile.planSwaps, { from, to, muscleGroup });
      if (next.length > MAX_SWAPS) return res.status(400).json({ message: 'Too many swaps' });
      user.profile.planSwaps = next;
      await user.save();
      const { program, workoutPlan } = await programService.programBundle(user);
      res.json({ workoutPlan, planSwaps: next, program });
    } catch (error) {
      logError('Plan swap error:', error);
      res.status(500).json({ message: 'Error saving the swap' });
    }
  }
);

// ────────────────────────────────────────────────────────────
// Training program (tasks 6–10). The state is computed on the server
// (utils/trainingProgram.js); these routes only record the user's answers.
// Every read-modify-write of the program document runs under the user's lock.
// ────────────────────────────────────────────────────────────

function requireProfile(req, res) {
  if (!req.user.onboardingComplete || !req.user.profile) {
    res.status(400).json({ message: 'onboardingRequired' });
    return false;
  }
  return true;
}

// POST /user/program/deload  { action: 'postpone' | 'start' }
//   postpone: the planned deload moves one week later (once per block).
//   start:    accept a suggested (plateau / early) deload for this week.
// → { program, workoutPlan } | 400 { message: 'cannotPostpone' | 'noDeloadSuggested' }
router.post(
  '/program/deload',
  auth,
  strictBody(['action']),
  [body('action').isIn(['postpone', 'start']).withMessage('invalidAction')],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
      if (!requireProfile(req, res)) return;
      const user = req.user;
      const out = await withUserLock(req.userId, async () => {
        let ctx = await programService.getProgramContext(user);
        const result = programService.deloadDecision(ctx, req.body.action);
        if (!result || !result.ok) {
          const code = (result && result.code)
            || (req.body.action === 'postpone' ? 'cannotPostpone' : 'noDeloadSuggested');
          return { status: 400, body: { message: code, code } };
        }
        ctx = await programService.applyProgramPatch(user, ctx, result.patch);
        const { program, workoutPlan } = programService.bundleFromContext(user, ctx);
        return { status: 200, body: { program, workoutPlan } };
      });
      res.status(out.status).json(out.body);
    } catch (error) {
      logError('Program deload error:', error);
      res.status(500).json({ message: 'Error saving the deload choice', messageHe: 'שגיאה בשמירת הבחירה' });
    }
  }
);

// POST /user/program/upgrade  { accept: boolean }
//   accept: profile.experience moves up (targets recomputed like PUT /user/profile;
//           the plan follows from the next block) → the PUT /user/profile body + program.
//   later:  the offer comes back after two blocks → { program }.
// → 400 { message: 'noUpgradeOffer' } when no offer is showing right now.
router.post(
  '/program/upgrade',
  auth,
  strictBody(['accept']),
  [body('accept').isBoolean({ strict: true }).withMessage('invalidAccept')],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
      if (!requireProfile(req, res)) return;
      const user = req.user;
      const accept = req.body.accept === true;
      const out = await withUserLock(req.userId, async () => {
        let ctx = await programService.getProgramContext(user);
        const decision = programService.upgradeDecision(ctx, accept);
        // Only an offer that is showing can be answered (C5 respondUpgrade → ok false).
        if (!ctx.status || !ctx.status.upgrade || !ctx.status.upgrade.show || decision.ok === false) {
          return { status: 400, body: { message: 'noUpgradeOffer', code: 'noUpgradeOffer' } };
        }
        ctx = await programService.applyProgramPatch(user, ctx, decision.patch);
        if (!accept) {
          return { status: 200, body: { program: programService.programPayload(ctx.status, ctx.program, user.profile) } };
        }
        const before = {
          targets: computeTargets(user.profile),
          weight: user.profile.weight,
          goalChanged: false,
          experienceChanged: false,
        };
        const level = decision.experience;
        if (EXPERIENCE_LEVELS.includes(level) && level !== user.profile.experience) {
          user.profile.experience = level;
          before.experienceChanged = true;
          await user.save();
        }
        return { status: 200, body: await profileUpdateBody(user, before, { locked: true }) };
      });
      res.status(out.status).json(out.body);
    } catch (error) {
      logError('Program upgrade error:', error);
      res.status(500).json({ message: 'Error saving the upgrade choice', messageHe: 'שגיאה בשמירת הבחירה' });
    }
  }
);

// POST /user/program/review/:blockIndex/dismiss — hide the block summary card
// (Journey still shows it as program.lastReview). → { program } | 404
router.post(
  '/program/review/:blockIndex/dismiss',
  auth,
  strictBody([]),
  [param('blockIndex').isInt({ min: 1, max: 1000 }).toInt()],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: 'invalidBlockIndex' });
      if (!requireProfile(req, res)) return;
      const user = req.user;
      const out = await withUserLock(req.userId, async () => {
        const ctx = await programService.getProgramContext(user);
        const next = await programService.dismissReview(user, ctx, req.params.blockIndex);
        if (!next) return { status: 404, body: { message: 'reviewNotFound', code: 'reviewNotFound' } };
        return { status: 200, body: { program: programService.programPayload(next.status, next.program, user.profile) } };
      });
      res.status(out.status).json(out.body);
    } catch (error) {
      logError('Program review dismiss error:', error);
      res.status(500).json({ message: 'Error dismissing the review', messageHe: 'שגיאה בסגירת הסיכום' });
    }
  }
);

module.exports = router;
