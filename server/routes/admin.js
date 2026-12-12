const express = require('express');
const rateLimit = require('express-rate-limit');
const { query, body } = require('express-validator');
const auth = require('../middleware/auth');
const User = require('../models/User');
const Workout = require('../models/Workout');
const Nutrition = require('../models/Nutrition');
const AdSettings = require('../models/AdSettings');
const ads = require('../utils/adSettings');
const board = require('../utils/leaderboard');
const { securityEvent, logError } = require('../utils/securityLog');
const { fail, strictBody } = require('../utils/validate');
const { refreshAllPremium } = require('../utils/premium');
const { monthReport } = require('../utils/aiReport');

const router = express.Router();

// Admin middleware. Every admin request is written to the security log with the admin's id (task 10).
function adminOnly(req, res, next) {
  if (!req.user.isAdmin) {
    res.locals.secCode = 'not-admin';
    return res.status(403).json({ message: 'אין הרשאות מנהל', messageHe: 'אין הרשאות מנהל', messageEn: 'Admins only' });
  }
  securityEvent(req, 'admin.access', { route: `${req.baseUrl}${req.path}`.slice(0, 40) });
  next();
}

// Tighter than the global limiter, counted per admin (auth has already run).
const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => `admin:${req.userId}`,
  message: { message: 'יותר מדי בקשות', messageHe: 'יותר מדי בקשות', messageEn: 'Too many requests' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(auth, adminOnly, adminLimiter);

// GET /admin/stats - overview stats (counts only)
router.get('/stats', async (req, res) => {
  try {
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    const [totalUsers, activeUsers, totalWorkouts, totalMeals, newUsersThisWeek, workoutsThisWeek] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ onboardingComplete: true }),
      Workout.countDocuments(),
      Nutrition.countDocuments(),
      User.countDocuments({ createdAt: { $gte: weekAgo } }),
      Workout.countDocuments({ date: { $gte: weekAgo } }),
    ]);
    res.json({ totalUsers, activeUsers, newUsersThisWeek, totalWorkouts, workoutsThisWeek, totalMeals });
  } catch (error) {
    logError('Admin stats error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת נתונים', messageHe: 'שגיאה בטעינת נתונים', messageEn: 'Failed to load the stats' });
  }
});

// GET /admin/premium-report?month=YYYY-MM - what the AI photo scans cost and what Premium brought in
// (utils/aiReport.js). Asks Google about subscribers whose period ended, so renewals are not missed.
router.get('/premium-report', [query('month').optional().matches(/^\d{4}-(0[1-9]|1[0-2])$/)], async (req, res) => {
  try {
    if (fail(req, res)) return;
    const month = req.query.month || new Date().toISOString().slice(0, 7);
    await refreshAllPremium();
    res.json(await monthReport(month));
  } catch (error) {
    logError('Admin premium report error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת הדוח', messageHe: 'שגיאה בטעינת הדוח', messageEn: 'Failed to load the report' });
  }
});

// Reported nicknames of the weekly XP table: list, take one out, or close the reports on it.
router.get('/board-reports', async (req, res) => {
  try {
    res.json({ reports: await board.openReports() });
  } catch (error) {
    logError('Admin reports error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת דיווחים', messageHe: 'שגיאה בטעינת דיווחים', messageEn: 'Failed to load the reports' });
  }
});

router.post(
  '/board-reports',
  strictBody(['targetId', 'nickname', 'action']),
  [
    body('targetId').isMongoId(),
    body('nickname').isString().isLength({ min: 1, max: 20 }),
    body('action').isIn(['remove', 'dismiss']),
  ],
  async (req, res) => {
    if (fail(req, res)) return;
    try {
      const { targetId, nickname, action } = req.body;
      if (action === 'remove') await board.removeNickname(targetId, nickname);
      else await board.dismissReports(targetId, nickname);
      securityEvent(req, 'admin.board-report', { action });
      res.json({ reports: await board.openReports() });
    } catch (error) {
      logError('Admin report action error:', error);
      res.status(500).json({ message: 'שגיאה בטיפול בדיווח', messageHe: 'שגיאה בטיפול בדיווח', messageEn: 'Could not handle the report' });
    }
  }
);

// PUT /admin/ads — which ads the Android app shows and how often (read by GET /user/ads).
// Only the fields sent are changed.
router.put(
  '/ads',
  strictBody(ads.FIELDS),
  [
    ...Object.keys(ads.BOOLEANS).map((name) => body(name).optional().isBoolean({ strict: true })),
    ...Object.entries(ads.NUMBERS).map(([name, { min, max }]) =>
      body(name).optional().custom((v) => Number.isInteger(v) && v >= min && v <= max)),
  ],
  async (req, res) => {
    if (fail(req, res)) return;
    try {
      const doc = await AdSettings.findOneAndUpdate(
        { key: 'global' },
        { $set: req.body },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
      ).lean();
      securityEvent(req, 'admin.ads');
      res.json(ads.toSettings(doc));
    } catch (error) {
      logError('Admin ads error:', error);
      res.status(500).json({ message: 'שגיאה בשמירת הגדרות הפרסומות', messageHe: 'שגיאה בשמירת הגדרות הפרסומות', messageEn: 'Could not save the ad settings' });
    }
  }
);

// GET /admin/users?limit=50&before=<id> — newest first, in pages (security round 3, task 10).
// Only what the admin screen shows: e-mail, admin flag, onboarding state, join date, goal and weekly
// frequency, and activity counts. No body data (weight, height, age, body fat, city), no reset or
// password fields: an explicit inclusion projection, so a field added to User later is not leaked.
const LIST_FIELDS = 'email isAdmin onboardingComplete createdAt profile.goal profile.workoutsPerWeek';

router.get(
  '/users',
  [
    query('limit').optional().isInt({ min: 1, max: 50 }),
    query('before').optional().isMongoId(),
  ],
  async (req, res) => {
    if (fail(req, res)) return;
    try {
      const limit = parseInt(req.query.limit, 10) || 50;
      const filter = req.query.before ? { _id: { $lt: req.query.before } } : {};
      const rows = await User.find(filter, LIST_FIELDS).sort({ _id: -1 }).limit(limit + 1).lean();
      const page = rows.slice(0, limit);

      const userIds = page.map((u) => u._id);
      const [workoutCounts, mealCounts] = await Promise.all([
        Workout.aggregate([
          { $match: { userId: { $in: userIds } } },
          { $group: { _id: '$userId', count: { $sum: 1 }, lastWorkout: { $max: '$date' } } },
        ]),
        Nutrition.aggregate([
          { $match: { userId: { $in: userIds } } },
          { $group: { _id: '$userId', count: { $sum: 1 } } },
        ]),
      ]);
      const workoutMap = new Map(workoutCounts.map((w) => [String(w._id), w]));
      const mealMap = new Map(mealCounts.map((m) => [String(m._id), m.count]));

      const users = page.map((u) => {
        const id = String(u._id);
        return {
          _id: u._id,
          email: u.email,
          isAdmin: u.isAdmin || false,
          onboardingComplete: !!u.onboardingComplete,
          createdAt: u.createdAt,
          profile: u.profile ? { goal: u.profile.goal || null, workoutsPerWeek: u.profile.workoutsPerWeek || null } : null,
          workouts: workoutMap.get(id)?.count || 0,
          lastWorkout: workoutMap.get(id)?.lastWorkout || null,
          meals: mealMap.get(id) || 0,
        };
      });

      res.json({ users, nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null });
    } catch (error) {
      logError('Admin users error:', error);
      res.status(500).json({ message: 'שגיאה בטעינת משתמשים', messageHe: 'שגיאה בטעינת משתמשים', messageEn: 'Failed to load the users' });
    }
  }
);

module.exports = router;
