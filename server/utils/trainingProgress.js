// Journey tab data: strength series, weekly sets per muscle, weekly adherence and
// milestones (task 11, contract C9). Pure: no DB; the route GET /workout/progress
// loads the workouts and passes them in.
//
// buildTrainingProgress({ workouts, profile, weeks, now, tz, program }) -> PROGRESS
//   workouts  lean Workout docs, any order:
//             { date, phase, blockIndex, exercises: [{ name, sets, reps, mode, muscleGroup, tooHard, setLog }] }
//   profile   { workoutsPerWeek, timezone, ... }
//   weeks     12 | 26 | 52 — anything else → 12
//   tz        IANA zone (falls back to profile.timezone, then Asia/Jerusalem via dates.js)
//   program   the TrainingProgram doc (lean) or null — only its reviews are read (blockCompleted)
//
// PROGRESS = {
//   weeks,
//   exercises:    [{ name, sessions, points: [{ date, e1rm|null, topWeight, topReps, phase }] }],
//   muscleVolume: [{ weekStart, sets: { [muscleGroup]: n } }],
//   adherence:    [{ weekStart, workouts, target }],
//   milestones:   [{ code, date }]
// }
//
// Window: the last `weeks` LOCAL weeks (Sunday 00:00 in the user's zone, via dates.js), the current
// week included, oldest first. Every week of the window is listed, also an empty one (zero sets / 0
// workouts), so the charts keep a steady x axis.
//
// exercises (window only): one point per workout in which the exercise had done sets with a load
// (strength.js doneSets + weight > 0). e1rm = best Epley e1RM of the session (D4: only sets of
// ≤12 reps, so null when every set had more than 12 reps — the client then compares topReps);
// topWeight / topReps = strength.js topSet; phase is the workout's phase (missing → 'build') so the
// chart can mark deload weeks (R5) and return weeks (D2) differently. Only exercises with ≥2 such
// sessions; most frequent first (ties: the most recently trained first, then by name).
//
// muscleVolume (window only): done sets per muscleGroup per local week — a set counts when it is done
// with reps > 0, or done with durationSec > 0 (timed holds). Old records / quick logs without any
// setLog count their `sets` number. "Too hard" placeholders (C3) count nothing. Entries without a
// muscleGroup are left out. The client draws the ~10 sets per muscle per week reference line (R3).
//
// adherence (window only): workouts per local week vs target = profile.workoutsPerWeek || 4.
// Placeholder-only workouts are not workouts.
//
// milestones — real data only, computed over ALL the workouts passed in (not just the window), each
// with the date it was first reached, sorted by date; a milestone not reached is simply absent:
//   fourWeeksOnTarget    first time 4 consecutive local weeks each had ≥ target workouts (the date of the
//                        workout that completed the 4th week). Uses today's target for every week.
//   firstWeightIncrease  first build session in which an exercise's top weight was higher than in its
//                        previous build session of the SAME rep range (R1; deload/return never count).
//   firstDeload          first workout stamped phase 'deload'.
//   blockCompleted       the earliest of: the first workout with blockIndex ≥ 2 (block 1 had ended), and
//                        the createdAt of the first stored block review (program.reviews).
//   e1rmPlus10           first build session in which a multi-joint exercise's best e1RM was ≥ +10% over
//                        its first recorded (build) e1RM in the SAME rep range (Epley reads lower at higher reps).
//   sixMonths            182 days after the first workout, when that day is not in the future.
// So the caller should pass the user's whole history (a light projection is enough) for milestones;
// with only the window, history-based milestones come out later than they really were, or not at all.

const { resolveTz, startOfUserDay, startOfUserDayOffset } = require('./dates');
const { doneSets, topSet, bestE1rm } = require('./strength');
const { isCompound: defaultIsCompound } = require('./exerciseCategory');
const { rangeKey } = require('./blockReview');

const ALLOWED_WEEKS = [12, 26, 52];
const DEFAULT_WEEKS = 12;
const DEFAULT_TARGET = 4;
const SIX_MONTHS_DAYS = 182;
const E1RM_MILESTONE = 1.1;
const ON_TARGET_RUN = 4;
const DAY_MS = 86400000;
const HALF_DAY_MS = 12 * 3600000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const time = (d) => new Date(d).getTime();
const phaseOf = (w) => (w && w.phase) || 'build';
const iso = (d) => new Date(d).toISOString();

// Local Sunday 00:00 of the week containing `date`. The day offset is taken from local NOON, not
// midnight: stepping back whole 24 h blocks from midnight across a spring-forward change lands at
// 23:00 of the previous day, i.e. one day too early.
function weekStartOf(tz, date) {
  const day = startOfUserDay(tz, new Date(date));
  const dow = WEEKDAYS.indexOf(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(day));
  return startOfUserDayOffset(tz, -Math.max(0, dow), new Date(day.getTime() + HALF_DAY_MS));
}

// Local Sunday `n` weeks after the local Sunday `weekStart` (n may be negative).
function shiftWeek(tz, weekStart, n) {
  return startOfUserDayOffset(tz, 7 * n, new Date(weekStart.getTime() + HALF_DAY_MS));
}

function realSetCount(ex) {
  return (ex.setLog || []).filter((s) => s && s.done && ((s.reps > 0) || (s.durationSec > 0))).length;
}

// C3 placeholder: flagged "too hard" and nothing done in it.
function isPlaceholder(ex) {
  return !!ex && ex.tooHard === true && realSetCount(ex) === 0;
}

function isRealWorkout(w) {
  const exercises = (w && w.exercises) || [];
  if (exercises.length === 0) return true;
  return exercises.some((ex) => ex && !isPlaceholder(ex));
}

// Sets that count for weekly volume (see header).
function volumeSets(ex) {
  if (!ex || isPlaceholder(ex)) return 0;
  const log = Array.isArray(ex.setLog) ? ex.setLog : [];
  if (log.length === 0) return Number(ex.sets) > 0 ? Math.floor(Number(ex.sets)) : 0;
  return realSetCount(ex);
}

// One workout → Map(name → { sets (weighted done sets), range }) for exercises lifted with a load.
function weightedByName(w) {
  const out = new Map();
  for (const ex of (w && w.exercises) || []) {
    if (!ex || !ex.name || isPlaceholder(ex)) continue;
    const sets = doneSets(ex.setLog).filter((s) => s.weight > 0);
    if (!sets.length) continue;
    const entry = out.get(ex.name) || { sets: [], range: rangeKey(ex.reps) };
    entry.sets.push(...sets);
    out.set(ex.name, entry);
  }
  return out;
}

function buildTrainingProgress({
  workouts,
  profile = {},
  weeks,
  now = new Date(),
  tz,
  program = null,
  isCompound = defaultIsCompound, // injectable for tests
} = {}) {
  const zone = resolveTz(tz || (profile && profile.timezone));
  const span = ALLOWED_WEEKS.includes(Number(weeks)) ? Number(weeks) : DEFAULT_WEEKS;
  const target = Number(profile && profile.workoutsPerWeek) > 0 ? Number(profile.workoutsPerWeek) : DEFAULT_TARGET;
  const nowMs = time(now);

  const all = (Array.isArray(workouts) ? workouts : [])
    .filter((w) => w && w.date && Number.isFinite(time(w.date)) && time(w.date) <= nowMs)
    .sort((a, b) => time(a.date) - time(b.date));

  // ── The window: `span` local weeks ending with the current one ──
  const currentWeek = weekStartOf(zone, now);
  const weekStarts = [];
  for (let i = span - 1; i >= 0; i--) weekStarts.push(shiftWeek(zone, currentWeek, -i));
  const windowStart = weekStarts[0].getTime();
  const weekIndex = new Map(weekStarts.map((d, i) => [d.getTime(), i]));
  const inWindow = all.filter((w) => time(w.date) >= windowStart);

  // ── Strength series ──
  const series = new Map();
  for (const w of inWindow) {
    for (const [name, entry] of weightedByName(w)) {
      const top = topSet(entry.sets);
      if (!series.has(name)) series.set(name, []);
      series.get(name).push({
        date: iso(w.date),
        e1rm: bestE1rm(entry.sets),
        topWeight: top ? top.weight : null,
        topReps: top ? top.reps : null,
        phase: phaseOf(w),
      });
    }
  }
  const exercises = [...series]
    .filter(([, points]) => points.length >= 2)
    .map(([name, points]) => ({ name, sessions: points.length, points }))
    .sort((a, b) => b.sessions - a.sessions
      || time(b.points[b.points.length - 1].date) - time(a.points[a.points.length - 1].date)
      || a.name.localeCompare(b.name));

  // ── Weekly muscle volume and adherence ──
  const muscleVolume = weekStarts.map((d) => ({ weekStart: iso(d), sets: {} }));
  const adherence = weekStarts.map((d) => ({ weekStart: iso(d), workouts: 0, target }));
  for (const w of inWindow) {
    const idx = weekIndex.get(weekStartOf(zone, w.date).getTime());
    if (idx === undefined) continue;
    if (isRealWorkout(w)) adherence[idx].workouts += 1;
    const sets = muscleVolume[idx].sets;
    for (const ex of w.exercises || []) {
      const n = volumeSets(ex);
      if (!n || !ex.muscleGroup) continue;
      sets[ex.muscleGroup] = (sets[ex.muscleGroup] || 0) + n;
    }
  }

  return {
    weeks: span,
    exercises,
    muscleVolume,
    adherence,
    milestones: buildMilestones({ all, zone, target, now: nowMs, program, isCompound }),
  };
}

function buildMilestones({ all, zone, target, now, program, isCompound }) {
  const found = {};
  const reach = (code, date) => {
    const t = time(date);
    if (!Number.isFinite(t) || t > now) return;
    if (found[code] === undefined || t < found[code]) found[code] = t;
  };
  const real = all.filter(isRealWorkout);

  // fourWeeksOnTarget: consecutive local weeks, each ≥ target (R3: consistency).
  let runWeek = null;
  let runLength = 0;
  let weekCount = 0;
  let currentWeek = null;
  for (const w of real) {
    const ws = weekStartOf(zone, w.date).getTime();
    if (ws !== currentWeek) {
      currentWeek = ws;
      weekCount = 0;
    }
    weekCount += 1;
    if (weekCount !== target) continue; // the week just reached its target with this workout
    const consecutive = runWeek !== null && shiftWeek(zone, new Date(runWeek), 1).getTime() === ws;
    runLength = consecutive ? runLength + 1 : 1;
    runWeek = ws;
    if (runLength >= ON_TARGET_RUN) {
      reach('fourWeeksOnTarget', w.date);
      break;
    }
  }

  // firstDeload / blockCompleted / sixMonths
  const deload = real.find((w) => phaseOf(w) === 'deload');
  if (deload) reach('firstDeload', deload.date);
  const nextBlock = real.find((w) => Number(w.blockIndex) >= 2);
  if (nextBlock) reach('blockCompleted', nextBlock.date);
  for (const r of (program && Array.isArray(program.reviews) ? program.reviews : [])) {
    if (r && r.createdAt) reach('blockCompleted', r.createdAt);
  }
  if (real.length) {
    const sixMonths = time(real[0].date) + SIX_MONTHS_DAYS * DAY_MS;
    if (sixMonths <= now) reach('sixMonths', sixMonths);
  }

  // firstWeightIncrease (same range, build only — R1) and e1rmPlus10 (multi-joint, build only)
  const lastTop = new Map(); // `${name}|${range}` → top weight of the previous build session
  const firstE1rm = new Map(); // `${name}|${range}` → first recorded build e1RM in that range
  for (const w of real) {
    if (phaseOf(w) !== 'build') continue;
    for (const [name, entry] of weightedByName(w)) {
      const top = topSet(entry.sets);
      if (top && entry.range) {
        const key = `${name}|${entry.range}`;
        if (lastTop.has(key) && top.weight > lastTop.get(key)) reach('firstWeightIncrease', w.date);
        lastTop.set(key, top.weight);
      }
      const best = bestE1rm(entry.sets);
      if (best !== null && isCompound(name)) {
        const slot = `${name}|${entry.range || ''}`;
        if (!firstE1rm.has(slot)) firstE1rm.set(slot, best);
        else if (best >= firstE1rm.get(slot) * E1RM_MILESTONE) reach('e1rmPlus10', w.date);
      }
    }
  }

  return Object.entries(found)
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([code, t]) => ({ code, date: iso(t) }));
}

module.exports = {
  buildTrainingProgress,
  weekStartOf,
  ALLOWED_WEEKS,
  DEFAULT_WEEKS,
  MILESTONE_CODES: ['fourWeeksOnTarget', 'firstWeightIncrease', 'firstDeload', 'blockCompleted', 'e1rmPlus10', 'sixMonths'],
};
