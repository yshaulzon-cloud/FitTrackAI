// Dynamic tests for the training program (docs/training-progression.md). LOCAL ONLY.
// Covers what the pure unit tests can't: the routes, the stored TrainingProgram document, and that
// export / reset-data / account deletion include the program state (task 12).
//
// Run against the isolated server (in-memory MongoDB, never production):
//   MMS_DIR=C:/areto-tools MONGOMS_DOWNLOAD_DIR=C:/areto-tools/bin node scripts/local-isolated-server.mjs
//   node scripts/program-local-tests.mjs            (TARGET=http://localhost:3001 by default)
const B = process.env.TARGET || 'http://localhost:3001';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(B)) { console.error('refusing: target is not localhost'); process.exit(2); }

let pass = 0; let fail = 0;
const ok = (cond, msg, extra) => {
  if (cond) { pass++; console.log('  ok  ', msg); } else { fail++; console.log('  FAIL', msg, extra ?? ''); }
};
async function call(method, path, { token, body } = {}) {
  const r = await fetch(B + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch { /* empty body */ }
  return { status: r.status, body: j };
}
async function newUser(tag) {
  const email = `prog-${tag}-${Date.now()}@areto.test`;
  const r = await call('POST', '/auth/register', { body: { email, password: 'Preview123!' } });
  const token = r.body?.token;
  await call('POST', '/user/onboarding', { token, body: { name: 'Prog ' + tag, age: 30, height: 172, weight: 74, gender: 'male', goal: 'bulk', workoutsPerWeek: 4, experience: 'beginner', equipment: ['dumbbells', 'barbell', 'machines'], timezone: 'Asia/Jerusalem' } });
  return token;
}

console.log('new user → first workout');
const t = await newUser('a');
let p = await call('GET', '/user/profile', { token: t });
ok(p.status === 200 && p.body.program && p.body.program.started === false, 'profile has program, not started before the first workout');
ok(p.body.workoutPlan && p.body.nutrition && p.body.profile, 'old profile fields still present');
const day = p.body.workoutPlan.days[0];
const [e0, e1] = day.exercises;
const done = await call('POST', '/workout/complete', { token: t, body: {
  dayName: day.day, location: 'gym', durationMinutes: 45,
  exercises: [
    { name: e1.name, muscleGroup: e1.muscleGroup, mode: 'reps', sets: 3, reps: e1.reps, setLog: [1, 2, 3].map(() => ({ reps: 10, weight: 40, done: true })) },
    // the original exercise of an "easier version" swap: a placeholder carrying the flag (task 4)
    { name: e0.name, muscleGroup: e0.muscleGroup, mode: 'reps', sets: 0, reps: e0.reps, setLog: [], tooHard: true },
  ],
} });
ok(done.status === 201, 'complete with a tooHard placeholder → 201', done.status);
ok(done.body?.phase === 'build' && done.body?.blockIndex === 1, 'server stamps phase build / block 1', `${done.body?.phase} ${done.body?.blockIndex}`);
ok(done.body?.exercises?.find((x) => x.name === e0.name)?.tooHard === true, 'tooHard saved');
ok(done.body?.totalVolume === 1200, 'placeholder adds no volume', done.body?.totalVolume);
ok(done.body?.program?.started === true, 'response has program, now started');
const perf = await call('POST', '/workout/performance', { token: t, body: { names: [e0.name, e1.name] } });
ok(perf.body?.performances?.[e1.name]?.recent?.[0]?.targetReps === e1.reps, '/performance returns targetReps');
ok(!perf.body?.performances?.[e0.name], 'placeholder-only exercise left out of /performance (old-client safe)');
ok((await call('POST', '/workout/complete', { token: t, body: { exercises: [{ name: 'x', tooHard: 'yes' }] } })).status === 400, 'tooHard must be boolean');
const prog = await call('GET', '/workout/progress?weeks=26', { token: t });
ok(prog.status === 200 && prog.body.weeks === 26 && Array.isArray(prog.body.muscleVolume), '/workout/progress shape');
ok((await call('GET', '/workout/progress?weeks=7', { token: t })).status === 400, 'invalid weeks → 400 (security round 3: bounded query values)');

console.log('experience and program actions');
const before = p.body.nutrition.macros.protein;
const up = await call('PUT', '/user/profile', { token: t, body: { experience: 'intermediate' } });
ok(up.status === 200 && up.body.profile.experience === 'intermediate' && up.body.program, 'PUT /user/profile accepts experience, returns program');
ok(up.body.nutrition.macros.protein !== before, 'protein target recomputed', `${before} → ${up.body.nutrition.macros.protein}`);
ok((await call('PUT', '/user/profile', { token: t, body: { experience: 'pro' } })).status === 400, 'invalid experience → 400');
const pp = await call('POST', '/user/program/deload', { token: t, body: { action: 'postpone' } });
ok(pp.status === 400 && pp.body.message === 'cannotPostpone' && !pp.body.messageHe, 'postpone outside a light week → 400 cannotPostpone');
ok((await call('POST', '/user/program/deload', { token: t, body: { action: 'nope' } })).status === 400, 'unknown deload action → 400');

console.log('dated weigh-ins (models/WeighIn.js)');
let wi = (await call('GET', '/user/export', { token: t })).body?.weighIns;
ok(Array.isArray(wi) && wi.length === 1 && wi[0].weight === 74 && wi[0].source === 'onboarding' && !('userId' in wi[0]), 'onboarding stores the first weigh-in', JSON.stringify(wi));
await call('PUT', '/user/profile', { token: t, body: { weight: 74, goal: 'cut' } });
wi = (await call('GET', '/user/export', { token: t })).body?.weighIns;
ok(wi?.length === 1, 'the same weight re-sent with a goal change is not a new weigh-in', JSON.stringify(wi));
await call('PUT', '/user/profile', { token: t, body: { weight: 73.4 } });
await call('PUT', '/user/profile', { token: t, body: { weight: 73.1 } });
wi = (await call('GET', '/user/export', { token: t })).body?.weighIns;
ok(wi?.length === 1 && wi[0].weight === 73.1 && wi[0].source === 'profile', 'one weigh-in per local day, the last value wins', JSON.stringify(wi));
ok((await call('PUT', '/user/profile', { token: t, body: { weight: 20 } })).status === 400, 'invalid weight → 400, nothing stored');

console.log('export / reset / delete (task 12)');
const ex = await call('GET', '/user/export', { token: t });
ok(ex.body?.trainingProgram && ex.body.trainingProgram.startedAt, 'export includes trainingProgram');
ok(!('userId' in (ex.body?.trainingProgram || {})), 'export strips userId from trainingProgram');
const rs = await call('POST', '/user/reset-data', { token: t });
ok(rs.status === 200 && rs.body.deleted?.trainingProgram === 1, 'reset-data deletes trainingProgram', JSON.stringify(rs.body?.deleted));
ok(rs.body.deleted?.weighIns === 1, 'reset-data deletes weigh-ins', JSON.stringify(rs.body?.deleted));
ok((await call('GET', '/user/export', { token: t })).body?.weighIns?.length === 0, 'no weigh-ins left after reset');
const t2 = await newUser('b');
await call('GET', '/user/profile', { token: t2 }); // creates the program document lazily
ok((await call('GET', '/user/export', { token: t2 })).body?.trainingProgram, 'second user has a program document');
const del = await call('DELETE', '/user/account', { token: t2, body: { confirm: 'DELETE' } });
ok(del.status === 200, 'account deletion ok (TrainingProgram and WeighIn are in the cascade, routes/user.js)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
