// The Premium subscription: one Google Play product with two base plans. No prices are charged from
// here: Google Play is the only place a price is set. `listPriceIls` is only what the admin report
// assumes when Google does not state the price of an order.
const PREMIUM_PRODUCT_ID = 'premium';

const PLANS = {
  monthly: { basePlanId: 'monthly', months: 1, listPriceIls: 19.9, scansPerMonth: 300 },
  yearly: { basePlanId: 'yearly', months: 12, listPriceIls: 199, scansPerMonth: 150 },
};

// Scans without a subscription, per calendar month (UTC), and the app's own cap per minute.
const FREE_SCANS_PER_MONTH = 3;
const SCANS_PER_MINUTE = 6;

// Google Play keeps 15% of every subscription payment.
const GOOGLE_FEE = 0.15;

// A plan name we do not know (a plan added in Play Console and not here yet) gets the stricter limits.
const planOf = (basePlanId) => PLANS[basePlanId] || PLANS.yearly;

module.exports = { PREMIUM_PRODUCT_ID, PLANS, FREE_SCANS_PER_MONTH, SCANS_PER_MINUTE, GOOGLE_FEE, planOf };
