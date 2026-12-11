const mongoose = require('mongoose');

// One person in one private league. The nickname others see is the one on Progression.board.
const leagueMemberSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  leagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'League', required: true },
  joinedAt: { type: Date, default: Date.now },
});

leagueMemberSchema.index({ userId: 1, leagueId: 1 }, { unique: true });
leagueMemberSchema.index({ leagueId: 1, joinedAt: 1 });

module.exports = mongoose.model('LeagueMember', leagueMemberSchema);
