// Exercise names are stored as "עברית (English)". That whole string is the key of the history, the
// videos and the cues, so it is never changed; these helpers only decide what the screen shows:
// the Hebrew part in Hebrew, the English part in every other language.

// the three plan lines the server writes in Hebrew only
const HEBREW_ONLY = {
  'הליכה מהירה / אופניים': 'Brisk walk / cycling',
  'אימון Full Body קל או אירובי בינוני': 'Light full-body or moderate cardio',
  '10,000 צעדים': '10,000 steps',
};

export function englishName(name) {
  const s = String(name ?? '');
  const m = s.match(/\(([^)]+)\)/);
  return m ? m[1] : (HEBREW_ONLY[s] || s);
}

// A name without a Hebrew part stays as it is.
export function hebrewName(name) {
  const s = String(name ?? '');
  const h = s.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return h || s;
}

export function exerciseName(name, isHe) {
  return isHe ? hebrewName(name) : englishName(name);
}

// Plan targets such as "45-60 שניות", "30-45 דקות" and "לאורך היום" are stored with a Hebrew unit: every other
// language reads the unit from its catalog. Plain numbers ("8-12") stay as they are.
export function repsText(reps, isHe, tr) {
  const s = String(reps ?? '');
  if (isHe) return s;
  if (s === 'לאורך היום') return tr('workoutPlan.allDay');
  const sec = s.match(/^([\d\s–-]+?)\s*שניות$/);
  if (sec) return tr('workoutSession.seconds', { sec: sec[1] });
  return s.replace(/\s*דקות$/, ` ${tr('common.minutes')}`);
}
