// Progress against the user's previous workout of the same exercise — shown beside the sets
// while training (task 5) and again on the finish screen (task 8a).
//
// What is compared, set by set (the set at the same position in the previous workout):
//   • weight × reps when both sets carry a weight          (40×10 → 42.5×10 = +6%)
//   • reps alone when neither has a weight (body weight)
//   • seconds for a timed exercise (mode 'time')
// A pair that cannot be compared sensibly (one weighted, the other not; a missing or empty
// number) gives null — never a made-up percentage. Results are whole percents.
//
// All functions are pure.

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// [current, previous] numbers to compare, plus which kind of comparison it is; null = not comparable.
function pairOf(cur, prev, mode) {
  if (!cur || !prev) return null;
  if (mode === 'time') {
    const a = num(cur.durationSec);
    const b = num(prev.durationSec);
    return a > 0 && b > 0 ? { kind: 'time', cur: a, prev: b } : null;
  }
  const cr = num(cur.reps);
  const pr = num(prev.reps);
  if (cr <= 0 || pr <= 0) return null;
  const cw = num(cur.weight);
  const pw = num(prev.weight);
  if (cw > 0 && pw > 0) return { kind: 'load', cur: cw * cr, prev: pw * pr };
  if (cw <= 0 && pw <= 0) return { kind: 'reps', cur: cr, prev: pr };
  return null;
}

const pct = (cur, prev) => Math.round((cur / prev - 1) * 100);

// One set against the same-position set of the previous workout.
export function progressPct(currentSet, previousSet, mode = 'reps') {
  const p = pairOf(currentSet, previousSet, mode);
  return p ? pct(p.cur, p.prev) : null;
}

// A whole exercise: the sets done so far, each against the previous workout's set at the same
// position, added together (so a heavy set counts for more than a light one). Sets without a
// partner in the previous workout are left out. Only pairs of the first comparable kind are
// added, so weighted and unweighted sets never mix into one number.
export function exerciseProgressPct(currentSets, previousSets, mode = 'reps', { onlyDone = true } = {}) {
  if (!Array.isArray(currentSets) || !Array.isArray(previousSets)) return null;
  let kind = null;
  let sumCur = 0;
  let sumPrev = 0;
  for (let i = 0; i < currentSets.length; i++) {
    const c = currentSets[i];
    if (onlyDone && !(c && c.done)) continue;
    const p = pairOf(c, previousSets[i], mode);
    if (!p) continue;
    if (kind === null) kind = p.kind;
    if (p.kind !== kind) continue;
    sumCur += p.cur;
    sumPrev += p.prev;
  }
  return kind === null ? null : pct(sumCur, sumPrev);
}

// Whole workout, gym: total volume against the volume of the previous workout of the same day.
// Both must be real (> 0): a first workout of its kind has no previous volume.
export function volumeProgressPct(totalVolume, prevVolume) {
  const a = num(totalVolume);
  const b = num(prevVolume);
  return a > 0 && b > 0 ? pct(a, b) : null;
}

// Whole workout without volume (home): the average of the per-exercise percentages that exist.
export function averagePct(list) {
  const xs = (list || []).filter((n) => Number.isFinite(n));
  if (xs.length === 0) return null;
  return Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
}

// 'up' | 'flat' | 'down' — only for styling; never worded as "progress" when it is not.
export function progressTone(p) {
  if (p === null || p === undefined) return null;
  return p > 0 ? 'up' : p < 0 ? 'down' : 'flat';
}

// The small tag beside a set: "+6%", "−3%", "0%".
export function progressBadge(p) {
  if (p === null || p === undefined) return '';
  if (p > 0) return `+${p}%`;
  if (p < 0) return `−${Math.abs(p)}%`;
  return '0%';
}

// The one-line sentence. Positive: "progress of X%"; negative: neutral wording (it is not
// progress); zero: "no change".
export function progressText(p, isHe) {
  if (p === null || p === undefined) return '';
  if (p > 0) return isHe ? `התקדמות של ${p}% לעומת האימון הקודם` : `Progress of ${p}% vs. your last workout`;
  // The signed number is a left-to-right isolate (U+2066 … U+2069): in a right-to-left sentence a
  // bare "−41%" otherwise renders as "41%−".
  if (p < 0) return isHe ? `⁦−${Math.abs(p)}%⁩ לעומת האימון הקודם` : `⁦−${Math.abs(p)}%⁩ vs. your last workout`;
  return isHe ? 'ללא שינוי לעומת האימון הקודם' : 'No change vs. your last workout';
}
