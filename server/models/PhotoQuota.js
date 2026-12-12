// How many photo scans a person has used in a calendar month (UTC). One document per person per month,
// so a month's counter simply starts again from zero. Carries a userId, so it is in USER_DATA_MODELS and
// goes with "delete my account".
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  month: { type: String, required: true }, // 'YYYY-MM'
  used: { type: Number, default: 0, min: 0 },
});
schema.index({ userId: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('PhotoQuota', schema);
