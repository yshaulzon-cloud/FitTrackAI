// The long-term training program (tasks 6, 8, 9; contract C5). Pure functions, no I/O, no clock:
// every function takes `now`. The only stored state is the TrainingProgram document (C4); the rest
// is computed here from the workouts, every time, on the server (the client never recomputes it).
//
// Professional basis: R2 (ACSM 2009 levels), R5 (Bell et al. 2022/2023 deloads). The numbers below
// marked D1, D2, D4, D5, D6 are PRODUCT DEFAULTS (docs/training-progression.md), not from the sources.
//
// ── How the state is computed ───────────────────────────────────────────────────────────────────
// Training week: the user's local Sunday–Saturday week (dates.js + profile.timezone, default
//   Asia/Jerusalem) that has ≥1 workout on/after program.startedAt. startedAt is normalised to its
//   local Sunday. Empty weeks advance nothing (a vacation doesn't burn a block); workouts before
//   startedAt are ignored for block counting (they only matter for the D2 gap).
// Block (D1): beginner 6 build weeks, no planned deload; intermediate 5 build + 1 deload; advanced
//   4 build + 1 deload. goal 'maintain': no planned deload (deload only on a plateau, like a
//   beginner); its deload slot becomes a normal build week, so the block keeps its length (6/6/5).
//   A deload week (planned, early or plateau-accepted) always closes its block.
// weekInBlock = counted weeks of this block before the current week + 1 (the current week is
//   "this week" even before its first workout).
// Return (D2): the gap between the last workout before a week and that week's first workout (or
//   `now` while the current week has none) is ≥ RETURN_GAP_DAYS local days → the week is 'return'
//   (−10% weight, normal sets; applied by programWeek.js / the client). A return week is not counted.
//   If the planned deload was already due when the break happened, the break counts as the deload
//   (R5: a deload is a period of reduced load to recover): the block closes before the return week.
// Postpone (decision: a deload "can always be postponed"), only before a deload workout was logged
//   that week:
//   - planned deload: once per block (program.deloadPostponedBlock === blockIndex), by one week — the
//     block gets one more build week.
//   - accepted early/plateau deload: the patch only clears deloadAcceptedWeek (the week goes back to
//     build). It does NOT use deloadPostponedBlock, which is the planned deload's budget, and needs no
//     new field. While the plateau lasts the suggestion may show again that same week; the client's
//     per-week "not now" covers that.
// Early deload (task 8): a general plateau → deload.suggested; acceptDeload stores the week in
//   program.deloadAcceptedWeek and that week becomes 'deload' with deload.early = true. For a
//   beginner / maintain this is the only deload; for intermediate/advanced it brings the planned one
//   forward. Never suggested in a deload/return week, nor in the week right after a deload.
// History is replayed from the server's own stamps when they exist: every workout saved by
//   /workout/complete carries { phase, blockIndex } (stampForNewWorkout). For a past week, a 'deload'
//   stamp (or deloadAcceptedWeek) makes it a deload week, a 'return' stamp a return week, otherwise
//   build; a stamped blockIndex higher than the replay's moves the replay forward to it. This keeps
//   the history stable when program fields are later overwritten (deloadAcceptedWeek and
//   deloadPostponedBlock only hold the latest value) or the workout list is truncated. Weeks without
//   any stamp (tests, legacy data) are computed by the rules above.
// Stage: 'foundation' = block 1 of a beginner; 'progress' = block ≥5 or after an accepted level
//   upgrade; otherwise 'build'.
// Upgrade (R2, D6): beginner → intermediate after ≥24 training weeks AND ≥4 completed blocks;
//   intermediate → advanced after ≥18 calendar months at intermediate, measured from the start of
//   the block where an accepted upgrade took effect (status.levelSince), else from startedAt.
//   "Later" → offered again only from block respondedAtBlock + 2 (two more completed blocks).
//   Accepting takes effect at the next block boundary: the current block if it has no workouts yet,
//   else the next one (effectiveExperience switches there). The route also sets profile.experience
//   right away so protein / weekly-rate targets update now. A level the user later changes by hand in
//   the profile (no longer equal to the accepted offer's level) wins immediately.
// Unknown / missing profile.experience: block rules of a beginner (no planned deload), no upgrade
//   offer, effectiveExperience null (callers fall back to profile.experience).
//
// STATUS additive fields beyond C5: blockWorkouts (workouts logged in the current block, used for the
//   upgrade timing), levelSince (ISO start of the current level), plateau.declining.
const { resolveTz, startOfUserDay, diffUserDays } = require('./dates');
const { doneSets, topSet, bestE1rm } = require('./strength');
const { isCompound } = require('./exerciseCategory');

// D1 (product default).
const BLOCK_RULES = {
  beginner: { buildWeeks: 6, plannedDeload: false },
  intermediate: { buildWeeks: 5, plannedDeload: true },
  advanced: { buildWeeks: 4, plannedDeload: true },
};
// D2 (product default).
const RETURN_GAP_DAYS = 14;
// D5 (product default): exercise plateau window.
const PLATEAU_SESSIONS = 3;
const PLATEAU_MIN_SPAN_DAYS = 14;
// A (name, range) group only counts while it is current: its latest session at most this many days
// ago (an exercise dropped from the plan must not stay "plateaued" forever). Product default.
const PLATEAU_RECENT_DAYS = 21;
// Task 8: "too hard" on 2 different exercises within 7 days → general plateau.
const TOO_HARD_WINDOW_DAYS = 7;
const TOO_HARD_MIN_EXERCISES = 2;
const COMPOUND_MIN_EXERCISES = 2;
// D6 (product default).
const UPGRADE_RULES = {
  beginner: { to: 'intermediate', minTrainingWeeks: 24, minCompletedBlocks: 4 },
  intermediate: { to: 'advanced', minMonths: 18 },
};
const UPGRADE_LATER_BLOCKS = 2;
// Stage 'progress' from this block on.
const PROGRESS_STAGE_BLOCK = 5;

const EXPERIENCES = ['beginner', 'intermediate', 'advanced'];
const PHASES = ['build', 'deload', 'return'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86400000;

// ── dates ───────────────────────────────────────────────────────────────────────────────────────
function toDate(d) {
  if (d === null || d === undefined || d === '') return null;
  const t = d instanceof Date ? d : new Date(d);
  return Number.isNaN(t.getTime()) ? null : t;
}

// dates.js builds new Intl formatters on every call (~1 ms each), and a status walks hundreds of
// workouts. The boundary itself still comes from dates.js startOfUserDay; it depends only on the
// local calendar date, so it is memoised per (timezone, local date) with formatters built once per
// zone. The memo never changes a result, so the functions stay pure.
const formatters = new Map();
function formatter(kind, tz) {
  const key = `${kind}|${tz}`;
  let f = formatters.get(key);
  if (!f) {
    f = kind === 'ymd'
      ? new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      : new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' });
    formatters.set(key, f);
  }
  return f;
}
const dayStarts = new Map();
function dayStart(tz, ref) {
  if (Number.isNaN(ref.getTime())) return startOfUserDay(tz, ref);
  const key = `${tz}|${formatter('ymd', tz).format(ref)}`;
  let ms = dayStarts.get(key);
  if (ms === undefined) {
    if (dayStarts.size > 20000) dayStarts.clear();
    ms = startOfUserDay(tz, ref).getTime();
    dayStarts.set(key, ms);
  }
  return new Date(ms);
}

// Local midnight `days` calendar days from the day containing `ref`. Shifts from local NOON, so a DST
// jump (±1h) can never land on the neighbouring day — dates.js startOfUserDayOffset shifts from the
// instant it is given, and from a local midnight that goes wrong across a clock change (e.g. New York,
// Wed 11 Mar 2026 − 3 days → Sat 7 Mar 23:00 → Saturday).
function dayOffset(tz, days, ref) {
  const noon = dayStart(tz, ref).getTime() + 12 * 3600000;
  return dayStart(tz, new Date(noon + days * DAY_MS));
}

function localDayDiff(tz, a, b) {
  return diffUserDays(dayStart(tz, a), dayStart(tz, b));
}

// Local Sunday 00:00 of the week containing `date`, in the user's timezone.
function weekStartOf(date, tz) {
  const zone = resolveTz(tz);
  const ref = toDate(date) || new Date(NaN);
  const day = dayStart(zone, ref);
  // Weekday in the user's timezone (same pattern as routes/workout.js), read at local noon.
  const name = formatter('weekday', zone).format(new Date(day.getTime() + 12 * 3600000));
  const dow = Math.max(0, WEEKDAYS.indexOf(name));
  return dow ? dayOffset(zone, -dow, day) : day;
}

// Whole calendar months from a to b in the user's timezone (a day-of-month not reached yet → −1).
function monthsBetween(tz, a, b) {
  const fmt = formatter('ymd', tz);
  const [y1, m1, d1] = fmt.format(a).split('-').map(Number);
  const [y2, m2, d2] = fmt.format(b).split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

// ── helpers ─────────────────────────────────────────────────────────────────────────────────────
// Same as client workoutAdapt.mjs parseRepRange: "8-12", "8–12" and "8-12 חזרות" are one range.
function parseRepRange(str) {
  const s = String(str ?? '');
  const range = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (range) {
    const a = parseInt(range[1], 10); const b = parseInt(range[2], 10);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  const one = s.match(/(\d+)/);
  if (one) { const n = parseInt(one[1], 10); return { min: n, max: n }; }
  return null;
}
function rangeKey(str) {
  const r = parseRepRange(str);
  return r ? `${r.min}-${r.max}` : null;
}

// Lean workout docs → [{ date, phase, blockIndex, exercises }] sorted oldest first, invalid dates dropped.
function normalizeWorkouts(workouts) {
  const out = [];
  for (const w of Array.isArray(workouts) ? workouts : []) {
    if (!w) continue;
    const date = toDate(w.date);
    if (!date) continue;
    out.push({
      date,
      phase: PHASES.includes(w.phase) ? w.phase : null, // null = no stamp (old record = 'build', C0)
      blockIndex: Number.isFinite(w.blockIndex) && w.blockIndex >= 1 ? Math.floor(w.blockIndex) : null,
      exercises: Array.isArray(w.exercises) ? w.exercises : [],
    });
  }
  return out.sort((a, b) => a.date - b.date);
}

const validLevel = (lvl) => (EXPERIENCES.includes(lvl) ? lvl : null);

// The level the plan uses in block b (task 9 timing).
function experienceForBlock(b, program, profile) {
  const prof = validLevel(profile && profile.experience);
  const offer = program && program.upgradeOffer;
  if (offer && offer.status === 'accepted' && validLevel(offer.level) && Number.isFinite(offer.effectiveBlock)
    && (prof === null || prof === offer.level)) {
    if (b >= offer.effectiveBlock) return offer.level;
    return validLevel(offer.fromLevel) || prof;
  }
  return prof;
}

function blockRules(b, program, profile) {
  const exp = experienceForBlock(b, program, profile);
  const base = BLOCK_RULES[exp || 'beginner'];
  const maintain = profile && profile.goal === 'maintain';
  const plannedDeload = base.plannedDeload && !maintain;
  const buildWeeks = base.buildWeeks + (base.plannedDeload && maintain ? 1 : 0);
  const postponed = plannedDeload && program && program.deloadPostponedBlock === b;
  return { exp, plannedDeload, buildWeeks: buildWeeks + (postponed ? 1 : 0), postponed: !!postponed };
}

function sameWeek(tz, date, weekStart) {
  const d = toDate(date);
  return !!d && weekStartOf(d, tz).getTime() === weekStart.getTime();
}

// ── T8: plateau ─────────────────────────────────────────────────────────────────────────────────
// Metric comparison: best e1RM when every session has one (sets ≤12 reps, D4); otherwise the top
// set — heavier wins, same weight → more reps (R4: both are progress).
function improved(later, first, useE1rm) {
  if (useE1rm) return later.e1rm > first.e1rm;
  return later.top.weight > first.top.weight
    || (later.top.weight === first.top.weight && later.top.reps > first.top.reps);
}
function lower(a, b, useE1rm) { // a < b
  if (useE1rm) return a.e1rm < b.e1rm;
  return a.top.weight < b.top.weight || (a.top.weight === b.top.weight && a.top.reps < b.top.reps);
}

// D5. workouts: any order, lean docs. → STATUS.plateau
//   Exercise plateau: the last 3 BUILD sessions of an exercise in the SAME rep range, spanning ≥14
//   local days, the newest within PLATEAU_RECENT_DAYS, and neither of the later two beats the first.
//   Only sessions after the latest deload / return workout count (a deload or a break restarts the
//   window, so a plateau is never re-detected from the sessions that led to the deload).
//   Weighted sets only (bodyweight and timed exercises are not judged here); placeholder entries
//   (no done sets, C3) count only for their tooHard flag.
//   Declining: the last 3 same-range build sessions each lower than the one before (any span).
//   General: ≥2 multi-joint exercises plateaued or declining → 'compounds'; else tooHard on ≥2
//   different exercises within 7 days → 'tooHard'.
function detectPlateau(workouts, { now = new Date(), tz, profile } = {}) {
  const zone = resolveTz(tz || (profile && profile.timezone));
  const at = toDate(now) || new Date();
  const list = normalizeWorkouts(workouts).filter((w) => w.date <= at);

  let resetAt = null;
  for (const w of list) if (w.phase === 'deload' || w.phase === 'return') resetAt = w.date;

  const groups = new Map(); // name|range → [{ date, reps, top, e1rm }] oldest first
  const tooHardNames = new Set();
  for (const w of list) {
    const recentFlagWindow = at.getTime() - w.date.getTime() <= TOO_HARD_WINDOW_DAYS * DAY_MS;
    const perWorkout = new Map();
    for (const ex of w.exercises) {
      if (!ex || !ex.name) continue;
      if (ex.tooHard === true && recentFlagWindow) tooHardNames.add(ex.name);
      if ((w.phase || 'build') !== 'build') continue;
      if (resetAt && w.date <= resetAt) continue;
      if (ex.mode === 'time') continue;
      const key = rangeKey(ex.reps);
      if (!key) continue;
      const sets = doneSets(ex.setLog);
      if (!sets.length) continue;
      const gk = `${ex.name}|${key}`;
      const prev = perWorkout.get(gk);
      perWorkout.set(gk, { name: ex.name, reps: ex.reps, sets: prev ? prev.sets.concat(sets) : sets });
    }
    for (const [gk, s] of perWorkout) {
      const top = topSet(s.sets);
      if (!top) continue; // no load
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk).push({ name: s.name, date: w.date, reps: s.reps, top, e1rm: bestE1rm(s.sets) });
    }
  }

  const exercises = [];
  const declining = [];
  const stuckCompounds = new Set();
  for (const sessions of groups.values()) {
    if (sessions.length < PLATEAU_SESSIONS) continue;
    const last3 = sessions.slice(-PLATEAU_SESSIONS);
    const [first, ...later] = last3;
    const newest = last3[last3.length - 1];
    if (localDayDiff(zone, at, newest.date) > PLATEAU_RECENT_DAYS) continue;
    const useE1rm = last3.every((s) => s.e1rm !== null);
    const span = localDayDiff(zone, newest.date, first.date);
    const isPlateau = span >= PLATEAU_MIN_SPAN_DAYS && !later.some((s) => improved(s, first, useE1rm));
    const isDeclining = lower(last3[1], last3[0], useE1rm) && lower(last3[2], last3[1], useE1rm);
    const name = newest.name;
    if (isPlateau) {
      const best = last3.reduce((m, s) => (s.e1rm !== null && (m === null || s.e1rm > m) ? s.e1rm : m), null);
      exercises.push({ name, targetReps: newest.reps ?? null, sessions: last3.length, bestE1rm: best, lastDate: newest.date });
    } else if (isDeclining) {
      declining.push({ name, targetReps: newest.reps ?? null, lastDate: newest.date });
    }
    if ((isPlateau || isDeclining) && isCompound(name)) stuckCompounds.add(name);
  }
  const byNewest = (a, b) => b.lastDate - a.lastDate || String(a.name).localeCompare(String(b.name));
  exercises.sort(byNewest);
  declining.sort(byNewest);

  let reason = null;
  if (stuckCompounds.size >= COMPOUND_MIN_EXERCISES) reason = 'compounds';
  else if (tooHardNames.size >= TOO_HARD_MIN_EXERCISES) reason = 'tooHard';
  return {
    general: reason !== null,
    reason,
    exercises: exercises.map(({ lastDate, ...e }) => e),
    declining: declining.map(({ lastDate, ...e }) => e),
  };
}

// ── T6: program status ──────────────────────────────────────────────────────────────────────────
function programStatus({ workouts, program, profile, now = new Date(), tz } = {}) {
  const prof = profile || {};
  const prog = program || {};
  const zone = resolveTz(tz || prof.timezone);
  const at = toDate(now) || new Date();
  const list = normalizeWorkouts(workouts);
  const currentWeek = weekStartOf(at, zone);
  const nextWeek = dayOffset(zone, 7, currentWeek);
  const plateau = detectPlateau(list, { now: at, tz: zone });

  const rawStart = toDate(prog.startedAt);
  const startWeek = rawStart ? weekStartOf(rawStart, zone) : null;
  const started = !!rawStart && at >= rawStart;

  if (!started) {
    // Existing user before go-live Sunday, or a new user before the first workout: the program
    // layer is off (plan unchanged, stamps blockIndex null).
    const r = blockRules(1, prog, prof);
    return {
      started: false,
      startsAt: rawStart ? startWeek.toISOString() : null,
      blockIndex: 1,
      weekInBlock: 1,
      blockLength: r.buildWeeks + (r.plannedDeload ? 1 : 0),
      phase: 'build',
      stage: r.exp === 'beginner' ? 'foundation' : 'build',
      weekStart: currentWeek.toISOString(),
      nextDeloadWeekStart: r.plannedDeload && startWeek ? dayOffset(zone, 7 * r.buildWeeks, startWeek).toISOString() : null,
      deload: { planned: false, early: false, suggested: false, canPostpone: false, postponed: false },
      plateau,
      effectiveExperience: r.exp,
      completedBlocks: 0,
      trainingWeeks: 0,
      upgrade: { eligible: false, to: null, show: false },
      blockWorkouts: 0,
      levelSince: null,
    };
  }

  let blockIndex = 1;
  let counted = 0; // counted (build/deload) weeks of the current block
  let trainingWeeks = 0;
  let blockWorkouts = 0;
  let prevPhase = null; // phase of the last non-empty past week
  const blockStarts = { 1: startWeek };

  const closeBlock = (nextStart) => {
    blockIndex += 1;
    counted = 0;
    blockWorkouts = 0;
    if (!blockStarts[blockIndex]) blockStarts[blockIndex] = nextStart;
  };
  const syncStamps = (ws, w) => {
    let stamped = null;
    for (const x of ws) if (x.blockIndex !== null && (stamped === null || x.blockIndex > stamped)) stamped = x.blockIndex;
    if (stamped !== null && stamped > blockIndex) {
      blockIndex = stamped;
      counted = 0;
      blockWorkouts = 0;
      if (!blockStarts[blockIndex]) blockStarts[blockIndex] = w;
    }
  };

  let i = list.findIndex((w) => w.date >= startWeek);
  if (i < 0) i = list.length;
  let lastBefore = i > 0 ? list[i - 1].date : null;

  // Past weeks (only non-empty ones: empty weeks change nothing).
  while (i < list.length && list[i].date < currentWeek) {
    const w = weekStartOf(list[i].date, zone);
    const wNext = dayOffset(zone, 7, w);
    const ws = [];
    while (i < list.length && list[i].date < wNext) ws.push(list[i++]);
    syncStamps(ws, w);
    const r = blockRules(blockIndex, prog, prof);
    const due = r.plannedDeload && counted >= r.buildWeeks;
    let phase;
    if (ws.some((x) => x.phase !== null)) {
      // A 'build' stamp where the planned deload was due means the deload was postponed (the record
      // of which block may have been overwritten since). One such week is accepted; a block never
      // runs more than one build week past its planned deload, whatever the stamps say.
      const overdue = r.plannedDeload && counted >= (r.postponed ? r.buildWeeks : r.buildWeeks + 1);
      if (ws.some((x) => x.phase === 'deload') || sameWeek(zone, prog.deloadAcceptedWeek, w)) phase = 'deload';
      else if (ws.some((x) => x.phase === 'return')) phase = 'return';
      else phase = overdue ? 'deload' : 'build';
    } else if (sameWeek(zone, prog.deloadAcceptedWeek, w)) phase = 'deload';
    else if (lastBefore && localDayDiff(zone, ws[0].date, lastBefore) >= RETURN_GAP_DAYS) phase = 'return';
    else phase = due ? 'deload' : 'build';

    if (phase === 'return') {
      if (due) closeBlock(w); // the break replaced the due deload (R5)
      blockWorkouts += ws.length;
    } else {
      trainingWeeks += 1;
      counted += 1;
      blockWorkouts += ws.length;
      if (phase === 'deload' || (!r.plannedDeload && counted >= r.buildWeeks)) closeBlock(wNext);
    }
    prevPhase = phase;
    lastBefore = ws[ws.length - 1].date;
  }

  // The current week.
  const cw = [];
  while (i < list.length && list[i].date < nextWeek) cw.push(list[i++]);
  syncStamps(cw, currentWeek);
  let r = blockRules(blockIndex, prog, prof);
  const accepted = sameWeek(zone, prog.deloadAcceptedWeek, currentWeek);
  const deloadLogged = cw.some((x) => x.phase === 'deload');
  const firstThisWeek = cw.length ? cw[0].date : at;
  const isReturn = !!lastBefore && localDayDiff(zone, firstThisWeek, lastBefore) >= RETURN_GAP_DAYS;
  let atPlanned = r.plannedDeload && counted >= r.buildWeeks;

  let phase = 'build';
  let early = false;
  let plannedNow = false;
  if (accepted || deloadLogged) {
    phase = 'deload';
    plannedNow = atPlanned;
    early = !atPlanned;
  } else if (isReturn) {
    if (atPlanned) { // the break replaced the due deload (R5)
      closeBlock(currentWeek);
      r = blockRules(blockIndex, prog, prof);
      atPlanned = false;
    }
    phase = 'return';
  } else if (atPlanned) {
    phase = 'deload';
    plannedNow = true;
  }
  blockWorkouts += cw.length;
  if (cw.length && phase !== 'return') trainingWeeks += 1;

  const weekInBlock = counted + 1;
  let blockLength = r.buildWeeks + (r.plannedDeload ? 1 : 0);
  if (phase === 'deload' && early) blockLength = weekInBlock; // an early deload closes the block now
  blockLength = Math.max(blockLength, weekInBlock);

  let nextDeload = null;
  if (phase === 'deload') nextDeload = currentWeek;
  else if (r.plannedDeload) {
    // If the user trains every week from now on: the current week counts unless it is a return week.
    const offset = (r.buildWeeks - counted) + (phase === 'return' ? 1 : 0);
    nextDeload = dayOffset(zone, 7 * Math.max(0, offset), currentWeek);
  }

  const offer = prog.upgradeOffer || {};
  const upgraded = offer.status === 'accepted' && !!validLevel(offer.level);
  const stage = blockIndex >= PROGRESS_STAGE_BLOCK || upgraded
    ? 'progress'
    : (blockIndex === 1 && r.exp === 'beginner' ? 'foundation' : 'build');

  let levelSince = startWeek;
  if (upgraded && Number.isFinite(offer.effectiveBlock) && blockIndex >= offer.effectiveBlock && r.exp === offer.level) {
    levelSince = blockStarts[offer.effectiveBlock] || null;
  }

  const suggested = plateau.general && phase === 'build' && prevPhase !== 'deload';
  const status = {
    started: true,
    startsAt: startWeek.toISOString(),
    blockIndex,
    weekInBlock,
    blockLength,
    phase,
    stage,
    weekStart: currentWeek.toISOString(),
    nextDeloadWeekStart: nextDeload ? nextDeload.toISOString() : null,
    deload: {
      planned: phase === 'deload' && plannedNow,
      early: phase === 'deload' && early,
      suggested,
      canPostpone: phase === 'deload' && !deloadLogged && (plannedNow ? !r.postponed : early && accepted),
      postponed: r.postponed,
    },
    plateau,
    effectiveExperience: r.exp,
    completedBlocks: blockIndex - 1,
    trainingWeeks,
    upgrade: { eligible: false, to: null, show: false },
    blockWorkouts,
    levelSince: levelSince ? levelSince.toISOString() : null,
  };
  status.upgrade = upgradeEligibility({ status, program: prog, profile: prof, now: at });
  return status;
}

// What /workout/complete saves on the new workout (computed BEFORE the workout is saved).
function stampForNewWorkout(status) {
  const s = status || {};
  return {
    phase: PHASES.includes(s.phase) ? s.phase : 'build',
    blockIndex: s.started && Number.isFinite(s.blockIndex) ? s.blockIndex : null,
  };
}

// "Postpone a week". → { ok, patch } | { ok: false, code }
//   planned deload → { deloadPostponedBlock } (once per block); accepted early deload → only
//   { deloadAcceptedWeek: null } (withdraws the acceptance, keeps the planned deload's budget).
function postponeDeload(program, status) {
  if (!status || !status.started || !status.deload || !status.deload.canPostpone) {
    return { ok: false, code: 'cannotPostpone' };
  }
  if (status.deload.early) return { ok: true, patch: { deloadAcceptedWeek: null } };
  const patch = { deloadPostponedBlock: status.blockIndex };
  // A deload accepted for this same week (plateau suggestion that coincided with the planned one)
  // is withdrawn with it, or the week would stay a deload.
  const acceptedWeek = toDate(program && program.deloadAcceptedWeek);
  const weekStart = toDate(status.weekStart);
  if (acceptedWeek && weekStart && acceptedWeek.getTime() >= weekStart.getTime() - DAY_MS) patch.deloadAcceptedWeek = null;
  return { ok: true, patch };
}

// "Start the light week" on a plateau suggestion (task 8). → { ok, patch } | { ok: false, code }
function acceptDeload(program, status) {
  if (!status || !status.started || !status.deload || !status.deload.suggested || !status.weekStart) {
    return { ok: false, code: 'noDeloadSuggested' };
  }
  return { ok: true, patch: { deloadAcceptedWeek: new Date(status.weekStart) } };
}

// ── T9: level upgrade ───────────────────────────────────────────────────────────────────────────
// → { eligible, to, show }. `to` is the next level whenever there is one.
function upgradeEligibility({ status, program, profile, now = new Date() } = {}) {
  const none = { eligible: false, to: null, show: false };
  if (!status || !status.started) return none;
  const level = validLevel(status.effectiveExperience);
  const rule = level && UPGRADE_RULES[level];
  if (!rule) return none;
  const zone = resolveTz(profile && profile.timezone);
  const at = toDate(now) || new Date();

  let eligible = false;
  if (level === 'beginner') {
    eligible = (status.trainingWeeks || 0) >= rule.minTrainingWeeks && (status.completedBlocks || 0) >= rule.minCompletedBlocks;
  } else {
    const since = toDate(status.levelSince) || toDate(program && program.startedAt);
    eligible = !!since && at >= since && monthsBetween(zone, since, at) >= rule.minMonths;
  }

  const offer = (program && program.upgradeOffer) || {};
  let show = eligible;
  if (offer.level === rule.to && offer.status === 'accepted') show = false;
  if (offer.level === rule.to && offer.status === 'later' && Number.isFinite(offer.respondedAtBlock)
    && status.blockIndex < offer.respondedAtBlock + UPGRADE_LATER_BLOCKS) show = false;
  return { eligible, to: rule.to, show };
}

// The user's answer to the offer shown in the block-summary card.
// → { ok, patch, experience }  experience = the new profile.experience on accept, else null.
//   ok: false (code 'noUpgrade', empty patch) when no offer is showing.
function respondUpgrade(program, status, accept) {
  const up = status && status.upgrade;
  if (!status || !status.started || !up || !up.show || !up.to) {
    return { ok: false, code: 'noUpgrade', patch: {}, experience: null };
  }
  const fromLevel = validLevel(status.effectiveExperience);
  if (accept) {
    // From the next block boundary: this block if nothing was logged in it yet.
    const effectiveBlock = (status.blockWorkouts || 0) > 0 ? status.blockIndex + 1 : status.blockIndex;
    return {
      ok: true,
      patch: { upgradeOffer: { level: up.to, status: 'accepted', fromLevel, respondedAtBlock: status.blockIndex, effectiveBlock } },
      experience: up.to,
    };
  }
  return {
    ok: true,
    patch: { upgradeOffer: { level: up.to, status: 'later', fromLevel, respondedAtBlock: status.blockIndex, effectiveBlock: null } },
    experience: null,
  };
}

module.exports = {
  BLOCK_RULES,
  RETURN_GAP_DAYS,
  PLATEAU_SESSIONS,
  PLATEAU_MIN_SPAN_DAYS,
  PLATEAU_RECENT_DAYS,
  TOO_HARD_WINDOW_DAYS,
  UPGRADE_RULES,
  UPGRADE_LATER_BLOCKS,
  weekStartOf,
  programStatus,
  stampForNewWorkout,
  detectPlateau,
  postponeDeload,
  acceptDeload,
  upgradeEligibility,
  respondUpgrade,
  // exported for tests / other pure modules
  parseRepRange,
  experienceForBlock,
};
