const mongoose = require('mongoose');

const badgeSchema = new mongoose.Schema({
  id: { type: String, required: true },
  unlockedAt: { type: Date, default: Date.now },
});

const xpEventSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['workout', 'calorie_goal', 'protein_goal', 'streak_day', 'streak_week', 'sleep_goal', 'sleep_great'],
    required: true,
  },
  amount: { type: Number, required: true },
  date: { type: Date, default: Date.now },
});

const progressionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    // Core XP & Level
    totalXP: { type: Number, default: 0 },
    level: { type: Number, default: 1 },

    // Streak tracking
    currentStreak: { type: Number, default: 0 },
    longestStreak: { type: Number, default: 0 },
    lastActivityDate: { type: Date, default: null },
    weekStreaksCompleted: { type: Number, default: 0 },
    initialWeightDelta: { type: Number, default: null },

    // RPG Stats (0–100 scale)
    stats: {
      discipline: { type: Number, default: 10 },
      strength: { type: Number, default: 10 },
      recovery: { type: Number, default: 10 },
    },

    // Badges earned
    badges: [badgeSchema],

    // Recent XP events (keep last 50 for history display)
    xpHistory: [xpEventSchema],

    // Weekly XP table (utils/leaderboard.js). Off until the user joins and picks a nickname; the
    // nickname is the only thing about them that other participants see.
    board: {
      joined: { type: Boolean, default: false },
      nickname: { type: String, default: '', maxlength: 20 },
      joinedAt: { type: Date, default: null },
      // random handle of this row: what another participant sends to report or hide it
      publicId: { type: String, default: '' },
      rulesAcceptedAt: { type: Date, default: null },
      // publicIds this user chose not to see
      hidden: { type: [String], default: [] },
      // nicknames (lower case) taken out after reports: they cannot be used again
      removed: { type: [String], default: [] },
      wasRemoved: { type: Boolean, default: false },
    },

    // Daily tracking flags (reset each day)
    dailyFlags: {
      date: { type: Date, default: null },
      workoutDone: { type: Boolean, default: false },
      calorieGoalMet: { type: Boolean, default: false },
      proteinGoalMet: { type: Boolean, default: false },
      sleepGoalMet: { type: Boolean, default: false },
      // What the calorie-goal streak was before today's award, so deleting the
      // meal that earned it can give the streak back exactly (null = unknown,
      // e.g. an award made before these fields existed).
      calorieStreakBefore: { type: Number, default: null },
      lastCalorieGoalDateBefore: { type: Date, default: null },
    },

    // Lifetime workout count — a dedicated counter (like totalSleepLogs)
    // rather than counting xpHistory entries, since xpHistory is capped to
    // the last 50 events across ALL types and would silently evict old
    // workout entries for any active user, breaking workout_* badges.
    totalWorkouts: { type: Number, default: 0 },
    // Whether the user has EVER hit their calorie/protein goal — dedicated
    // flags (not derived from the capped xpHistory) so the "first time"
    // badges stay earned even after the qualifying event ages out of history.
    everHitCalorieGoal: { type: Boolean, default: false },
    everHitProteinGoal: { type: Boolean, default: false },

    // Sleep tracking stats
    sleepStreak: { type: Number, default: 0 },
    totalSleepLogs: { type: Number, default: 0 },
    // Last calendar day (user-local midnight) a qualifying night was logged —
    // lets sleepStreak require *consecutive* days instead of just counting
    // qualifying nights regardless of gaps.
    lastSleepGoalDate: { type: Date, default: null },

    // Calorie-goal streak (consecutive days the calorie target was hit —
    // separate from currentStreak, which is general app-activity days)
    calorieStreak: { type: Number, default: 0 },
    lastCalorieGoalDate: { type: Date, default: null },
  },
  { timestamps: true }
);

progressionSchema.index({ 'board.joined': 1 });

module.exports = mongoose.model('Progression', progressionSchema);
