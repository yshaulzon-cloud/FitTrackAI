// Live workout: a weight chosen for one set carries on to the sets after it.
//
// Changing the weight of set `idx` (through the stepper) also sets it on every LATER set of the
// same exercise that is not done yet, so the user types it once instead of once per set. Sets
// before `idx` and sets already ticked keep their numbers. Only the weight travels — reps stay
// each set's own. Dropping the weight on a later set (set 3 lighter) carries on the same way.
//
// Pure: returns a new array and never touches the one it was given.

export function propagateWeight(sets, idx, weight) {
  if (!Array.isArray(sets) || !Number.isInteger(idx) || idx < 0 || idx >= sets.length) return sets;
  return sets.map((s, j) => {
    if (j === idx) return { ...s, weight };
    if (j > idx && !s.done) return { ...s, weight };
    return s;
  });
}
