// Dated weigh-ins (models/WeighIn.js). Pure helpers + the two small DB calls.
//
// shouldRecordWeighIn(before, after)
//   PUT /user/profile receives `weight` on every save of the body screen, also
//   when only the goal or height changed, so the old value is re-sent. Recording
//   that as a new dated reading would claim the user weighed themselves today.
//   Only a real change (≥ 0.05 kg) is recorded. Onboarding always records.
//
// pickBlockWeighIns(all, from, to, { tz, lookbackDays })
//   The readings the block review uses: every reading from the local day of
//   `from` (the block's first workout) up to `to` (its last), plus the latest
//   reading before that day (at most lookbackDays earlier) as the starting
//   weight, since people usually update their weight on the weekly prompt, not
//   on the day the block starts. → [{ date, weight }] sorted by date.

const { startOfUserDay } = require('./dates');
const { logError } = require('./securityLog');

const DAY_MS = 86400000;
const LOOKBACK_DAYS = 14;

function validWeight(w) {
  const n = Number(w);
  return Number.isFinite(n) && n >= 30 && n <= 300 ? n : null;
}

function shouldRecordWeighIn(before, after) {
  const a = validWeight(after);
  if (a == null) return false;
  const b = validWeight(before);
  if (b == null) return true;
  return Math.abs(a - b) >= 0.05;
}

function time(d) {
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? t : NaN;
}

function pickBlockWeighIns(all, from, to, { tz, lookbackDays = LOOKBACK_DAYS } = {}) {
  const end = time(to);
  if (!Number.isFinite(time(from)) || !Number.isFinite(end)) return [];
  const firstDay = startOfUserDay(tz, new Date(from)).getTime();
  const rows = (Array.isArray(all) ? all : [])
    .map((x) => ({ t: time(x && (x.day || x.date)), weight: validWeight(x && x.weight) }))
    .filter((x) => x.weight != null && Number.isFinite(x.t))
    .sort((a, b) => a.t - b.t);
  const inside = rows.filter((x) => x.t >= firstDay && x.t <= end);
  const before = rows.filter((x) => x.t < firstDay && x.t >= firstDay - lookbackDays * DAY_MS);
  const out = before.length ? [before[before.length - 1], ...inside] : inside;
  return out.map((x) => ({ date: new Date(x.t).toISOString(), weight: x.weight }));
}

// Upsert today's reading (local day of `tz`). Never throws: a failed history
// write must not fail the profile save that triggered it.
async function recordWeighIn(WeighIn, { userId, weight, tz, source = 'profile', now = new Date() }) {
  const w = validWeight(weight);
  if (!userId || w == null) return false;
  try {
    const day = startOfUserDay(tz, now);
    await WeighIn.updateOne(
      { userId, day },
      { $set: { weight: w, source }, $setOnInsert: { userId, day } },
      { upsert: true }
    );
    return true;
  } catch (err) {
    logError('WeighIn write error:', err);
    return false;
  }
}

// Readings for a block (see pickBlockWeighIns).
async function weighInsForBlock(WeighIn, userId, from, to, tz) {
  if (!from || !to) return [];
  const lo = new Date(time(from) - (LOOKBACK_DAYS + 1) * DAY_MS);
  const rows = await WeighIn.find({ userId, day: { $gte: lo, $lte: new Date(to) } }, 'day weight').sort({ day: 1 }).lean();
  return pickBlockWeighIns(rows, from, to, { tz });
}

module.exports = { shouldRecordWeighIn, pickBlockWeighIns, recordWeighIn, weighInsForBlock, LOOKBACK_DAYS };
