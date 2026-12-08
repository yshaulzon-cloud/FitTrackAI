// What the app says right after a meal is logged, in at most two short lines: what was added and
// its calories, and — only when something was left out or guessed — what. And, after a delete, how
// much of today's target is left. Pure (no React) so the wording and the edge cases can be tested.
// The numbers come from the server (`target`, `remaining` in the POST /nutrition/log and
// DELETE /nutrition/meal responses); nothing is recomputed here.

const r = (n) => Math.round(Number(n) || 0);

// "640 kcal and 48 g protein left today" · over the target · null when no target is known.
// `loc` = { tr, isHe }. `fmtEnergy` (optional): kcal → text with its unit (UnitsContext `u.energy`); without it the numbers stay kcal.
export function remainingLine(result, loc, fmtEnergy) {
  const { tr } = loc;
  const E = (n) => (typeof fmtEnergy === 'function' ? fmtEnergy(n) : `${n} ${tr('common.kcalShort')}`);
  const rem = result && result.remaining;
  const tgt = result && result.target;
  if (!rem || !tgt || !(Number(tgt.calories) > 0)) return null;
  const kcal = r(rem.calories);
  const protein = r(rem.protein);
  if (kcal >= 0) {
    if (protein > 0) return tr('logNote.leftWithProtein', { energy: E(kcal), protein });
    return tr('logNote.leftProteinDone', { energy: E(kcal) });
  }
  if (protein > 0) return tr('logNote.overWithProtein', { energy: E(-kcal), protein });
  return tr('logNote.over', { energy: E(-kcal) });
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
function noteLine(meal, { tr, isHe }) {
  const items = Array.isArray(meal.items) ? meal.items.filter(Boolean) : [];
  const nameOf = (i) => (isHe ? (i.nameHe || i.name) : i.name); // the server names a food in Hebrew and English
  const unmatched = Array.isArray(meal.unmatched) ? meal.unmatched.filter(Boolean) : [];
  const guessed = items.filter((i) => i.quantityAssumed || i.basis === 'grams-implied')
    .map((i) => `${nameOf(i)} ${r(i.grams)} ${tr('common.g')}`);
  const fuzzy = items.filter((i) => i.fuzzy && i.written).map(nameOf);

  const kinds = [
    unmatched.length && { words: unmatched, long: tr('logNote.notCounted'), short: tr('logNote.notCounted') },
    guessed.length && { words: guessed, long: tr('logNote.assumedLong'), short: tr('logNote.assumedShort') },
    fuzzy.length && { words: fuzzy, long: tr('logNote.readAs'), short: tr('logNote.readAs') },
  ].filter(Boolean).slice(0, 2);
  if (!kinds.length) return null;
  const alone = kinds.length === 1;
  return kinds.map((k) => `${alone ? k.long : k.short}: ${shortList(k.words, alone ? 2 : 1)}`).join(' · ');
}

// → { text, hasNotes }. `text` is one line, or two joined with \n. `hasNotes` lets the screen draw it as a warning.
export function describeLogResult(result, loc, fmtEnergy) {
  const { tr } = loc;
  const E = (n) => (typeof fmtEnergy === 'function' ? fmtEnergy(n) : `${n} ${tr('common.kcalShort')}`);
  const m = (result && result.meal) || {};
  const head = `${tr('logNote.added')}: ${shortName(m.description)} · ${E(r(m.calories))}`;
  const note = noteLine(m, loc);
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
