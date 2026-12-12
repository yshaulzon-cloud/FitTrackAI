// One payment of a Premium subscription (the first one and every renewal), for the admin report only.
// No userId on purpose: a payment is the owner's bookkeeping, it survives a deleted account, and the
// order id Google gives it is what makes recording it twice harmless. Google Play Console's earnings
// report is the exact record; this one is the estimate the app can show by itself.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  orderId: { type: String, required: true, unique: true },
  plan: { type: String, required: true },     // base plan id: 'monthly' | 'yearly'
  chargedAt: { type: Date, required: true },  // when the paid period began
  currency: { type: String },                 // as Google states the price; absent when it does not
  priceMicros: { type: Number },              // price in millionths of the currency, as charged
});
schema.index({ chargedAt: 1 });

module.exports = mongoose.model('PremiumOrder', schema);
