// What last night's sleep should (and should not) change. Pure and
// deterministic: same inputs in → same advice out. The evidence behind every
// threshold is in docs/sleep-research.md — nothing here is invented.
//
// Inputs
//   hours          tonight-before's sleep, logged TODAY (null/undefined = not logged)
//   range          { min, max } for the user's age, from the server's getSleepRecommendation
//   isTrainingDay  true when the user is about to train, false on a rest day / not training
//   previousHours  the night before that, if it was logged (for "two nights in a row")
//
// Output
//   { level: 'none' | 'note' | 'adjust',
//     short:  last night was a "short night" (≤ 6 h),
//     ease:   when the user approves, load suggestions drop one weight step,
//     reason: { code, hours, min, max, previousHours, consecutive }  (machine-readable) }
// adviceText(advice, tr) words it in the user's language (null when level is 'none').
//
// Levels:  none   → say nothing        note → a quiet sentence, no behaviour change
//          adjust → a card the user approves or skips; only 'adjust' can change anything

// Craven et al. 2022 (Sports Med) define "sleep loss" as ≤ 6 h in 24 h; below this
// the meta-analysis finds lower performance on average, above it there is no
// evidence worth acting on.
export const SHORT_NIGHT_MAX_HOURS = 6;

const DEFAULT_RANGE = { min: 7, max: 9 };

const valid = (h) => typeof h === 'number' && Number.isFinite(h) && h > 0 && h <= 24;
const fmt = (h) => (Number.isInteger(h) ? String(h) : String(Math.round(h * 10) / 10));

export function sleepAdvice({ hours, range, isTrainingDay = false, previousHours = null } = {}) {
  const r = range && Number.isFinite(range.min) && Number.isFinite(range.max) ? range : DEFAULT_RANGE;
  const base = { level: 'none', short: false, ease: false };

  // No log today → nothing to go on. No guessing from older nights.
  if (!valid(hours)) return { ...base, reason: { code: 'no_log', hours: null, min: r.min, max: r.max, previousHours: null, consecutive: false } };

  const short = hours <= SHORT_NIGHT_MAX_HOURS;
  const consecutive = short && valid(previousHours) && previousHours <= SHORT_NIGHT_MAX_HOURS;
  const prev = valid(previousHours) ? previousHours : null;
  const reason = (code) => ({ code, hours, min: r.min, max: r.max, previousHours: prev, consecutive });

  if (short && isTrainingDay) {
    return { level: 'adjust', short: true, ease: true, reason: reason(consecutive ? 'short_consecutive_training' : 'short_training') };
  }
  if (short) return { level: 'note', short: true, ease: false, reason: reason('short_rest') };
  if (hours < r.min) return { level: 'note', short: false, ease: false, reason: reason('below_range') };
  return { ...base, reason: reason('in_range') };
}

// The advice as one sentence in the user's language.
export function adviceText(advice, tr) {
  if (!advice || advice.level === 'none') return null;
  const { code, hours, min, max, previousHours } = advice.reason;
  const h = fmt(hours);
  switch (code) {
    case 'short_consecutive_training': return tr('sleepAdvice.secondShortNight', { prev: fmt(previousHours), hours: h });
    case 'short_training': return tr('sleepAdvice.shortTraining', { hours: h });
    case 'short_rest': return tr('sleepAdvice.shortRest', { hours: h, min, max });
    case 'below_range': return tr('sleepAdvice.belowRange', { hours: h, min, max });
    default: return null;
  }
}

// The night before today's log, from /sleep/history (newest first). Entries are
// stored at the user's local midnight, so "the day before" is ~24 h earlier;
// rounding absorbs the 23/25-hour days around a clock change.
export function previousNightHours(sleep, history) {
  if (!sleep?.date || !Array.isArray(history)) return null;
  const t = new Date(sleep.date).getTime();
  if (!Number.isFinite(t)) return null;
  const prev = history.find((e) => Math.round((t - new Date(e?.date).getTime()) / 86400000) === 1);
  return prev && valid(prev.hours) ? prev.hours : null;
}

// A short night is the only thing the nutrition tab mentions. It never touches
// the calorie target: sleep does not change energy expenditure
// (Al Khatib 2017), it changes how much people tend to eat.
// `fmtEnergy` (optional, kcal → text with unit) writes the 385 in the person's energy unit.
export function nutritionNote(advice, tr, fmtEnergy) {
  if (!advice || !advice.short) return null;
  const energy = typeof fmtEnergy === 'function' ? fmtEnergy(385) : `385 ${tr('common.kcalShort')}`;
  return tr('sleepAdvice.nutrition', { hours: fmt(advice.reason.hours), energy });
}

// ── The user's answer ("approve" / "skip"), kept for one calendar day ────────
const CHOICE_KEY = 'areto:sleepAdvice:choice';

// Local calendar day, YYYY-MM-DD.
export function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// → 'accepted' | 'skipped' | null. Re-logging a different number of hours
// invalidates an earlier answer: it was an answer to different sleep.
export function getChoice(hours, day = dayKey(), storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(CHOICE_KEY) || 'null');
    if (!saved || saved.day !== day || saved.hours !== hours) return null;
    return saved.choice === 'accepted' || saved.choice === 'skipped' ? saved.choice : null;
  } catch { return null; }
}

export function setChoice(choice, hours, day = dayKey(), storage = globalThis.localStorage) {
  try {
    if (choice === 'accepted' || choice === 'skipped') storage.setItem(CHOICE_KEY, JSON.stringify({ day, hours, choice }));
    else storage.removeItem(CHOICE_KEY);
  } catch { /* ignore */ }
}

// The one question the workout screens ask: is the lighter start in effect?
export const easeActive = (advice, choice) => !!advice?.ease && choice === 'accepted';
