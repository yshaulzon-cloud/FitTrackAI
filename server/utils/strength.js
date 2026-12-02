// Strength helpers shared by the training-program engine, the block review and
// the progress charts. Pure functions, no I/O.
//
// e1RM (estimated one-rep max) uses the Epley formula, w × (1 + r/30), and only
// for sets of up to 12 reps (product default D4 in docs/training-progression.md):
// above that the estimate drifts too far, so callers compare the reps at the
// top weight instead.

const EPLEY_MAX_REPS = 12;

// Sets that really happened: marked done with at least one rep (time-based sets
// and empty rows are left out).
function doneSets(setLog) {
  return (Array.isArray(setLog) ? setLog : []).filter(
    (s) => s && s.done && Number.isFinite(s.reps) && s.reps > 0
  );
}

const round1 = (n) => Math.round(n * 10) / 10;

// Estimated 1RM of one set, or null (no load, no reps, or more than 12 reps).
function e1rm(weight, reps) {
  if (!(weight > 0) || !(reps > 0) || reps > EPLEY_MAX_REPS) return null;
  return round1(weight * (1 + reps / 30));
}

// The heaviest set (ties: the one with more reps) among sets that already passed
// doneSets(). → { weight, reps } or null when nothing was lifted with a load.
function topSet(sets) {
  let best = null;
  for (const s of sets || []) {
    if (!(s.weight > 0) || !(s.reps > 0)) continue;
    if (!best || s.weight > best.weight || (s.weight === best.weight && s.reps > best.reps)) {
      best = { weight: s.weight, reps: s.reps };
    }
  }
  return best;
}

// Best e1RM over a session's sets (only sets of ≤12 reps count), or null.
function bestE1rm(sets) {
  let best = null;
  for (const s of sets || []) {
    const v = e1rm(s.weight, s.reps);
    if (v !== null && (best === null || v > best)) best = v;
  }
  return best;
}

module.exports = { EPLEY_MAX_REPS, doneSets, e1rm, topSet, bestE1rm };
