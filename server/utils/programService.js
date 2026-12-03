// Async glue between the routes and the pure training-program modules
// (contracts C4, C5, C7, C8, C10). The rules themselves live in pure files:
//   trainingProgram.js  programStatus, stampForNewWorkout, deload / upgrade responses
//   programWeek.js      applyProgramWeek (the week applied to the plan)
//   blockReview.js      buildBlockReview (the end-of-block summary)
// This file only loads / stores the TrainingProgram document and the workouts
// those functions need, and shapes the PROGRAM object the client receives.
//
// Every day / week boundary goes through dates.js with profile.timezone.
// Read-modify-write of the program document runs under withUserLock (the
// callers that already hold the lock pass { locked: true }; the lock is not
// re-entrant, so taking it twice for one user would wait forever).
const { startOfUserDay, resolveTz } = require('./dates');
const { logError } = require('./securityLog');
const { withUserLock } = require('./userLock');
const { applyPlanSwaps } = require('./planSwaps');
const { computeTargets } = require('./targetChange');
const { generateWorkoutPlan, calculateWeeklyWeightTarget } = require('./calculations');

// The pure modules are resolved lazily, so tests can inject stubs (setDeps) and
// so a failure inside one of them stays inside the program part of a response
// (see programBundle) instead of breaking the whole route.
const DEP_PATHS = {
  trainingProgram: './trainingProgram',
  programWeek: './programWeek',
  blockReview: './blockReview',
  weighIns: './weighIns',
  WeighIn: '../models/WeighIn',
  TrainingProgram: '../models/TrainingProgram',
  Workout: '../models/Workout',
};
const injected = {};
function dep(name) {
  if (injected[name]) return injected[name];
  return require(DEP_PATHS[name]); // eslint-disable-line global-require
}
// Tests only: replace some dependencies ({ name: stub }); setDeps(null) clears.
function setDeps(map) {
  for (const k of Object.keys(injected)) delete injected[k];
  if (map) Object.assign(injected, map);
}

const EXPERIENCES = ['beginner', 'intermediate', 'advanced'];
const PHASES = ['build', 'deload', 'return'];
// Workouts loaded for the program status: everything since 60 days before block 1
// (plateau / return detection look back that far), never more than this many.
const CONTEXT_LOOKBACK_DAYS = 60;
const CONTEXT_MAX_WORKOUTS = 400;
const CONTEXT_PROJECTION = {
  date: 1,
  phase: 1,
  blockIndex: 1,
  'exercises.name': 1,
  'exercises.reps': 1,
  'exercises.mode': 1,
  'exercises.muscleGroup': 1,
  'exercises.tooHard': 1,
  'exercises.setLog': 1,
};
// At most this many missing block reviews are built in one request.
const MAX_REVIEWS_PER_PASS = 12;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Local Sunday 00:00 of the week that contains `now`: trainingProgram.weekStartOf
// (C5), so the program's weeks and startedAt use one definition. The inline
// fallback (same rule as GET /workout/history) only serves stubbed tests.
function localWeekStart(tz, now = new Date()) {
  const zone = resolveTz(tz);
  const tp = dep('trainingProgram');
  if (tp && typeof tp.weekStartOf === 'function') return new Date(tp.weekStartOf(now, zone));
  const today = startOfUserDay(zone, now);
  const dow = WEEKDAYS.indexOf(new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short' }).format(today));
  return localDayFrom(zone, -Math.max(0, dow), today);
}

// Local midnight `days` calendar days from the day of `ref`, shifted from local
// NOON: whole 24 h steps from midnight can land on the neighbouring day across a
// DST change (a 23 h / 25 h day), from noon they cannot.
function localDayFrom(zone, days, ref) {
  const noon = startOfUserDay(zone, ref).getTime() + 12 * 3600000;
  return startOfUserDay(zone, new Date(noon + days * 86400000));
}

// Local Sunday 00:00 of the NEXT week.
function nextLocalSunday(tz, now = new Date()) {
  const zone = resolveTz(tz);
  return localDayFrom(zone, 7, localWeekStart(zone, now));
}

// C4 creation rule, pure: the fields of a brand-new TrainingProgram document.
// An existing user (already has workouts) starts block 1 next Sunday, so nobody
// is thrown into a deload on go-live; a new user waits for the first workout.
function initialProgramFields({ hasWorkouts, tz, now = new Date() }) {
  return {
    startedAt: hasWorkouts ? nextLocalSunday(tz, now) : null,
    deloadPostponedBlock: null,
    deloadAcceptedWeek: null,
    upgradeOffer: { level: null, status: 'none', fromLevel: null, respondedAtBlock: null, effectiveBlock: null },
    reviews: [],
  };
}

function plainProfile(profile) {
  return profile ? { ...profile } : {};
}

// Find the user's program document, creating it on first use (C4 rule).
// Race-safe: an upsert with $setOnInsert, and a duplicate-key race just re-reads.
async function loadOrCreateProgram(userId, tz, now = new Date()) {
  const TrainingProgram = dep('TrainingProgram');
  const existing = await TrainingProgram.findOne({ userId }).lean();
  if (existing) return existing;
  const hasWorkouts = !!(await dep('Workout').exists({ userId }));
  const fields = initialProgramFields({ hasWorkouts, tz, now });
  try {
    return await TrainingProgram.findOneAndUpdate(
      { userId },
      { $setOnInsert: { userId, ...fields } },
      { upsert: true, new: true, lean: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    if (err && err.code === 11000) return TrainingProgram.findOne({ userId }).lean();
    throw err;
  }
}

// The program document if there is one (read only, no creation) or null.
async function findProgram(userId) {
  return (await dep('TrainingProgram').findOne({ userId }).lean()) || null;
}

// The date from which workouts are loaded for the status.
function contextSince(program, now = new Date()) {
  const anchor = program && program.startedAt ? new Date(program.startedAt) : now;
  const base = anchor.getTime() > now.getTime() ? now : anchor;
  return new Date(base.getTime() - CONTEXT_LOOKBACK_DAYS * 86400000);
}

function computeStatus({ workouts, program, profile, now, tz }) {
  return dep('trainingProgram').programStatus({ workouts, program, profile: plainProfile(profile), now, tz });
}

// → { program, status, workouts, tz, now }
async function getProgramContext(user, { now = new Date() } = {}) {
  const userId = user._id;
  const profile = user.profile || {};
  const tz = resolveTz(profile.timezone);
  const program = await loadOrCreateProgram(userId, tz, now);
  const workouts = await dep('Workout')
    .find({ userId, date: { $gte: contextSince(program, now) } }, CONTEXT_PROJECTION)
    .sort({ date: -1 })
    .limit(CONTEXT_MAX_WORKOUTS)
    .lean();
  const status = computeStatus({ workouts, program, profile, now, tz });
  return { program, status, workouts, tz, now };
}

// Recompute the status after the program document or the workouts changed.
function refreshContext(ctx, { program = ctx.program, profile, workouts = ctx.workouts } = {}) {
  const status = computeStatus({ workouts, program, profile, now: ctx.now, tz: ctx.tz });
  return { ...ctx, program, workouts, status };
}

// What /workout/complete saves on the new workout (C5 stampForNewWorkout),
// sanitised to the model's enum / type.
function stampForWorkout(status) {
  const s = dep('trainingProgram').stampForNewWorkout(status) || {};
  return {
    phase: PHASES.includes(s.phase) ? s.phase : 'build',
    blockIndex: Number.isFinite(s.blockIndex) ? s.blockIndex : null,
  };
}

// The weekly plan for this week of the program (C10):
//   applyProgramWeek(applyPlanSwaps(generateWorkoutPlan({ ...profile, experience: effective }), swaps), status, profile)
// Without a status (program engine unavailable) → the plain plan, as before.
function planForUser(profile, status) {
  const p = plainProfile(profile);
  const experience = (status && status.effectiveExperience) || p.experience;
  const plan = applyPlanSwaps(generateWorkoutPlan({ ...p, experience }), p.planSwaps);
  if (!status) return plan;
  return dep('programWeek').applyProgramWeek(plan, status, p);
}

// The old plan (no program layer): fallback when the program engine fails.
function basePlan(profile) {
  const p = plainProfile(profile);
  return applyPlanSwaps(generateWorkoutPlan(p), p.planSwaps);
}

// The typical base set count per exercise (the most common one over the
// non-cardio days; ties → the lower). The client labels it "sets per exercise".
function typicalSets(plan) {
  const counts = new Map();
  for (const day of (plan && plan.days) || []) {
    if (day.type === 'cardio') continue;
    for (const ex of day.exercises || []) {
      const s = Number(ex.sets);
      if (s > 0) counts.set(s, (counts.get(s) || 0) + 1);
    }
  }
  let best = null;
  for (const [s, n] of counts) {
    if (best === null || n > counts.get(best) || (n === counts.get(best) && s < best)) best = s;
  }
  return best;
}

// Block length and planned deload for a level (D1). A 'maintain' goal never has a
// planned deload (plateau only); its block keeps the same length with one more
// build week instead — the same rule trainingProgram.js applies.
function blockShape(level, profile) {
  const rules = (dep('trainingProgram').BLOCK_RULES || {})[level];
  if (!rules) return { blockLength: null, deloadPlanned: null };
  const maintain = !!profile && profile.goal === 'maintain';
  return { blockLength: rules.buildWeeks + (rules.plannedDeload ? 1 : 0), deloadPlanned: !!rules.plannedDeload && !maintain };
}

// The level the plan uses in block b (C5 helper; falls back to the profile).
function levelForBlock(b, program, profile) {
  const tp = dep('trainingProgram');
  const lvl = typeof tp.experienceForBlock === 'function' ? tp.experienceForBlock(b, program, profile) : null;
  return lvl || profile.experience;
}

// "What changes if you move up a level" — real numbers from the same helpers the
// profile uses, with only `experience` swapped. Null when there is nothing to offer.
function upgradePreview(profile, toLevel) {
  const p = plainProfile(profile);
  const from = p.experience;
  if (!EXPERIENCES.includes(toLevel) || !EXPERIENCES.includes(from)) return null;
  const after = { ...p, experience: toLevel };
  const targetsFrom = computeTargets(p);
  const targetsTo = computeTargets(after);
  const shapeFrom = blockShape(from, p);
  const shapeTo = blockShape(toLevel, p);
  return {
    // Sets per exercise at base (generateWorkoutPlan's experience modifier), e.g. 3 → 4.
    sets: { from: typicalSets(generateWorkoutPlan(p)), to: typicalSets(generateWorkoutPlan(after)) },
    blockLength: { from: shapeFrom.blockLength, to: shapeTo.blockLength },
    deloadPlanned: { from: shapeFrom.deloadPlanned, to: shapeTo.deloadPlanned },
    protein: { from: targetsFrom ? targetsFrom.protein : null, to: targetsTo ? targetsTo.protein : null },
    weeklyWeightTarget: {
      from: p.weight ? calculateWeeklyWeightTarget(p.weight, p.goal, from) : null,
      to: p.weight ? calculateWeeklyWeightTarget(p.weight, p.goal, toLevel) : null,
    },
  };
}

function latestReview(reviews, { undismissedOnly = false } = {}) {
  let best = null;
  for (const r of reviews || []) {
    if (!r || !r.summary) continue;
    if (undismissedOnly && r.dismissedAt) continue;
    if (!best || r.blockIndex > best.blockIndex) best = r;
  }
  return best ? best.summary : null;
}

// PROGRAM (C10): what the client receives.
function programPayload(status, program, profile) {
  if (!status) return null;
  const deload = status.deload || {};
  const plateau = status.plateau || {};
  const upgrade = status.upgrade || {};
  const show = !!upgrade.show;
  const to = upgrade.to || null;
  return {
    started: !!status.started,
    startsAt: status.startsAt || null,
    blockIndex: status.blockIndex,
    weekInBlock: status.weekInBlock,
    blockLength: status.blockLength,
    phase: status.phase || 'build',
    stage: status.stage,
    weekStart: status.weekStart || null,
    nextDeloadWeekStart: status.nextDeloadWeekStart || null,
    deload: {
      planned: !!deload.planned,
      early: !!deload.early,
      suggested: !!deload.suggested,
      canPostpone: !!deload.canPostpone,
      postponed: !!deload.postponed,
    },
    plateau: {
      general: !!plateau.general,
      reason: plateau.reason || null,
      exercises: (plateau.exercises || []).map((e) => ({ name: e.name, targetReps: e.targetReps ?? null })),
    },
    upgrade: {
      show,
      to,
      preview: show && to ? upgradePreview(profile, to) : null,
    },
    review: latestReview(program && program.reviews, { undismissedOnly: true }),
    lastReview: latestReview(program && program.reviews),
  };
}

// ── Block reviews ───────────────────────────────────────────────────────────
// Body-weight history: dated readings from models/WeighIn.js (Dec 2026), picked
// by utils/weighIns.js. Readings exist only from the day the server started
// storing them, so blocks before that get [] and their bodyWeight is null.
async function weighInsBetween(userId, from, to, tz) {
  return dep('weighIns').weighInsForBlock(dep('WeighIn'), userId, from, to, tz);
}

// The block's counted weeks: distinct local weeks of its non-return workouts.
function blockWeeks(blockWorkouts, tz) {
  const weeks = new Set();
  for (const w of blockWorkouts) {
    if ((w.phase || 'build') === 'return') continue;
    weeks.add(localWeekStart(tz, new Date(w.date)).getTime());
  }
  return weeks.size;
}

// The "next block" change codes (C8 vocabulary). 'baseVolume' (back to base sets,
// +1 set from week 3, D3) does not apply to 'maintain', which never adds sets.
function nextBlockChanges({ profile, deloadPlanned, fromExperience, experience }) {
  const out = [];
  if (!profile || profile.goal !== 'maintain') out.push('baseVolume');
  if (deloadPlanned) out.push('deloadPlanned');
  if (fromExperience && experience && fromExperience !== experience) out.push('levelUp');
  return out;
}

// Which ended blocks still have no review (pure). → [blockIndex, ...] ascending.
function missingReviewBlocks(status, program) {
  const done = Math.max(0, Math.floor(Number(status && status.completedBlocks) || 0));
  if (!done) return [];
  const have = new Set(((program && program.reviews) || []).map((r) => r.blockIndex));
  const out = [];
  for (let b = Math.max(1, done - MAX_REVIEWS_PER_PASS + 1); b <= done; b++) if (!have.has(b)) out.push(b);
  return out;
}

async function buildMissingReviews(user, ctx) {
  const missing = missingReviewBlocks(ctx.status, ctx.program);
  if (!missing.length) return ctx;
  const userId = user._id;
  const profile = plainProfile(user.profile);
  const TrainingProgram = dep('TrainingProgram');
  const Workout = dep('Workout');
  const weeklyWeightTarget = profile.weight
    ? calculateWeeklyWeightTarget(profile.weight, profile.goal, profile.experience)
    : null;

  for (const b of missing) {
    const fromExperience = levelForBlock(b, ctx.program, profile);
    const experience = levelForBlock(b + 1, ctx.program, profile);
    const shape = blockShape(experience, profile);
    const blockWorkouts = await Workout.find({ userId, blockIndex: b }, CONTEXT_PROJECTION).sort({ date: 1 }).lean();
    const first = blockWorkouts[0];
    const last = blockWorkouts[blockWorkouts.length - 1];
    const weighIns = first ? await weighInsBetween(userId, first.date, last.date, ctx.tz) : [];
    const isCurrentNext = b + 1 === ctx.status.blockIndex;
    const summary = dep('blockReview').buildBlockReview({
      blockIndex: b,
      workouts: blockWorkouts,
      weeks: blockWeeks(blockWorkouts, ctx.tz),
      workoutsPerWeek: profile.workoutsPerWeek || 4,
      weighIns,
      weeklyWeightTarget,
      nextBlock: {
        blockIndex: b + 1,
        blockLength: isCurrentNext ? ctx.status.blockLength : shape.blockLength,
        deloadPlanned: shape.deloadPlanned,
        experience,
        fromExperience,
        changes: nextBlockChanges({ profile, deloadPlanned: shape.deloadPlanned, fromExperience, experience }),
      },
      now: ctx.now,
    });
    // Guarded push: a review for block b is stored once, whatever races.
    await TrainingProgram.updateOne(
      { userId, 'reviews.blockIndex': { $ne: b } },
      { $push: { reviews: { blockIndex: b, createdAt: ctx.now, dismissedAt: null, summary } } }
    );
  }
  const program = await TrainingProgram.findOne({ userId }).lean();
  return { ...ctx, program: program || ctx.program };
}

// Create the reviews of ended blocks that have none (idempotent). Returns the
// context with the refreshed program document.
async function ensureReviews(user, ctx, { locked = false } = {}) {
  if (!missingReviewBlocks(ctx.status, ctx.program).length) return ctx;
  if (locked) return buildMissingReviews(user, ctx);
  return withUserLock(user._id, () => buildMissingReviews(user, ctx));
}

// Store a patch on the program document and return the refreshed context.
async function applyProgramPatch(user, ctx, patch) {
  let program = ctx.program;
  if (patch && Object.keys(patch).length) {
    program = await dep('TrainingProgram').findOneAndUpdate(
      { userId: user._id },
      { $set: patch },
      { new: true, lean: true }
    );
  }
  return refreshContext(ctx, { program, profile: user.profile });
}

// The user's answer to a deload (C5): 'postpone' | 'start'.
// → { ok: true, patch } | { ok: false, code }
function deloadDecision(ctx, action) {
  const tp = dep('trainingProgram');
  return action === 'postpone'
    ? tp.postponeDeload(ctx.program, ctx.status)
    : tp.acceptDeload(ctx.program, ctx.status);
}

// The user's answer to a level-upgrade offer (C5). → { patch, experience }
function upgradeDecision(ctx, accept) {
  return dep('trainingProgram').respondUpgrade(ctx.program, ctx.status, !!accept) || { patch: {}, experience: null };
}

// Mark the review of block `blockIndex` dismissed (first dismissal wins).
// → the refreshed context, or null when there is no such review.
async function dismissReview(user, ctx, blockIndex) {
  const has = ((ctx.program && ctx.program.reviews) || []).some((r) => r.blockIndex === blockIndex);
  if (!has) return null;
  const TrainingProgram = dep('TrainingProgram');
  await TrainingProgram.updateOne(
    { userId: user._id },
    { $set: { 'reviews.$[r].dismissedAt': ctx.now } },
    { arrayFilters: [{ 'r.blockIndex': blockIndex, 'r.dismissedAt': null }] }
  );
  const program = await TrainingProgram.findOne({ userId: user._id }).lean();
  return refreshContext(ctx, { program, profile: user.profile });
}

// The program part of a profile-style response: { program, workoutPlan, ctx }.
// If the program engine fails, the route still answers with the old plan and
// program null (client 1.3.10 never reads `program`).
async function programBundle(user, { now = new Date(), locked = false, reviews = true } = {}) {
  try {
    let ctx = await getProgramContext(user, { now });
    if (reviews) {
      // A failing review must not take the rest of the program down with it.
      try {
        ctx = await ensureReviews(user, ctx, { locked });
      } catch (err) {
        logError('Block review error:', err);
      }
    }
    return bundleFromContext(user, ctx);
  } catch (err) {
    logError('Training program error:', err);
    return { program: null, workoutPlan: basePlan(user.profile), ctx: null };
  }
}

function bundleFromContext(user, ctx) {
  return {
    program: programPayload(ctx.status, ctx.program, user.profile),
    workoutPlan: planForUser(user.profile, ctx.status),
    ctx,
  };
}

module.exports = {
  // contract names
  getProgramContext,
  planForUser,
  programPayload,
  ensureReviews,
  // helpers used by the routes
  programBundle,
  bundleFromContext,
  refreshContext,
  applyProgramPatch,
  stampForWorkout,
  deloadDecision,
  upgradeDecision,
  dismissReview,
  loadOrCreateProgram,
  findProgram,
  basePlan,
  localWeekStart,
  nextLocalSunday,
  // pure parts (tested)
  initialProgramFields,
  upgradePreview,
  missingReviewBlocks,
  blockWeeks,
  typicalSets,
  nextBlockChanges,
  CONTEXT_PROJECTION,
  CONTEXT_MAX_WORKOUTS,
  // tests only
  setDeps,
};
