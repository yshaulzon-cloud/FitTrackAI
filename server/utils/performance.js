// Builds the POST /workout/performance response (contract C6, task 1).
// Pure: no DB. The route loads the history and passes it in.
//
// history: Workout docs, NEWEST FIRST, each { date, phase, exercises: [{ name, mode, reps, tooHard, setLog }] }
// names:   the exercise names the client asked for (array or Set)
//
// Per exercise name:
//   date, sets   latest session of that exercise with done sets (any rep range, any phase) — same meaning as
//                the old inline route code, so client 1.3.10 keeps working.
//   bestWeight   all-time best done-set weight in the given history.
//   recent       up to RECENT_LIMIT sessions, newest first, each
//                { date, targetReps, phase, tooHard, sets: [{ reps, weight, durationSec }] }.
//                targetReps is the planned range saved with the workout (exercises.reps) so the client can
//                compare only sessions in the SAME range (task 1); phase lets it ignore deload/return weeks
//                (R5; old records without phase are 'build').
//                A "too hard" placeholder (C3: tooHard true, no done sets) is listed with sets: [] so the
//                client sees the flag; it never sets date/sets/bestWeight. A name with placeholders only
//                (no real session in the history) is left out, as the old route left it out.
// A session with no done sets and no tooHard flag is skipped, as before.

const RECENT_LIMIT = 6;

function setView(s) {
  return { reps: s.reps, weight: s.weight, durationSec: s.durationSec };
}

function buildPerformances(history, names) {
  const wanted = names instanceof Set ? names : new Set(names || []);
  const performances = {};

  for (const w of history || []) {
    if (!w) continue;
    for (const ex of w.exercises || []) {
      if (!ex || !wanted.has(ex.name)) continue;
      // "done" exactly as the old route: timed exercises log durationSec with reps 0, so no reps > 0 filter here.
      const doneSets = (ex.setLog || []).filter((s) => s && s.done);
      const tooHard = ex.tooHard === true;
      if (doneSets.length === 0 && !tooHard) continue;

      let perf = performances[ex.name];
      if (!perf) {
        perf = { date: null, sets: [], bestWeight: 0, recent: [] };
        performances[ex.name] = perf;
      }

      if (perf.recent.length < RECENT_LIMIT) {
        perf.recent.push({
          date: w.date,
          targetReps: typeof ex.reps === 'string' && ex.reps.trim() ? ex.reps : null,
          phase: w.phase || 'build',
          tooHard,
          sets: doneSets.map(setView),
        });
      }

      if (doneSets.length === 0) continue; // placeholder: flag only

      if (perf.date === null) {
        perf.date = w.date;
        perf.sets = doneSets.map(setView);
      }
      for (const s of doneSets) {
        if (s.weight > 0 && s.weight > perf.bestWeight) perf.bestWeight = s.weight;
      }
    }
  }

  // An exercise seen ONLY as placeholders has no real session: leave it out, exactly as the old route did
  // (client 1.3.10 would otherwise show "0×—" and prefill from an empty list). Nothing is lost: a tooHard
  // flag only lowers the weight of a real previous session, and there is none.
  for (const name of Object.keys(performances)) {
    if (performances[name].date === null) delete performances[name];
  }
  return performances;
}

module.exports = { buildPerformances, RECENT_LIMIT };
