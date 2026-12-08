// The "you've reached your workout goal" sheet: what it says, and the user's
// "don't suggest changing my goal again". Pure and unit-tested; the sheet
// itself is components/GoalReachedSheet.jsx.

export const MAX_GOAL = 7; // Settings offers 1–7 workouts a week

// ── "don't suggest it again" — this device only, one key per user ────
const OFF_KEY = 'areto:goalSuggestion:off:';

// Storage that cannot be read or written just means the suggestion is shown.
// Without a user id nothing is read or written: a shared key would hand one
// user's choice to the next one on this device.
export function isSuggestionOff(userId, storage) {
  if (!userId) return false;
  try { return (storage || globalThis.localStorage).getItem(OFF_KEY + userId) === '1'; } catch { return false; }
}

export function setSuggestionOff(userId, storage) {
  if (!userId) return;
  try { (storage || globalThis.localStorage).setItem(OFF_KEY + userId, '1'); } catch { /* ignore */ }
}

// ── the sheet's content ──────────────────────────────────────────────
// known: the app's own count agrees the cycle is full. It can be false only when
// a save was refused and the history on screen is still older than the server's,
// and then no numbers are shown rather than wrong ones.
function countLine({ done, goal, known, tr }) {
  if (!known) return tr('goalSheet.alreadyComplete');
  // the goal was lowered during the cycle
  if (done > goal) return tr('goalSheet.overGoal', { done, goal: goal === 1 ? tr('goalSheet.oneWorkout') : goal });
  if (goal === 1) return tr('goalSheet.oneOfOne');
  return tr('goalSheet.doneOfGoal', { done, goal });
}

// Lines that are null are not shown. With the suggestion switched off nothing
// mentions changing the goal: title, count (+ "not saved") and Close only.
export function goalSheetContent({ done, goal, known = true, loggedToday = false, saveFailed = false, suggestionOff = false, tr }) {
  const atMax = goal >= MAX_GOAL;
  const offer = !suggestionOff && !atMax;
  return {
    title: tr('goalSheet.title'),
    notSaved: saveFailed ? tr('goalSheet.notSaved') : null,
    count: countLine({ done, goal, known, tr }),
    suggestion: offer ? tr('goalSheet.suggestion') : null,
    // One workout per calendar day: a higher goal does not open a second one today.
    tomorrow: offer && loggedToday ? tr('goalSheet.tomorrow') : null,
    maximum: !suggestionOff && atMax ? tr('goalSheet.maximum', { max: MAX_GOAL }) : null,
    offerSettings: offer,
    settingsLabel: tr('goalSheet.toSettings'),
    dontSuggestLabel: tr('goalSheet.dontSuggest'),
    closeLabel: tr('t.close'),
  };
}
