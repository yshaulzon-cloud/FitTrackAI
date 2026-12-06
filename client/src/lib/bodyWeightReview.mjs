// The body-weight lines of the block review card (BlockReviewCard.jsx).
// review.bodyWeight comes from server/utils/blockReview.js:
//   { start, end, change, weeklyTarget, weeks }
// where weeklyTarget is calculateWeeklyWeightTarget's object
//   { direction: 'loss' | 'gain' | 'stable', min, max } (or null).
// Real readings only (models/WeighIn.js); nothing here projects or promises.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const MINUS = '−';

// Below two weeks between the first and last weigh-in, a "per week" average is
// mostly day-to-day fluctuation (water, food), so the card leaves it out.
export const MIN_WEEKS_FOR_AVERAGE = 2;

// `scale` = shown units per kg (1 for kg, 2.2046 for pounds). Pounds are shown to one decimal, kg to two.
function fmt(n, sign, scale = 1) {
  const f = scale === 1 ? 100 : 10;
  const r = Math.round(Math.abs(n) * scale * f) / f;
  if (r === 0) return '0';
  return (sign < 0 ? MINUS : sign > 0 ? '+' : '') + r;
}

// → signed kg per week (rounded to 0.01) or null when the span is too short.
export function weeklyAverage(bw) {
  if (!bw || !isNum(bw.weeks) || bw.weeks < MIN_WEEKS_FOR_AVERAGE) return null;
  const change = isNum(bw.change) ? bw.change : (isNum(bw.start) && isNum(bw.end) ? bw.end - bw.start : null);
  if (change == null) return null;
  return Math.round((change / bw.weeks) * 100) / 100;
}

export function formatSignedKg(n, scale = 1) {
  if (!isNum(n)) return '';
  const sign = Math.sign(Math.round(n * scale * (scale === 1 ? 100 : 10)));
  return fmt(n, sign, scale);
}

// The weekly target range, LTR text: "−0.4 – −0.8", "+0.09 – +0.18", "±0.5".
export function weeklyTargetText(target, scale = 1) {
  if (!target || typeof target !== 'object' || !isNum(target.min) || !isNum(target.max)) return '';
  if (target.direction === 'stable') return `±${fmt(target.max, 0, scale)}`;
  const sign = target.direction === 'loss' ? -1 : target.direction === 'gain' ? 1 : 0;
  if (!sign) return '';
  return `${fmt(target.min, sign, scale)} – ${fmt(target.max, sign, scale)}`;
}
