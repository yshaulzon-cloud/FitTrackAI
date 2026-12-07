const express = require('express');
const auth = require('../middleware/auth');
const Workout = require('../models/Workout');
const Progression = require('../models/Progression');
const { getProgressionStatus, getProgression } = require('../utils/progression');
const board = require('../utils/leaderboard');
const { strictBody } = require('../utils/validate');
const { withUserLock } = require('../utils/userLock');
const { generateBMIAnalysis } = require('../utils/calculations');
const { logError } = require('../utils/securityLog');

const router = express.Router();

// GET /progression/status
router.get('/status', auth, async (req, res) => {
  try {
    const profile = req.user?.profile || {};

    // Every app start passes here, so a finished week of the XP table is closed soon after it ends
    // (before the status is read, so a new champion badge is already in it). Never fails the request.
    await board.closeFinishedWeeks().catch((err) => logError('Close week error:', err));

    // Count workouts in current cycle (7-day window from first workout of series)
    const allWorkouts = await Workout.find({ userId: req.userId })
      .sort({ date: 1 })
      .lean();

    let workoutsThisWeek = 0;
    if (allWorkouts.length > 0) {
      let cycleStart = new Date(allWorkouts[0].date);
      let cycleCount = 0;

      for (const w of allWorkouts) {
        const wDate = new Date(w.date);
        const daysSinceCycleStart = (wDate - cycleStart) / (1000 * 60 * 60 * 24);

        if (daysSinceCycleStart >= 7) {
          cycleStart = wDate;
          cycleCount = 1;
        } else {
          cycleCount++;
        }
      }

      // Check if we're still within the current cycle
      const now = new Date();
      const daysSinceCycleStart = (now - cycleStart) / (1000 * 60 * 60 * 24);
      workoutsThisWeek = daysSinceCycleStart < 7 ? cycleCount : 0;
    }

    // Get BMI analysis for weight goal progress
    let weightProgress = null;
    if (profile.weight && profile.height) {
      const bmi = generateBMIAnalysis(profile);
      if (bmi.weightDelta !== 0) {
        // weightDelta > 0 means need to lose, < 0 means need to gain
        // We want to show how close they are: 100% = at target
        // Use starting distance assumption: max(abs(weightDelta), 1)
        weightProgress = {
          currentWeight: profile.weight,
          targetWeight: bmi.targetWeight,
          weightDelta: bmi.weightDelta,
          classification: bmi.classification,
        };
      }
    }

    const status = await getProgressionStatus(req.userId, {
      workoutsPerWeek: profile.workoutsPerWeek || 4,
      workoutsThisWeek,
      weightProgress,
    }, profile.timezone);

    res.json(status);
  } catch (error) {
    logError('Progression status error:', error);
    res.status(500).json({ message: 'Error loading progression' });
  }
});

// ── Weekly XP table (opt-in) ────────────────────────────
// GET    /progression/leaderboard            → { joined, week } and, only for participants, the table
// PUT    /progression/leaderboard {nickname} → join, or change the nickname
// DELETE /progression/leaderboard            → leave (the nickname is removed)
router.get('/leaderboard', auth, async (req, res) => {
  try {
    await board.closeFinishedWeeks();
    res.json(await board.boardFor(req.userId));
  } catch (error) {
    logError('Leaderboard error:', error);
    res.status(500).json({ message: 'שגיאה בטעינת הטבלה', messageEn: 'Error loading the table' });
  }
});

router.put('/leaderboard', auth, strictBody(['nickname']), async (req, res) => {
  const nickname = board.cleanNickname(req.body.nickname);
  if (!nickname) {
    const he = 'כינוי: 2 עד 20 תווים, אותיות, מספרים ורווחים';
    return res.status(400).json({ code: 'INVALID_NICKNAME', message: he, messageHe: he, messageEn: 'Nickname: 2 to 20 characters, letters, numbers and spaces' });
  }
  try {
    await withUserLock(req.userId, async () => {
      const prog = await getProgression(req.userId);
      const joinedAt = prog.board?.joined ? prog.board.joinedAt : new Date();
      await Progression.updateOne({ userId: req.userId }, { $set: { board: { joined: true, nickname, joinedAt } } });
    });
    res.json(await board.boardFor(req.userId));
  } catch (error) {
    logError('Leaderboard join error:', error);
    res.status(500).json({ message: 'שגיאה בשמירה', messageEn: 'Could not save' });
  }
});

router.delete('/leaderboard', auth, strictBody([]), async (req, res) => {
  try {
    await withUserLock(req.userId, () => Progression.updateOne(
      { userId: req.userId },
      { $set: { board: { joined: false, nickname: '', joinedAt: null } } },
    ));
    res.json(await board.boardFor(req.userId));
  } catch (error) {
    logError('Leaderboard leave error:', error);
    res.status(500).json({ message: 'שגיאה בשמירה', messageEn: 'Could not save' });
  }
});

module.exports = router;
