const mongoose = require('mongoose');

// A report on a nickname in the weekly XP table. `userId` is the person who reported (so account
// deletion finds it); `targetId` is the person whose nickname it is. One report per reporter and
// nickname. Reports expire after 180 days.
const boardReportSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  nickname: { type: String, required: true, maxlength: 20 },
  open: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now, expires: 180 * 24 * 60 * 60 },
});

boardReportSchema.index({ userId: 1, targetId: 1, nickname: 1 }, { unique: true });
boardReportSchema.index({ targetId: 1, nickname: 1 });
boardReportSchema.index({ open: 1, createdAt: -1 });

module.exports = mongoose.model('BoardReport', boardReportSchema);
