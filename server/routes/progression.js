const express = require('express');
const auth = require('../middleware/auth');
const Workout = require('../models/Workout');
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
// GET    /progression/leaderboard                          → { joined, week } and, for participants, the table
// PUT    /progression/leaderboard {nickname, acceptRules}  → join (the rules must be accepted), or rename
// DELETE /progression/leaderboard                          → leave (the nickname is removed)
// POST   /progression/leaderboard/report {id}              → report a row (it is also hidden from me)
// POST   /progression/leaderboard/hide {id}                → hide a row from me
// DELETE /progression/leaderboard/hidden                   → show the hidden rows again
// Every one answers with the table as it now looks to the caller.
const BOARD_ERRORS = {
  INVALID_NICKNAME: [400, 'כינוי: 2 עד 20 תווים, אותיות, מספרים ורווחים', 'Nickname: 2 to 20 characters, letters, numbers and spaces'],
  RULES_REQUIRED: [400, 'כדי להצטרף צריך לאשר את כללי הטבלה', 'Accept the table rules to join'],
  NICKNAME_REMOVED: [400, 'הכינוי הזה הוסר מהטבלה, צריך לבחור אחר', 'This nickname was removed from the table, pick another'],
  NOT_JOINED: [403, 'רק משתתפים בטבלה יכולים לדווח', 'Only participants can report'],
  ROW_NOT_FOUND: [404, 'השורה כבר לא בטבלה', 'That row is no longer in the table'],
};

function boardError(res, code) {
  const [status, he, en] = BOARD_ERRORS[code];
  return res.status(status).json({ code, message: he, messageHe: he, messageEn: en });
}

// `action` returns nothing (or { ok }) on success, or { code } for a refusal.
function boardRoute(action) {
  return async (req, res) => {
    try {
      const refused = (await action(req))?.code;
      if (refused) return boardError(res, refused);
      res.json(await board.boardFor(req.userId));
    } catch (error) {
      logError('Leaderboard error:', error);
      res.status(500).json({ message: 'שגיאה בטבלה', messageHe: 'שגיאה בטבלה', messageEn: 'The table could not be updated' });
    }
  };
}

const rowId = (req) => (typeof req.body.id === 'string' && /^[0-9a-f]{24}$/.test(req.body.id) ? req.body.id : null);

router.get('/leaderboard', auth, boardRoute(() => board.closeFinishedWeeks()));

router.put('/leaderboard', auth, strictBody(['nickname', 'acceptRules']), boardRoute(async (req) => {
  const nickname = board.cleanNickname(req.body.nickname);
  if (!nickname) return { code: 'INVALID_NICKNAME' };
  await withUserLock(req.userId, () => getProgression(req.userId)); // join needs the document
  return board.join(req.userId, nickname, req.body.acceptRules);
}));

router.delete('/leaderboard', auth, strictBody([]), boardRoute((req) => board.leave(req.userId)));

router.post('/leaderboard/report', auth, strictBody(['id']), boardRoute((req) => {
  const id = rowId(req);
  return id ? board.reportRow(req.userId, id) : { code: 'ROW_NOT_FOUND' };
}));

router.post('/leaderboard/hide', auth, strictBody(['id']), boardRoute(async (req) => {
  const id = rowId(req);
  if (!id) return { code: 'ROW_NOT_FOUND' };
  await board.hideRow(req.userId, id);
}));

router.delete('/leaderboard/hidden', auth, strictBody([]), boardRoute((req) => board.showHidden(req.userId)));

module.exports = router;
