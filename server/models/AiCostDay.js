// What the photo scans cost, added up per day and per model. No userId on purpose: it is the owner's
// bookkeeping, holds nothing about a person, and must survive a user deleting their account, so it is
// not part of USER_DATA_MODELS. Written by utils/photoScan.js, read by the admin report.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  day: { type: String, required: true },   // 'YYYY-MM-DD', UTC
  model: { type: String, required: true },
  scans: { type: Number, default: 0 },     // answered with a food estimate
  notFood: { type: Number, default: 0 },   // answered "this is not food": still paid for
  refused: { type: Number, default: 0 },   // the model refused: still paid for
  failed: { type: Number, default: 0 },    // the answer could not be used: paid for when tokens came back
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  costNano: { type: Number, default: 0 },  // nano-dollars, see utils/aiCost.js
});
schema.index({ day: 1, model: 1 }, { unique: true });

module.exports = mongoose.model('AiCostDay', schema);
