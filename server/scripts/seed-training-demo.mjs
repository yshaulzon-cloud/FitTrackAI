// Seeds 16 weeks of realistic training data for one demo user, for checking the Journey cards
// (task 11: "התוכנית שלך", "הכוח שלך", "נפח שבועי לשריר") and the block summary (task 10).
//
// ISOLATED LOCAL SERVER ONLY. It refuses to run unless the MongoDB URI points at 127.0.0.1 /
// localhost / ::1 AND the database is areto_local_test (what scripts/local-isolated-server.mjs
// prints), and unless the API is on localhost too. It never reads server/.env.
//
// Usage (start the isolated server first; it prints the MONGO_URI line):
//   node scripts/seed-training-demo.mjs --mongo "mongodb://127.0.0.1:<port>/areto_local_test" [--api http://localhost:3012] [--empty]
//   (or MONGO_URI=... API_URL=... node scripts/seed-training-demo.mjs)
//
// What it creates:
// - demo-progress@areto.test (intermediate, bulk, 4×/week, Asia/Jerusalem), created through the real
//   API (POST /auth/register, or /auth/login when it already exists, then POST /user/onboarding).
// - Its workouts, inserted directly (any earlier ones of this user are replaced), on the exercises of
//   generateWorkoutPlan for that profile, 16 local weeks with the current week the last:
//     weeks 0–4   block 1 build (weights rise in the same rep range, R1)     week 5   block 1 deload (R5)
//     weeks 6–8   block 2 build                                              weeks 9–10 a 2-week break
//     week 11     'return' week (−10%, not counted in the block, D2)        weeks 12–13 block 2 build
//     week 14     block 2 deload                                             week 15  block 3, week 1 (only days already past)
//   Intermediate block = 5 build + 1 deload (D1). Two weeks have fewer workouts than planned.
// - A TrainingProgram doc (C4): startedAt = local Sunday of week 0; block 1's review is stored (already
//   dismissed); block 2 has ended with no review yet, so the server creates it on the next GET /user/profile.
// - Body data: the app keeps no dated body-weight history (only profile.weight, overwritten by
//   PUT /user/profile), so the weight is updated once through PUT /user/profile and two dated waist
//   measurements (the only dated body records, Measurement) are inserted.
// - --empty: also demo-empty@areto.test, onboarded, with no workouts (empty states).
// The passwords are test values for the local server only (below).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(here, '..');
const require = createRequire(path.join(serverDir, 'package.json'));

const DEMO = { email: 'demo-progress@areto.test', password: 'DemoProgress2026' };
const EMPTY = { email: 'demo-empty@areto.test', password: 'DemoEmpty2026' };
const TZ = 'Asia/Jerusalem';
const PROFILE = {
  age: 29, height: 178, weight: 76, gender: 'male', goal: 'bulk',
  workoutsPerWeek: 4, experience: 'intermediate', timezone: TZ,
};
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const DB_NAME = 'areto_local_test';

// ── Arguments and the hard local-only guard ─────────────────────────────────
function argValue(name) {
  const i = process.argv.indexOf(name);
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`${name}=`));
  return eq ? eq.slice(name.length + 1) : null;
}
function refuse(msg) {
  console.error(`REFUSED: ${msg}`);
  process.exit(2);
}

const mongoUri = argValue('--mongo') || process.env.MONGO_URI || '';
const apiUrl = (argValue('--api') || process.env.API_URL || 'http://localhost:3001').replace(/\/+$/, '');
const withEmpty = process.argv.includes('--empty');

if (!mongoUri) refuse('no MongoDB URI. Pass --mongo "mongodb://127.0.0.1:<port>/areto_local_test" or MONGO_URI.');
if (!/^mongodb:\/\//i.test(mongoUri)) refuse('only a plain mongodb:// URI to the local in-memory server is allowed (no mongodb+srv).');
{
  const rest = mongoUri.replace(/^mongodb:\/\//i, '');
  if (rest.includes('@')) refuse('the local test server has no credentials; a URI with a user name is not local.');
  const slash = rest.indexOf('/');
  const hostPart = slash === -1 ? rest : rest.slice(0, slash);
  const dbPart = slash === -1 ? '' : rest.slice(slash + 1).split('?')[0];
  const hosts = hostPart.split(',').map((h) => (h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0]).toLowerCase());
  if (!hosts.length || !hosts.every((h) => LOCAL_HOSTS.has(h))) refuse(`MongoDB host must be 127.0.0.1 / localhost, got "${hostPart}".`);
  if (dbPart !== DB_NAME) refuse(`database must be ${DB_NAME}, got "${dbPart || '(none)'}".`);
}
{
  let u;
  try { u = new URL(apiUrl); } catch { refuse(`API_URL is not a URL: ${apiUrl}`); }
  if (!LOCAL_HOSTS.has(u.hostname.toLowerCase())) refuse(`API must be on localhost, got "${u.hostname}".`);
}

// ── Project code (read only) ────────────────────────────────────────────────
const mongoose = require('mongoose');
const { generateWorkoutPlan } = require('./utils/calculations.js');
const { startOfUserDay, startOfUserDayOffset } = require('./utils/dates.js');
const { buildBlockReview } = require('./utils/blockReview.js');
const { weekStartOf } = require('./utils/trainingProgress.js');
const { pickBlockWeighIns } = require('./utils/weighIns.js');

// ── API helpers ─────────────────────────────────────────────────────────────
async function call(method, route, body, token) {
  const res = await fetch(`${apiUrl}${route}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data };
}

async function ensureUser({ email, password }, profile, weightNow) {
  let r = await call('POST', '/auth/register', { email, password });
  let how = 'registered';
  if (r.status !== 201) {
    r = await call('POST', '/auth/login', { email, password });
    how = 'reused (login)';
    if (r.status !== 200) throw new Error(`cannot register or log in ${email}: ${r.status} ${JSON.stringify(r.data)}`);
  }
  const token = r.data.token;
  const userId = r.data.user && (r.data.user.id || r.data.user._id);
  const ob = await call('POST', '/user/onboarding', profile, token);
  if (ob.status >= 300) throw new Error(`onboarding failed for ${email}: ${ob.status} ${JSON.stringify(ob.data)}`);
  if (weightNow) {
    const up = await call('PUT', '/user/profile', { weight: weightNow }, token);
    if (up.status >= 300) throw new Error(`profile update failed: ${up.status} ${JSON.stringify(up.data)}`);
  }
  return { token, userId, how };
}

// ── Demo training data ──────────────────────────────────────────────────────
// Starting top weights (kg) by the English name; the plan's names are "Hebrew (English)".
const START_KG = {
  'bench press': 60, 'barbell row': 55, 'overhead press': 37.5, 'bicep curl': 12, 'tricep pushdown': 22.5,
  squat: 80, 'romanian deadlift': 70, 'leg press': 120, 'leg curl': 35, 'calf raise': 60,
  'incline db press': 22, 'lateral raise': 8, 'cable row': 50, 'pec fly': 40, 'rear delt fly': 6,
  'hammer curl': 12, lunges: 14, 'leg extension': 40,
};
const BODYWEIGHT = new Set(['pull ups', 'plank']);
const LOWER = new Set(['squat', 'romanian deadlift', 'leg press', 'lunges']);
const english = (name) => ((name.match(/\(([^)]+)\)/) || [])[1] || name).toLowerCase();
const parseRange = (s) => {
  const m = String(s || '').match(/(\d+)\s*[-–]\s*(\d+)/);
  return m ? { min: +m[1], max: +m[2] } : { min: 8, max: 12 };
};
const roundTo = (x, step) => Math.max(step, Math.round(x / step) * step);
const stepFor = (key, kg) => (kg < 10 ? 1 : (kg < 25 && !LOWER.has(key) ? 2 : 2.5));

// The week plan of each block-week. idx: 0..15. day offsets (Sun=0) per planned day.
const WEEKS = [
  ...[0, 1, 2, 3, 4].map((i) => ({ phase: 'build', block: 1, buildN: i })),
  { phase: 'deload', block: 1 },
  ...[0, 1, 2].map((i) => ({ phase: 'build', block: 2, buildN: 5 + i })),
  { phase: 'break' }, { phase: 'break' },
  { phase: 'return', block: 2 },
  ...[0, 1].map((i) => ({ phase: 'build', block: 2, buildN: 8 + i })),
  { phase: 'deload', block: 2 },
  { phase: 'build', block: 3, buildN: 10 },
];
const DAY_OFFSETS = [0, 1, 3, 4]; // Sun, Mon, Wed, Thu
const SHORT_WEEKS = { 3: [0, 1, 3], 7: [0, 3] }; // fewer workouts than planned

function setsFor(ex, week, lastBuildKg) {
  const key = english(ex.name);
  const range = parseRange(ex.reps);
  const timed = /שניות|sec/i.test(String(ex.reps));
  let count = ex.sets;
  if (week.phase === 'deload') count = Math.max(1, Math.ceil(ex.sets / 2));
  if (timed) {
    const sec = week.phase === 'deload' ? range.min : Math.min(range.max, range.min + 5 * ((week.buildN || 0) % 4));
    return { mode: 'time', setLog: Array.from({ length: count }, () => ({ reps: 0, weight: null, durationSec: sec, done: true })) };
  }
  if (BODYWEIGHT.has(key)) {
    const reps = week.phase === 'deload' ? range.min : Math.min(range.max, range.min + (week.buildN || 0) % 4);
    return { mode: 'reps', setLog: Array.from({ length: count }, () => ({ reps, weight: null, durationSec: null, done: true })) };
  }
  // Higher rep ranges of the same exercise use a lighter load, as a real lifter would.
  const base = START_KG[key] ?? 20;
  const start = roundTo(base * (range.min >= 12 ? 0.75 : range.min >= 10 ? 0.85 : 1), stepFor(key, base));
  const slot = `${ex.name}|${ex.reps}`;
  let kg;
  let reps;
  if (week.phase === 'build') {
    // R1 rhythm: two sessions at the top of the range, then one step up and back to the bottom.
    const pair = Math.floor(week.buildN / 2);
    const stepPct = LOWER.has(key) ? 0.05 : 0.025;
    kg = start;
    for (let i = 0; i < pair; i++) {
      const step = stepFor(key, kg);
      kg = Math.max(kg + step, roundTo(kg * (1 + stepPct), step)); // at least one real step (D8)
    }
    reps = week.buildN % 2 === 0 ? Math.max(range.min, range.max - 2) : range.max;
    lastBuildKg.set(slot, kg);
  } else {
    const last = lastBuildKg.get(slot) ?? start;
    kg = roundTo(last * 0.9, stepFor(key, last)); // deload (R5) and return (D2): ~10% lighter
    reps = week.phase === 'deload' ? range.min : Math.max(range.min, range.max - 2);
  }
  const setLog = Array.from({ length: count }, (_, i) => ({
    reps: week.phase === 'build' && i === count - 1 && count > 2 ? Math.max(range.min, reps - 1) : reps,
    weight: kg, durationSec: null, done: true,
  }));
  return { mode: 'reps', setLog };
}

function buildWorkouts(userId, plan, now) {
  const thisWeek = weekStartOf(TZ, now);
  const week0 = startOfUserDayOffset(TZ, -7 * 15, new Date(thisWeek.getTime() + 12 * 3600e3));
  const lastBuildKg = new Map();
  const docs = [];
  WEEKS.forEach((week, w) => {
    if (week.phase === 'break') return;
    const offsets = SHORT_WEEKS[w] || DAY_OFFSETS;
    offsets.forEach((off) => {
      const dayIdx = DAY_OFFSETS.indexOf(off);
      const day = plan.days[dayIdx % plan.days.length];
      // 18:30 local on that day
      const localMidnight = startOfUserDayOffset(TZ, w * 7 + off, new Date(week0.getTime() + 12 * 3600e3));
      const date = new Date(localMidnight.getTime() + 18.5 * 3600e3);
      if (date > now) return;
      const exercises = day.exercises.map((ex) => {
        const { mode, setLog } = setsFor(ex, week, lastBuildKg);
        return {
          _id: new mongoose.Types.ObjectId(), name: ex.name, sets: setLog.length, reps: ex.reps,
          muscleGroup: ex.muscleGroup, mode, setLog, tooHard: false,
        };
      });
      const totalVolume = exercises.reduce((s, e) => s + e.setLog.reduce((a, x) => a + (x.weight || 0) * (x.reps || 0), 0), 0);
      docs.push({
        userId, date, completed: true, dayName: day.day, location: 'gym', exercises,
        phase: week.phase, blockIndex: week.block, totalVolume: Math.round(totalVolume),
        caloriesBurned: 320, durationMinutes: 60, createdAt: date, updatedAt: date, __v: 0,
      });
    });
  });
  return { docs, week0 };
}

// ── Main ────────────────────────────────────────────────────────────────────
const now = new Date();
console.log(`API ${apiUrl}\nMongoDB ${mongoUri}`);
const demo = await ensureUser(DEMO, PROFILE, 77.8);
console.log(`user ${DEMO.email}: ${demo.how}, id ${demo.userId}`);
let empty = null;
if (withEmpty) {
  empty = await ensureUser(EMPTY, { ...PROFILE, goal: 'maintain', experience: 'beginner', workoutsPerWeek: 3, weight: 68 });
  console.log(`user ${EMPTY.email}: ${empty.how}, id ${empty.userId}`);
}

await mongoose.connect(mongoUri);
const conn = mongoose.connection;
if (conn.db.databaseName !== DB_NAME) refuse(`connected database is ${conn.db.databaseName}`);
const userId = new mongoose.Types.ObjectId(String(demo.userId));
const workoutsCol = conn.db.collection('workouts');
const programsCol = conn.db.collection('trainingprograms');
const measurementsCol = conn.db.collection('measurements');
const weighInsCol = conn.db.collection('weighins');

const plan = generateWorkoutPlan(PROFILE);
const { docs, week0 } = buildWorkouts(userId, plan, now);
const removed = await workoutsCol.deleteMany({ userId });
if (docs.length) await workoutsCol.insertMany(docs);

// Dated weigh-ins (models/WeighIn.js): one a week on Sunday, 76 → 77.8 kg
// (a slow bulk), the last one today. Replaces the readings the API calls above
// stored for today.
await weighInsCol.deleteMany({ userId });
const weighIns = [];
for (let w = 0; ; w++) {
  const d = startOfUserDayOffset(TZ, 7 * w, new Date(week0.getTime() + 12 * 3600e3));
  if (d > now) break;
  weighIns.push({ day: d, weight: Math.round((76 + (1.8 * w) / WEEKS.length) * 10) / 10 });
}
const today = startOfUserDay(TZ, now);
if (weighIns.length && weighIns[weighIns.length - 1].day.getTime() === today.getTime()) weighIns.pop();
weighIns.push({ day: today, weight: 77.8 });
await weighInsCol.insertMany(weighIns.map((x) => ({ userId, day: x.day, weight: x.weight, source: 'profile', createdAt: x.day, updatedAt: x.day, __v: 0 })));

// Block 1 review, as programService would have stored it, already dismissed.
const block1 = docs.filter((d) => d.blockIndex === 1);
const block1End = block1[block1.length - 1].date;
const review1 = buildBlockReview({
  blockIndex: 1,
  workouts: block1,
  weeks: 6,
  workoutsPerWeek: PROFILE.workoutsPerWeek,
  weighIns: pickBlockWeighIns(weighIns, block1[0].date, block1End, { tz: TZ }),
  weeklyWeightTarget: null,
  nextBlock: { blockIndex: 2, blockLength: 6, deloadPlanned: true, experience: 'intermediate', goal: PROFILE.goal },
  now: new Date(block1End.getTime() + 2 * 86400000),
});
const reviewCreated = new Date(review1.createdAt);
await programsCol.deleteMany({ userId });
await programsCol.insertOne({
  userId,
  startedAt: week0,
  deloadPostponedBlock: null,
  deloadAcceptedWeek: null,
  upgradeOffer: { level: null, status: 'none', fromLevel: null, respondedAtBlock: null, effectiveBlock: null },
  reviews: [{ blockIndex: 1, createdAt: reviewCreated, dismissedAt: new Date(reviewCreated.getTime() + 3600e3), summary: review1 }],
  createdAt: week0, updatedAt: now, __v: 0,
});

// Two dated waist measurements (the only dated body records the app keeps).
await measurementsCol.deleteMany({ userId, notes: 'seed-training-demo' });
const waist = [
  { value: 82, at: new Date(week0.getTime() + 86400000) },
  { value: 83, at: startOfUserDayOffset(TZ, -3, startOfUserDay(TZ, now)) },
];
await measurementsCol.insertMany(waist.map((m) => ({
  userId, type: 'waist', value: m.value, unit: 'cm', notes: 'seed-training-demo', createdAt: m.at, updatedAt: m.at, __v: 0,
})));

if (empty) {
  const emptyId = new mongoose.Types.ObjectId(String(empty.userId));
  const e1 = await workoutsCol.deleteMany({ userId: emptyId });
  console.log(`empty user: removed ${e1.deletedCount} workouts (kept none)`);
}

// ── Report ──
const byWeek = new Map();
for (const d of docs) {
  const k = new Date(weekStartOf(TZ, d.date).getTime() + 12 * 3600e3).toISOString().slice(0, 10);
  const v = byWeek.get(k) || { n: 0, phase: d.phase, block: d.blockIndex };
  v.n += 1;
  byWeek.set(k, v);
}
console.log(`\nworkouts: removed ${removed.deletedCount} old, inserted ${docs.length} (${TZ})`);
WEEKS.forEach((week, w) => {
  const ws = startOfUserDayOffset(TZ, 7 * w, new Date(week0.getTime() + 12 * 3600e3));
  const k = new Date(weekStartOf(TZ, ws).getTime() + 12 * 3600e3).toISOString().slice(0, 10);
  const v = byWeek.get(k);
  console.log(`  week ${String(w).padStart(2)} (${k}): ${week.phase.padEnd(6)} block ${week.block ?? '-'}  workouts ${v ? v.n : 0}`);
});
console.log(`trainingProgram: startedAt ${week0.toISOString()}, review of block 1 stored (dismissed); block 2 ended, review created by the server on GET /user/profile`);
console.log(`block 1 review: ${review1.workoutsDone}/${review1.workoutsPlanned} (${review1.adherencePct}%), weight increases ${review1.weightIncreases}, main lifts ${review1.mainLifts.map((m) => `${english(m.name)} ${m.changePct}%`).join(', ')}`);
console.log(`body: profile weight 76 → 77.8 via PUT /user/profile; ${weighIns.length} weekly weigh-ins, 2 waist measurements inserted`);
console.log(`log in as ${DEMO.email}${empty ? ` (empty states: ${EMPTY.email})` : ''}; passwords are in this script.`);
await mongoose.disconnect();
