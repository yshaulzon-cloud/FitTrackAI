const mongoose = require('mongoose');

// XP gathered in one week (Sunday to Saturday, Israel time), for the opt-in weekly table
// (utils/leaderboard.js). Counted for everyone so that joining in the middle of a week is fair;
// shown only for people who joined. Old weeks remove themselves after 90 days.
const weeklyXpSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  week: { type: String, required: true }, // the week's Sunday, YYYY-MM-DD
  xp: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 90 },
});

weeklyXpSchema.index({ userId: 1, week: 1 }, { unique: true });
weeklyXpSchema.index({ week: 1, xp: -1 });

module.exports = mongoose.model('WeeklyXP', weeklyXpSchema);
