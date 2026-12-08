// Copy for the training/rest-day card on the nutrition tab.
//
// The server sends deltaPct with one decimal (e.g. -4.5, 6). The card shows a
// whole number in words ("about 5% below usual") and never a +/- sign next to
// the digits: a leading minus can flip inside RTL text (see SleepTracker.jsx).
// The direction comes from the sign of deltaPct, not from the day type.

export function roundedDeltaPct(deltaPct) {
  const n = Number(deltaPct);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.abs(n));
}

// → { label, summary, detail }   detail is only set on rest days.   `tr` = the translator of useLang().
export function dayTypeNote({ type, deltaPct } = {}, tr) {
  const isTraining = type === 'training';
  const pct = roundedDeltaPct(deltaPct);

  const label = isTraining ? tr('dayNote.trainingDay') : tr('dayNote.restDay');

  let summary;
  if (pct === 0) summary = tr('dayNote.asUsual');
  else summary = Number(deltaPct) > 0 ? tr('dayNote.higher', { pct }) : tr('dayNote.lower', { pct });

  const detail = isTraining ? null : tr('dayNote.restDetail');

  return { label, summary, detail };
}
