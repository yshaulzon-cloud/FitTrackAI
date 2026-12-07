const mongoose = require('mongoose');

// "This week of the table has been closed" (utils/leaderboard.js). No personal data: who won is only
// the badge on the winner's own Progression document, so deleting an account leaves nothing here.
const boardWeekSchema = new mongoose.Schema({
  _id: { type: String }, // the week's Sunday, YYYY-MM-DD
  closedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('BoardWeek', boardWeekSchema);
