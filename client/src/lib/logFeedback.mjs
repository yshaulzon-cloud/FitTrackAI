// What the app says right after a meal is logged, in at most two short lines: what was added and
// its calories, and — only when something was left out or guessed — what. And, after a delete, how
// much of today's target is left. Pure (no React) so the wording and the edge cases can be tested.
// The numbers come from the server (`target`, `remaining` in the POST /nutrition/log and
// DELETE /nutrition/meal responses); nothing is recomputed here.

const r = (n) => Math.round(Number(n) || 0);

// "נשארו 640 קק״ל, 48 ג׳ חלבון להיום" · over the target · null when no target is known.
// `fmtEnergy` (optional): kcal → text with its unit (UnitsContext `u.energy`); without it the numbers stay kcal.
export function remainingLine(result, isHe, fmtEnergy) {
  const E = (n) => (typeof fmtEnergy === 'function' ? fmtEnergy(n) : (isHe ? `${n} קק״ל` : `${n} kcal`));
  const rem = result && result.remaining;
  const tgt = result && result.target;
  if (!rem || !tgt || !(Number(tgt.calories) > 0)) return null;
  const kcal = r(rem.calories);
  const prot = r(rem.protein);
  if (kcal >= 0) {
    if (prot > 0) return isHe ? `נשארו ${E(kcal)}, ${prot} ג׳ חלבון להיום` : `${E(kcal)} and ${prot} g protein left today`;
    return isHe ? `נשארו ${E(kcal)} להיום · יעד החלבון הושג` : `${E(kcal)} left today · protein target reached`;
  }
  if (prot > 0) return isHe ? `עברת את יעד היום ב-${E(-kcal)} · חסרים עוד ${prot} ג׳ חלבון` : `${E(-kcal)} over today's target · ${prot} g protein still to go`;
  return isHe ? `עברת את יעד היום ב-${E(-kcal)}` : `${E(-kcal)} over today's target`;
}

// Both lines have to fit a 360 px phone, so a long name is cut and a long list ends in "+N".
const NAME_MAX = 22;

const shortName = (text) => {
  const s = String(text || '').trim().replace(/\s+/g, ' ');
  return s.length > NAME_MAX ? `${s.slice(0, NAME_MAX - 1).trimEnd()}…` : s;
};

const shortList = (words, max) => (words.length > max
  ? `${words.slice(0, max).join(', ')} +${words.length - max}`
  : words.join(', '));

// The second line: what was not counted, what amount was guessed (none written, or a bare number read as
// grams), and which word was spelled differently — the two most important of the three, most important first.
function noteLine(meal, isHe) {
  const items = Array.isArray(meal.items) ? meal.items.filter(Boolean) : [];
  const nameOf = (i) => (isHe ? (i.nameHe || i.name) : i.name);
  const unmatched = Array.isArray(meal.unmatched) ? meal.unmatched.filter(Boolean) : [];
  const guessed = items.filter((i) => i.quantityAssumed || i.basis === 'grams-implied')
    .map((i) => `${nameOf(i)} ${r(i.grams)} ${isHe ? 'ג׳' : 'g'}`);
  const fuzzy = items.filter((i) => i.fuzzy && i.written).map(nameOf);

  const kinds = [
    unmatched.length && { words: unmatched, long: isHe ? 'לא נספר' : 'Not counted', short: isHe ? 'לא נספר' : 'Not counted' },
    guessed.length && { words: guessed, long: isHe ? 'כמות משוערת' : 'Amount assumed', short: isHe ? 'משוער' : 'Assumed' },
    fuzzy.length && { words: fuzzy, long: isHe ? 'נקרא' : 'Read as', short: isHe ? 'נקרא' : 'Read as' },
  ].filter(Boolean).slice(0, 2);
  if (!kinds.length) return null;
  const alone = kinds.length === 1;
  return kinds.map((k) => `${alone ? k.long : k.short}: ${shortList(k.words, alone ? 2 : 1)}`).join(' · ');
}

// → { text, hasNotes }. `text` is one line, or two joined with \n. `hasNotes` lets the screen draw it as a warning.
export function describeLogResult(result, isHe, fmtEnergy) {
  const E = (n) => (typeof fmtEnergy === 'function' ? fmtEnergy(n) : (isHe ? `${n} קק״ל` : `${n} kcal`));
  const m = (result && result.meal) || {};
  const head = `${isHe ? 'נוסף' : 'Added'}: ${shortName(m.description)} · ${E(r(m.calories))}`;
  const note = noteLine(m, isHe);
  return { text: note ? `${head}\n${note}` : head, hasNotes: !!note };
}

// What to send back to POST /nutrition/log so a meal is saved EXACTLY as it was —
// for "log it again" chips and for undoing a delete. Re-sending only the description
// would make the server read it again, and the result can differ (a hand-typed meal
// would not be found at all; an old one could change when the food database does).
export function restoreValuesOf(meal) {
  const m = meal || {};
  return {
    calories: Number(m.calories) || 0,
    protein: Number(m.protein) || 0,
    carbs: Number(m.carbs) || 0,
    fat: Number(m.fat) || 0,
    fiber: Number(m.fiber) || 0,
    englishName: m.englishName || null,
    source: m.source || 'database',
  };
}
