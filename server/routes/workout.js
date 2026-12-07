const express = require('express');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const Workout = require('../models/Workout');
const User = require('../models/User');
const { body, query } = require('express-validator');
const { strictBody, fail } = require('../utils/validate');
const { logError } = require('../utils/securityLog');
const { calculateExerciseCalories, calculateCycleStatus } = require('../utils/calculations');
const { awardXP, updateStreak, revokeXP, recalcStreak, reconcileStreakForToday } = require('../utils/progression');
const { startOfUserDay, startOfUserDayOffset } = require('../utils/dates');
const { withUserLock } = require('../utils/userLock');
const { buildPerformances } = require('../utils/performance');
const { buildTrainingProgress } = require('../utils/trainingProgress');
const programService = require('../utils/programService');

const router = express.Router();

// GET /workout/progress windows (weeks). Anything else → the default.
const PROGRESS_WEEKS = [12, 26, 52];
const PROGRESS_DEFAULT_WEEKS = 12;
const PROGRESS_MAX_WORKOUTS = 1500; // ~5 years at 6 a week; the projection keeps each doc small

// POST /workout/complete
router.post(
  '/complete',
  auth,
  strictBody(['dayName', 'location', 'durationMinutes', 'exercises']),
  [
    body('dayName').optional().isString().trim().isLength({ max: 100 }),
    body('durationMinutes').optional().isInt({ min: 1, max: 480 }),
    body('location').optional().isIn(['gym', 'home']),
    body('exercises').optional().isArray({ max: 30 }),
    // Each exercise / set must be an object. Their extra display-only keys (the released app sends the
    // whole plan exercise) are dropped by the schema, never stored (see utils/validate.js).
    body('exercises.*').isObject(),
    body('exercises.*.setLog.*').isObject(),
    body('exercises.*.name').optional().isString().trim().isLength({ max: 120 }),
    body('exercises.*.sets').optional().isInt({ min: 0, max: 20 }),
    body('exercises.*.reps').optional().isString().trim().isLength({ max: 30 }),
    body('exercises.*.muscleGroup').optional().isString().trim().isLength({ max: 50 }),
    body('exercises.*.mode').optional().isIn(['reps', 'time']),
    // "Too hard" (task 4). A placeholder for the exercise the user swapped for
    // its easier variant comes as sets 0, setLog [], tooHard true.
    body('exercises.*.tooHard').optional().isBoolean().toBoolean(),
    body('exercises.*.setLog').optional().isArray({ max: 30 }),
    body('exercises.*.setLog.*.reps').optional({ nullable: true }).isInt({ min: 0, max: 1000 }),
    body('exercises.*.setLog.*.weight').optional({ nullable: true }).isFloat({ min: 0, max: 1000 }),
    body('exercises.*.setLog.*.durationSec').optional({ nullable: true }).isInt({ min: 0, max: 36000 }),
    body('exercises.*.setLog.*.done').optional().isBoolean(),
  ],
  async (req, res) => {
  if (fail(req, res)) return;
  try {
    const { dayName, exercises, durationMinutes, location } = req.body;
    const tz = req.user.profile?.timezone;

    // Everything from the duplicate-check through XP/streak runs under a
    // per-user lock so a double-submit can't create two workouts or award
    // XP/streak twice (audit #6). The locked block returns a { status, body }
    // descriptor which is sent once the lock releases.
    const out = await withUserLock(req.userId, async () => {
      // Block a second workout on the same (user-local) calendar day
      const todayStart = startOfUserDay(tz);
      const todayWorkout = await Workout.findOne({ userId: req.userId, date: { $gte: todayStart } });
      if (todayWorkout) {
        return { status: 400, body: { message: 'alreadyTrainedToday' } };
      }

      // Check cycle-based workout limit
      const maxPerWeek = req.user.profile?.workoutsPerWeek || 4;
      const recentWorkouts = await Workout.find({ userId: req.userId }).sort({ date: 1 }).lean();
      const { limitReached } = calculateCycleStatus(recentWorkouts, maxPerWeek);
      if (limitReached) {
        return { status: 400, body: { message: 'weeklyLimitReached' } };
      }

      // Estimate calories burned: ~5 MET for resistance training
      const weight = req.user.profile?.weight || 70;
      const duration = durationMinutes || 60;
      const caloriesBurned = calculateExerciseCalories(5, weight, duration);

      // Total volume = sum of weight×reps over completed sets. Computed
      // server-side so the client can't inflate it.
      let totalVolume = 0;
      for (const ex of exercises || []) {
        for (const s of ex.setLog || []) {
          if (s.done && s.weight > 0 && s.reps > 0) totalVolume += s.weight * s.reps;
        }
      }
      totalVolume = Math.round(totalVolume);

      // PR detection: compare each exercise's best completed-set weight in this
      // session against the user's history (recent window is plenty).
      const prs = [];
      if ((exercises || []).some(ex => (ex.setLog || []).some(s => s.done && s.weight > 0))) {
        const history = await Workout.find(
          { userId: req.userId },
          { 'exercises.name': 1, 'exercises.setLog': 1 }
        ).sort({ date: -1 }).limit(200).lean();

        const historicalBest = {};
        for (const w of history) {
          for (const ex of w.exercises || []) {
            for (const s of ex.setLog || []) {
              if (s.done && s.weight > 0) {
                if (!historicalBest[ex.name] || s.weight > historicalBest[ex.name]) {
                  historicalBest[ex.name] = s.weight;
                }
              }
            }
          }
        }
        for (const ex of exercises || []) {
          const sessionBest = Math.max(0, ...(ex.setLog || []).filter(s => s.done && s.weight > 0).map(s => s.weight));
          if (sessionBest > 0 && sessionBest > (historicalBest[ex.name] || 0)) {
            prs.push({ name: ex.name, weight: sessionBest });
          }
        }
      }

      // Previous volume for the same day-type — powers the "vs. last time"
      // comparison on the finish screen.
      let prevVolume = null;
      if (dayName) {
        const prev = await Workout.findOne(
          { userId: req.userId, dayName, totalVolume: { $gt: 0 } },
          { totalVolume: 1 }
        ).sort({ date: -1 }).lean();
        if (prev) prevVolume = prev.totalVolume;
      }

      // Training program (task 6): the server, not the client, stamps the
      // workout with the phase / block of its local week. A brand-new user's
      // block 1 starts on the Sunday of this week. If the program engine
      // fails, the workout is still saved (as 'build', no block).
      const now = new Date();
      let ctx = null;
      let stamp = { phase: 'build', blockIndex: null };
      try {
        ctx = await programService.getProgramContext(req.user, { now });
        if (!ctx.program.startedAt) {
          ctx = await programService.applyProgramPatch(req.user, ctx, {
            startedAt: programService.localWeekStart(tz, now),
          });
        }
        stamp = programService.stampForWorkout(ctx.status);
      } catch (err) {
        logError('Training program (complete) error:', err);
        ctx = null;
      }

      const workout = await Workout.create({
        userId: req.userId,
        dayName,
        location: location || 'gym',
        exercises: exercises || [],
        durationMinutes: duration,
        caloriesBurned,
        totalVolume,
        phase: stamp.phase,
        blockIndex: stamp.blockIndex,
      });

      // Award XP for workout completion
      const xpResult = await awardXP(req.userId, 'workout');
      const streakResult = await updateStreak(req.userId, tz);

      // The program as it stands after this workout (additive field).
      let program = null;
      if (ctx) {
        try {
          let after = programService.refreshContext(ctx, {
            profile: req.user.profile,
            workouts: [workout.toObject(), ...ctx.workouts],
          });
          // Already inside this user's lock: build missing reviews without re-locking.
          try {
            after = await programService.ensureReviews(req.user, after, { locked: true });
          } catch (err) {
            logError('Block review (complete) error:', err);
          }
          program = programService.programPayload(after.status, after.program, req.user.profile);
        } catch (err) {
          logError('Training program (complete) payload error:', err);
        }
      }

      return {
        status: 201,
        body: { ...workout.toObject(), xp: xpResult, streak: streakResult, prs, prevVolume, program },
      };
    });

    res.status(out.status).json(out.body);
  } catch (error) {
    logError('Workout complete error:', error);
    res.status(500).json({ message: 'Error saving workout', messageHe: 'שגיאה בשמירת האימון' });
  }
  }
);

// POST /workout/performance — for a list of exercise names, return the most
// recent logged sets + all-time best weight. The live session uses this to
// prefill weights/reps ("last time you did 3×10 @ 40kg").
router.post(
  '/performance',
  auth,
  strictBody(['names']),
  [
    body('names').isArray({ min: 1, max: 30 }),
    body('names.*').isString().trim().isLength({ min: 1, max: 120 }),
  ],
  async (req, res) => {
    if (fail(req, res)) return;
    try {
      // phase / reps / tooHard are what the client needs to compare only
      // sessions in the same rep range, skip deload weeks and see "too hard"
      // flags (tasks 1, 4); the shaping itself is pure (utils/performance.js).
      const history = await Workout.find(
        { userId: req.userId },
        {
          date: 1,
          phase: 1,
          'exercises.name': 1,
          'exercises.setLog': 1,
          'exercises.mode': 1,
          'exercises.reps': 1,
          'exercises.tooHard': 1,
        }
      ).sort({ date: -1 }).limit(100).lean();

      res.json({ performances: buildPerformances(history, req.body.names) });
    } catch (error) {
      logError('Workout performance error:', error);
      res.status(500).json({ message: 'Error loading performance', messageHe: 'שגיאה בטעינת ביצועים' });
    }
  }
);

// GET /workout/progress?weeks=12|26|52 — the Journey tab's strength, muscle
// volume and adherence cards (task 11), computed by utils/trainingProgress.js.
// Read only: the program document is passed when it exists, never created here.
router.get('/progress', auth, [query('weeks').optional().isIn(PROGRESS_WEEKS.map(String))], async (req, res) => {
  if (fail(req, res)) return;
  try {
    const asked = parseInt(req.query.weeks, 10);
    const weeks = PROGRESS_WEEKS.includes(asked) ? asked : PROGRESS_DEFAULT_WEEKS;
    const now = new Date();
    const profile = req.user.profile || {};
    const tz = profile.timezone;
    // All of the user's history (not just the window): the milestones ("first weight
    // increase", "6 months"...) are dated when they really happened. The series,
    // volume and adherence trim themselves to the window.
    const [workouts, program] = await Promise.all([
      Workout.find(
        { userId: req.userId },
        {
          date: 1,
          phase: 1,
          blockIndex: 1,
          'exercises.name': 1,
          'exercises.sets': 1,
          'exercises.reps': 1,
          'exercises.mode': 1,
          'exercises.muscleGroup': 1,
          'exercises.tooHard': 1,
          'exercises.setLog': 1,
        }
      ).sort({ date: -1 }).limit(PROGRESS_MAX_WORKOUTS).lean(),
      programService.findProgram(req.userId),
    ]);
    res.json(buildTrainingProgress({ workouts, profile: { ...profile }, weeks, now, tz, program }));
  } catch (error) {
    logError('Workout progress error:', error);
    res.status(500).json({ message: 'Error loading progress', messageHe: 'שגיאה בטעינת ההתקדמות' });
  }
});

// DELETE /workout/:id
router.delete('/:id', auth, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ code: 'INVALID_VALUE', message: 'מזהה לא תקין', messageHe: 'מזהה לא תקין', messageEn: 'Invalid workout ID' });
    }
    const workout = await Workout.findOneAndDelete({
      _id: new mongoose.Types.ObjectId(req.params.id),
      userId: req.userId,
    });
    if (!workout) {
      return res.status(404).json({ message: 'Workout not found' });
    }
    const tz = req.user.profile?.timezone;
    // Revoke XP and recalculate streak — serialized so a concurrent log/delete
    // can't interleave the read-modify-write (audit #6).
    await withUserLock(req.userId, async () => {
      await revokeXP(req.userId, 'workout', tz, workout.date);
      // If today no longer has any qualifying activity, undo today's streak
      // XP too — must run before recalcStreak, which would otherwise already
      // have moved lastActivityDate off today.
      await reconcileStreakForToday(req.userId, tz);
      await recalcStreak(req.userId, tz);
    });
    res.json({ message: 'Workout deleted' });
  } catch (error) {
    logError('Delete workout error:', error);
    res.status(500).json({ message: 'Error deleting workout' });
  }
});

// GET /workout/list?limit=10&before=<ISO date>
// Cursor-paged list of the user's workouts, newest first, for the "recent
// workouts" section. Unlike /history it does no streak maths, so it is cheap
// to call repeatedly ("load more" passes the date of the last item it has).
router.get('/list', auth, [
  query('limit').optional().isInt({ min: 1, max: 50 }),
  query('before').optional().isISO8601(),
], async (req, res) => {
  if (fail(req, res)) return;
  try {
    const limit = parseInt(req.query.limit, 10) || 10;
    const filter = { userId: req.userId };
    if (req.query.before) filter.date = { $lt: new Date(String(req.query.before)) };
    // One extra row tells us whether there is another page without a count query.
    const rows = await Workout.find(filter).sort({ date: -1 }).limit(limit + 1).lean();
    res.json({ workouts: rows.slice(0, limit), hasMore: rows.length > limit });
  } catch (error) {
    logError('Workout list error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת האימונים' });
  }
});

// GET /workout/history
router.get('/history', auth, async (req, res) => {
  try {
    const [workouts, allDates, userDoc] = await Promise.all([
      Workout.find({ userId: req.userId }).sort({ date: -1 }).limit(30),
      Workout.find({ userId: req.userId }, { date: 1 }).sort({ date: -1 }),
      User.findById(req.userId, 'profile'),
    ]);

    const workoutsPerWeek = userDoc?.profile?.workoutsPerWeek || 4;

    // Week-based streak: counts consecutive weeks where the user met their
    // workoutsPerWeek target. Someone who trains Mon+Wed (2x/week) will
    // accumulate a streak every week they complete both sessions, instead of
    // having it reset every Tuesday when they skip a day.
    // Week boundary = Sunday 00:00 local (matches the UI's week grid).
    const tz = req.user.profile?.timezone;
    const today = startOfUserDay(tz);
    // Weekday in the user's timezone (0 = Sunday), not the server's.
    const dowName = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'Asia/Jerusalem', weekday: 'short' }).format(today);
    const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dowName);
    const currentWeekSunday = startOfUserDayOffset(tz, -dow, today);

    let streak = 0;
    for (let w = 0; w < 104; w++) {
      const wStart = startOfUserDayOffset(tz, -w * 7, currentWeekSunday);
      const wEnd = startOfUserDayOffset(tz, 7, wStart);

      const count = allDates.filter(
        (d) => d.date >= wStart && d.date < wEnd
      ).length;

      if (w === 0) {
        // Current (possibly incomplete) week: counts if at least 1 workout
        // done — don't penalise the user mid-week. If the week hasn't started
        // yet (count=0), skip without breaking so we still show the historical
        // streak from previous weeks.
        if (count > 0) streak++;
      } else {
        if (count >= workoutsPerWeek) streak++;
        else break;
      }
    }

    const todayEnd = startOfUserDayOffset(tz, 1, today);
    const todayHasWorkout = allDates.some(
      (w) => w.date >= today && w.date < todayEnd
    );

    // The same cycle POST /complete enforces, computed over ALL workout dates
    // (`workouts` above is only the latest 30, too few to find where it starts).
    const cycle = calculateCycleStatus(allDates, workoutsPerWeek);

    res.json({ workouts, streak, todayHasWorkout, cycle });
  } catch (error) {
    logError('Workout history error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת היסטוריית אימונים' });
  }
});

module.exports = router;
