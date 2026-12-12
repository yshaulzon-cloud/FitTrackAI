// The owner's monthly numbers for Premium: what the AI scans cost, what the subscriptions brought in,
// and what is left. The AI cost is exact arithmetic on the token counts (utils/aiCost.js). The income is an
// ESTIMATE from the payments the app has seen (models/PremiumOrder.js): Google Play Console → Reports →
// Earnings is the exact record, with refunds, tax and currency conversion.
const AiCostDay = require('../models/AiCostDay');
const PremiumOrder = require('../models/PremiumOrder');
const User = require('../models/User');
const { PLANS, GOOGLE_FEE } = require('./premiumPlans');

const round2 = (n) => Math.round(n * 100) / 100;
const usdIls = () => {
  const n = Number(process.env.USD_ILS);
  return Number.isFinite(n) && n > 0 ? n : 3.5;
};

// 'YYYY-MM' → { from: 'YYYY-MM-01', to: 'YYYY-MM-31' (as day strings), start, end (Dates, UTC) } or null.
function monthRange(month) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month || '');
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return { from: `${month}-01`, to: `${month}-31`, start: new Date(Date.UTC(y, mo - 1, 1)), end: new Date(Date.UTC(y, mo, 1)) };
}

// Pure: the day rows and payment rows of one month → the report. `activeByPlan` = subscribers right now.
function summarize({ month, days, orders, activeByPlan = {}, fx = usdIls() }) {
  const ai = { scans: 0, notFood: 0, refused: 0, failed: 0, inputTokens: 0, outputTokens: 0, costNano: 0 };
  for (const d of days) for (const k of Object.keys(ai)) ai[k] += d[k] || 0;
  const aiUsd = ai.costNano / 1e9;
  const aiIls = aiUsd * fx;

  const byPlan = {};
  let grossIls = 0;
  let unconverted = 0; // payments in a currency other than shekels: counted, but not added to the total
  for (const o of orders) {
    const slot = (byPlan[o.plan] ||= { payments: 0, grossIls: 0 });
    slot.payments += 1;
    let price = null;
    if (o.currency === 'ILS' && o.priceMicros) price = o.priceMicros / 1e6;
    else if (!o.currency) price = PLANS[o.plan]?.listPriceIls ?? null; // Google did not state it: the list price
    if (price === null) { unconverted += 1; continue; }
    slot.grossIls += price;
    grossIls += price;
  }
  const afterGoogleIls = grossIls * (1 - GOOGLE_FEE);

  return {
    month,
    ai: {
      scans: ai.scans, notFood: ai.notFood, refused: ai.refused, failed: ai.failed,
      calls: ai.scans + ai.notFood + ai.refused + ai.failed,
      inputTokens: ai.inputTokens, outputTokens: ai.outputTokens,
      costUsd: Math.round(aiUsd * 1e4) / 1e4,
      costIls: round2(aiIls),
      byDay: days.map((d) => ({ day: d.day, calls: (d.scans || 0) + (d.notFood || 0) + (d.refused || 0) + (d.failed || 0), costUsd: Math.round(((d.costNano || 0) / 1e9) * 1e4) / 1e4 })),
    },
    income: {
      payments: orders.length,
      byPlan: Object.fromEntries(Object.entries(byPlan).map(([p, v]) => [p, { payments: v.payments, grossIls: round2(v.grossIls) }])),
      grossIls: round2(grossIls),
      googleFeeIls: round2(grossIls * GOOGLE_FEE),
      afterGoogleIls: round2(afterGoogleIls),
      unconvertedPayments: unconverted,
    },
    netIls: round2(afterGoogleIls - aiIls), // before VAT and income tax
    subscribersNow: activeByPlan,
    assumptions: {
      usdIls: fx,
      googleFee: GOOGLE_FEE,
      note: 'AI cost is computed from token counts. Income is an estimate from payments the app saw; Google Play Console → Reports → Earnings is exact. VAT and income tax are not deducted.',
    },
  };
}

async function monthReport(month, { now = new Date() } = {}) {
  const range = monthRange(month);
  if (!range) return null;
  const [days, orders, active] = await Promise.all([
    AiCostDay.find({ day: { $gte: range.from, $lte: range.to } }).sort({ day: 1 }).lean(),
    PremiumOrder.find({ chargedAt: { $gte: range.start, $lt: range.end } }).lean(),
    User.aggregate([
      { $match: { 'premium.expiresAt': { $gt: now } } },
      { $group: { _id: '$premium.plan', n: { $sum: 1 } } },
    ]),
  ]);
  const activeByPlan = Object.fromEntries(active.map((a) => [a._id || 'unknown', a.n]));
  return summarize({ month, days, orders, activeByPlan });
}

module.exports = { monthRange, summarize, monthReport };
