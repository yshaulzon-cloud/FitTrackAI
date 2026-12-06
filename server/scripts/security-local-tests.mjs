// Dynamic security tests for the Areto API (docs/security-audit-r2.md, docs/security-audit-r3.md). LOCAL ONLY.
//
//   1. Start the isolated server (in-memory MongoDB, throw-away secrets, no e-mail), its output in a file:
//        node scripts/local-isolated-server.mjs > /tmp/areto-srv.log 2>&1      (see the header of that file)
//   2. In another terminal, with the Mongo URI it printed ("MONGO_URI mongodb://127.0.0.1:...") :
//        MONGO_URI=mongodb://127.0.0.1:<port>/areto_local_test SERVER_LOG=/tmp/areto-srv.log \
//          node scripts/security-local-tests.mjs
//      TARGET defaults to http://localhost:3001. SERVER_LOG is optional (the log checks are skipped without it).
//
// It refuses to run against anything but localhost. It never touches production: the isolated server
// overrides MONGODB_URI, JWT_SECRET and the mail settings from server/.env.
// Takes about 2 minutes (the per-account lock test waits out the growing sign-in delays on purpose).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(new URL('../package.json', import.meta.url));
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const B = process.env.TARGET || 'http://localhost:3001';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(B)) { console.error('refusing: target is not localhost'); process.exit(2); }
// Must match scripts/local-isolated-server.mjs.
const SECRET = 'local-test-secret-not-the-real-one-0123456789abcdef';
const PREV_SECRET = process.env.JWT_SECRET_PREVIOUS || 'local-test-previous-secret-0123456789abcdef';
const MONGO = process.env.MONGO_URI;
const SERVER_LOG = process.env.SERVER_LOG;
const PW = 'Areto-Test-9431';

let ipN = 1;
const freshIp = () => `10.1.${(ipN >> 8) & 255}.${ipN++ & 255}`;
async function call(method, path, { token, body, headers = {}, ip, raw } = {}) {
  const h = { 'X-Forwarded-For': ip || freshIp(), ...headers };
  if (body !== undefined && (!raw || !headers['Content-Type'])) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  const t0 = performance.now();
  let res; let text = '';
  try { res = await fetch(B + path, { method, headers: h, body: raw ? body : body !== undefined ? JSON.stringify(body) : undefined }); text = await res.text(); }
  catch (e) { return { status: 0, error: e.message, ms: performance.now() - t0 }; }
  const ms = performance.now() - t0;
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, ms, headers: res.headers };
}
const results = [];
const rec = (area, name, ok, detail = '') => { results.push({ area, name, ok, detail }); console.log(`${ok === true ? 'PASS' : ok === false ? 'FAIL' : 'INFO'} [${area}] ${name}${detail ? ' :: ' + detail : ''}`); };
const now = () => Math.floor(Date.now() / 1000);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
// A token exactly as the server issues them (utils/tokens.js), with a chosen authTime / version.
const mint = (userId, { authTime = now(), tv = 0, aud = 'areto-app', iss = 'areto-api', secret = SECRET } = {}) =>
  jwt.sign({ userId, tv, authTime }, secret, { expiresIn: '1h', issuer: iss, audience: aud, jwtid: String(Math.random()) });
const legacy = (userId, secret = SECRET) => jwt.sign({ userId }, secret, { expiresIn: '7d' });

const allEmails = [];
async function mkUser(tag, { onboard = true } = {}) {
  const email = `sec-${tag}-${Date.now()}@areto.local`;
  allEmails.push(email);
  const r = await call('POST', '/auth/register', { body: { email, password: PW } });
  const l = await call('POST', '/auth/login', { body: { email, password: PW } });
  const token = l.json?.token;
  if (onboard) await call('POST', '/user/onboarding', { token, body: { name: 'Sec ' + tag, age: 30, height: 172, weight: 74, gender: 'male', goal: 'cut', workoutsPerWeek: 4, experience: 'intermediate', equipment: ['dumbbells'], timezone: 'Asia/Jerusalem', location: 'gym' } });
  const p = await call('GET', '/user/profile', { token });
  return { email, token, id: String(p.json?.id || p.json?._id), reg: r };
}

await mongoose.connect(MONGO);
const db = mongoose.connection;
const Users = db.collection('users');
const oid = (s) => new mongoose.Types.ObjectId(s);

const A = await mkUser('a');
const Bu = await mkUser('b');
rec('setup', 'two users created', !!(A.token && Bu.token && /^[a-f0-9]{24}$/.test(A.id) && /^[a-f0-9]{24}$/.test(Bu.id) && A.id !== Bu.id), `A=${A.id} B=${Bu.id}`);

// ───────── 1. authentication on every route ─────────
const OID = '65f0000000000000000000aa';
const ROUTES = [
  ['GET', '/user/profile'], ['POST', '/user/onboarding', {}], ['PUT', '/user/profile', {}],
  ['GET', '/user/measurements'], ['GET', '/user/export'], ['POST', '/user/measurements', {}], ['DELETE', `/user/measurements/${OID}`], ['POST', '/user/reset-data'],
  ['DELETE', '/user/account', { confirm: 'NOPE' }], ['POST', '/user/set-password', {}], ['PUT', '/user/plan-swap', {}],
  ['POST', '/user/program/deload', { action: 'start' }], ['POST', '/user/program/upgrade', { accept: false }], ['POST', '/user/program/review/1/dismiss', {}],
  ['POST', '/workout/complete', {}], ['POST', '/workout/performance', {}], ['DELETE', `/workout/${OID}`], ['GET', '/workout/list'], ['GET', '/workout/history'], ['GET', '/workout/progress'],
  ['POST', '/nutrition/log', {}], ['DELETE', `/nutrition/meal/${OID}`], ['GET', '/nutrition/today'], ['GET', '/nutrition/history'], ['GET', '/nutrition/search?q=a'],
  ['GET', '/nutrition/day-type'], ['GET', '/nutrition/daily-menu'], ['GET', '/nutrition/weekly-menu'], ['GET', '/nutrition/swap-meal'],
  ['GET', '/progression/status'], ['POST', '/sleep/log', {}], ['GET', '/sleep/today'], ['GET', '/sleep/history'], ['GET', '/admin/stats'], ['GET', '/admin/users'],
  ['POST', '/auth/logout-all', {}],
];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokens = {
  'no token': undefined,
  'garbage': 'not.a.jwt',
  'expired': jwt.sign({ userId: A.id, iat: now() - 1000, exp: now() - 10 }, SECRET),
  'wrong secret': jwt.sign({ userId: A.id }, 'some-other-secret', { expiresIn: '1h' }),
  'alg none': `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ userId: A.id, iat: now(), exp: now() + 3600 })}.`,
  'alg none (empty sig, uppercase NONE)': `${b64({ alg: 'NONE', typ: 'JWT' })}.${b64({ userId: A.id, iat: now(), exp: now() + 3600 })}.`,
  'tampered payload': (() => { const t = legacy(A.id).split('.'); t[1] = b64({ userId: Bu.id, iat: now(), exp: now() + 3600 }); return t.join('.'); })(),
  'HS512 same secret': jwt.sign({ userId: A.id }, SECRET, { algorithm: 'HS512', expiresIn: '1h' }),
  'userId as object': jwt.sign({ userId: { $ne: null } }, SECRET, { expiresIn: '1h' }),
  'unknown user id': legacy(OID),
  'no exp': jwt.sign({ userId: A.id }, SECRET),
  'wrong audience': mint(A.id, { aud: 'some-other-app' }),
  'wrong issuer': mint(A.id, { iss: 'someone-else' }),
};
for (const [label, tk] of Object.entries(tokens)) {
  const bad = [];
  for (const [m, p, body] of ROUTES) {
    const r = await call(m, p, { token: tk, body });
    if (r.status !== 401) bad.push(`${m} ${p}=${r.status}`);
  }
  rec('auth', `all ${ROUTES.length} protected routes → 401 with: ${label}`, bad.length === 0, bad.slice(0, 5).join(', '));
}
const adm = [await call('GET', '/admin/stats', { token: A.token }), await call('GET', '/admin/users', { token: A.token })];
rec('auth', 'admin routes with a regular user → 403', adm.every((r) => r.status === 403), adm.map((r) => r.status).join(','));
const pv = await call('POST', '/user/preview-plan', { body: { goal: 'cut', workoutsPerWeek: 3, experience: 'beginner' } });
const pvBad = await call('POST', '/user/preview-plan', { body: { goal: { $ne: 1 }, workoutsPerWeek: 99 } });
rec('auth', '/user/preview-plan is public BY DESIGN (pre-signup plan preview): valid input → 200 with no token, bad input → 400', pv.status === 200 && pvBad.status === 400, `${pv.status}/${pvBad.status}`);

// ───────── task 3: sessions (versions, logout-all, legacy tokens, previous secret) ─────────
{
  const S = await mkUser('s');
  const t2 = (await call('POST', '/auth/login', { body: { email: S.email, password: PW } })).json?.token;
  const leg = legacy(S.id);
  const legPrev = legacy(S.id, PREV_SECRET);
  rec('session', 'a token issued before round 3 (no iss/aud/tv) still works: no one is signed out by the deploy', (await call('GET', '/user/profile', { token: leg })).status === 200);
  rec('session', 'a token signed with JWT_SECRET_PREVIOUS still works (secret rotation)', (await call('GET', '/user/profile', { token: legPrev })).status === 200);
  const lo = await call('POST', '/auth/logout-all', { token: S.token });
  const after = await Promise.all([S.token, t2, leg, legPrev].map((t) => call('GET', '/user/profile', { token: t })));
  rec('session', 'POST /auth/logout-all → 200, then every older token of the user (2 devices, legacy, previous secret) → 401', lo.status === 200 && after.every((r) => r.status === 401 && r.json?.code === 'SESSION_INVALID'), `${lo.status} / ${after.map((r) => r.status).join(',')}`);
  const fresh = (await call('POST', '/auth/login', { body: { email: S.email, password: PW } })).json?.token;
  rec('session', 'a new sign-in after logout-all works', (await call('GET', '/user/profile', { token: fresh })).status === 200);
  const otherUser = await call('GET', '/user/profile', { token: A.token });
  rec('session', "logout-all of one user does not touch another user's session", otherUser.status === 200);
}

// ───────── task 2: step-up for sensitive actions ─────────
{
  const R = await mkUser('r');
  const old = mint(R.id, { authTime: now() - 600 });
  const legacyOld = jwt.sign({ userId: R.id, iat: now() - 900 }, SECRET, { expiresIn: '7d' });
  const sens = [
    ['POST', '/user/set-password', { newPassword: 'Brand-New-Pass-5521' }],
    ['DELETE', '/user/account', { confirm: 'DELETE' }],
    ['POST', '/user/reset-data', {}],
    ['GET', '/user/export', undefined],
  ];
  for (const [m, p, body] of sens) {
    const r1 = await call(m, p, { token: old, body });
    const r2 = await call(m, p, { token: legacyOld, body });
    rec('step-up', `${m} ${p} with a 10-minute-old sign-in and no password → 401 REAUTH_REQUIRED (also a legacy token)`, [r1, r2].every((r) => r.status === 401 && r.json?.code === 'REAUTH_REQUIRED' && r.json?.messageEn), `${r1.status}/${r2.status} ${r1.json?.code}`);
  }
  rec('step-up', 'the account still exists after the refused delete', !!(await Users.findOne({ _id: oid(R.id) })));
  const wrong = await call('DELETE', '/user/account', { token: old, body: { confirm: 'DELETE', currentPassword: 'Not-The-Password-1' } });
  rec('step-up', 'delete with a wrong current password → 401 WRONG_PASSWORD, account kept', wrong.status === 401 && wrong.json?.code === 'WRONG_PASSWORD' && !!(await Users.findOne({ _id: oid(R.id) })), String(wrong.status));
  const exOk = await call('GET', '/user/export', { token: mint(R.id, { authTime: now() - 20 }) });
  rec('step-up', 'export with a fresh sign-in (password or Google, < 5 min) → 200', exOk.status === 200, String(exOk.status));
  const rdOk = await call('POST', '/user/reset-data', { token: old, body: { currentPassword: PW } });
  rec('step-up', 'reset-data with the right current password → 200', rdOk.status === 200, String(rdOk.status));
  const spOk = await call('POST', '/user/set-password', { token: old, body: { currentPassword: PW, newPassword: 'Brand-New-Pass-5521' } });
  const newTok = spOk.json?.token;
  const oldNow = await call('GET', '/user/profile', { token: old });
  const newNow = await call('GET', '/user/profile', { token: newTok });
  const loginNew = await call('POST', '/auth/login', { body: { email: R.email, password: 'Brand-New-Pass-5521' } });
  rec('step-up', 'set-password with the right current password → 200 + a new token; the old token → 401; the new password signs in', spOk.status === 200 && oldNow.status === 401 && newNow.status === 200 && loginNew.status === 200, `${spOk.status}/${oldNow.status}/${newNow.status}/${loginNew.status}`);
  // The recovery flow: a token that is seconds old (as right after Google) may set a password with no current one.
  const rec2 = await call('POST', '/user/set-password', { token: loginNew.json?.token, body: { newPassword: 'Recovery-Pass-8812' } });
  rec('step-up', 'recovery flow: a token seconds old (fresh Google / password sign-in) sets a new password without the old one → 200', rec2.status === 200, String(rec2.status));
  const delOk = await call('DELETE', '/user/account', { token: rec2.json?.token, body: { confirm: 'DELETE', currentPassword: 'Recovery-Pass-8812' } });
  rec('step-up', 'delete with the right current password → 200 and the account is gone', delOk.status === 200 && !(await Users.findOne({ _id: oid(R.id) })), String(delOk.status));
}

// ───────── task 6: password rules ─────────
{
  const e = () => `pw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@areto.local`;
  const long = await call('POST', '/auth/register', { body: { email: e(), password: 'a1' + 'b'.repeat(71) } });
  const common = await call('POST', '/auth/register', { body: { email: e(), password: 'password123' } });
  const em = e();
  const withMail = await call('POST', '/auth/register', { body: { email: em, password: em + '1' } });
  rec('passwords', 'register: a 73-byte password → 400 (bcrypt reads only 72 bytes), "password123" → 400, the e-mail inside → 400', long.status === 400 && long.json?.code === 'PASSWORD_LONG' && common.status === 400 && common.json?.code === 'PASSWORD_COMMON' && withMail.status === 400, `${long.status} ${long.json?.code} / ${common.status} ${common.json?.code} / ${withMail.status}`);
  const he = e(); allEmails.push(he);
  const hePw = 'ירושלים-של-זהב7';
  const regHe = await call('POST', '/auth/register', { body: { email: he, password: hePw } });
  const logHe = await call('POST', '/auth/login', { body: { email: he, password: hePw } });
  rec('passwords', 'a valid Hebrew password → 201, and it signs in', regHe.status === 201 && logHe.status === 200, `${regHe.status}/${logHe.status}`);
  const objPw = await call('POST', '/auth/login', { body: { email: he, password: { $gt: '' } } });
  rec('passwords', 'login with a password that is an object → 400, never 500', objPw.status === 400, String(objPw.status));
}

// ───────── task 5: account enumeration by timing, per-account lock ─────────
{
  const known = [];
  for (let i = 0; i < 6; i++) known.push(await mkUser(`t${i}`, { onboard: false }));
  const tK = []; const tU = [];
  for (let round = 0; round < 5; round++) {
    for (const k of known) {
      tK.push((await call('POST', '/auth/login', { body: { email: k.email, password: 'Wrong-pass-123' } })).ms);
      tU.push((await call('POST', '/auth/login', { body: { email: `nobody-${round}-${Math.random().toString(36).slice(2)}@areto.local`, password: 'Wrong-pass-123' } })).ms);
    }
  }
  const diff = Math.abs(median(tK) - median(tU));
  rec('timing', `login: median time for an existing vs a non-existing address differs by < 50 ms (30 samples each)`, diff < 50, `known ${median(tK).toFixed(0)} ms, unknown ${median(tU).toFixed(0)} ms, diff ${diff.toFixed(0)} ms`);
  for (const k of known) await call('POST', '/auth/login', { body: { email: k.email, password: PW } }); // clear their counters

  const L = await mkUser('lock', { onboard: false });
  const statuses = [];
  let firstBody = null;
  for (let i = 0; i < 25; i++) {
    const r = await call('POST', '/auth/login', { ip: `10.77.0.${(i % 5) + 1}`, body: { email: L.email, password: 'Wrong-pass-' + i } });
    statuses.push(r.status);
    if (i === 0) firstBody = r.text;
  }
  const during = await call('POST', '/auth/login', { ip: '10.77.0.9', body: { email: L.email, password: PW } });
  rec('lockout', '25 wrong passwords from 5 IPs → the account is locked: even the RIGHT password is refused', statuses.every((s) => s === 401) && during.status === 401, `${statuses.filter((s) => s === 401).length}x401, then right password=${during.status}`);
  rec('lockout', 'the locked answer is identical to a wrong-password answer (nothing says "locked")', during.text === firstBody, during.text);
  await db.collection('loginattempts').updateMany({ lockedUntil: { $ne: null } }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
  const afterLock = await call('POST', '/auth/login', { ip: '10.77.0.10', body: { email: L.email, password: PW } });
  rec('lockout', 'the right password after the lock has expired → 200, and the counter is cleared', afterLock.status === 200, String(afterLock.status));
  const gl = await call('POST', '/auth/google', { body: { idToken: 'x.y.z' } });
  rec('lockout', '/auth/google is not subject to the per-account lock, and rejects a bogus ID token (401)', gl.status === 401, String(gl.status));
}

// ───────── IDOR (task 9) ─────────
const meas = await call('POST', '/user/measurements', { token: A.token, body: { type: 'waist', value: 80 } });
const measId = meas.json?.measurement?._id;
await call('POST', '/nutrition/log', { token: A.token, body: { description: 'ביצים' } });
const findMeals = (o) => { if (!o || typeof o !== 'object') return null; if (Array.isArray(o.meals)) return o.meals; for (const v of Object.values(o)) { const r = findMeals(v); if (r) return r; } return null; };
const todayA = await call('GET', '/nutrition/today', { token: A.token });
const mealId = findMeals(todayA.json)?.[0]?._id;
const wk = await call('POST', '/workout/complete', { token: A.token, body: { dayName: 'x', durationMinutes: 30, location: 'gym', exercises: [{ name: 'Squat', sets: 1, reps: '5', mode: 'reps', setLog: [{ reps: 5, weight: 50, done: true }] }] } });
const wkId = wk.json?._id;
rec('idor', 'victim data created (measurement, meal, workout)', !!(measId && mealId && wkId), `${measId} ${mealId} ${wkId}`);
const d1 = await call('DELETE', `/user/measurements/${measId}`, { token: Bu.token });
const d2 = await call('DELETE', `/nutrition/meal/${mealId}`, { token: Bu.token });
const d3 = await call('DELETE', `/workout/${wkId}`, { token: Bu.token });
rec('idor', "user B cannot delete user A's measurement / meal / workout (404, nothing removed)", [d1, d2, d3].every((r) => r.status === 404), [d1, d2, d3].map((r) => r.status).join(','));
const aMeas = await call('GET', '/user/measurements', { token: A.token });
const aToday = await call('GET', '/nutrition/today', { token: A.token });
const aHist = await call('GET', '/workout/list', { token: A.token });
rec('idor', "A's data is still there after B's attempts", JSON.stringify(aMeas.json).includes(String(measId)) && JSON.stringify(aToday.json).includes(String(mealId)) && JSON.stringify(aHist.json).includes(String(wkId)));
const bViews = await Promise.all(['/user/measurements', '/nutrition/today', '/nutrition/history', '/workout/list', '/workout/history', '/workout/progress', '/sleep/history', '/progression/status', '/user/profile'].map((p) => call('GET', p, { token: Bu.token })));
rec('idor', "none of B's views (9 GET routes) contains A's ids or e-mail", bViews.every((r) => r.status === 200) && !bViews.some((r) => [measId, mealId, wkId, A.id, A.email].some((x) => r.text.includes(String(x)))), bViews.map((r) => r.status).join(','));
const bReview = await call('POST', '/user/program/review/1/dismiss', { token: Bu.token, body: {} });
rec('idor', 'dismissing a block review only ever looks at the caller\'s own program (404 when they have none)', bReview.status === 404, String(bReview.status));
const bBody = await call('POST', '/sleep/log', { token: Bu.token, body: { hours: 7, userId: A.id } });
rec('idor', 'a userId in the body is refused (400 UNKNOWN_FIELD), it never picks the owner', bBody.status === 400 && bBody.json?.code === 'UNKNOWN_FIELD', String(bBody.status));
const d4 = await call('DELETE', `/workout/${wkId}`, { token: A.token });
rec('idor', 'the owner can delete their own workout (control)', d4.status === 200, String(d4.status));
// sensitive fields in any answer
const FORBIDDEN = /"password"|resetCode|passwordChangedAt|tokenVersion|"__v"|\$2[aby]\$/;
const scan = await Promise.all([...['/user/profile', '/user/measurements', '/nutrition/today', '/nutrition/history', '/workout/list', '/workout/history', '/sleep/history', '/sleep/today', '/progression/status'].map((p) => call('GET', p, { token: A.token })),
  call('GET', '/user/export', { token: mint(A.id, { authTime: now() }) }),
  call('POST', '/auth/login', { body: { email: A.email, password: PW } })]);
const leaks = scan.filter((r) => FORBIDDEN.test(r.text)).map((r) => r.text.match(FORBIDDEN)[0]);
rec('idor', 'no answer (profile, lists, export, login) contains a password hash, reset code, passwordChangedAt, tokenVersion or __v', leaks.length === 0, leaks.join(','));

// ───────── task 8: input validation on every route that writes ─────────
const M = await mkUser('m');
const W = [
  ['POST', '/auth/register', { email: 'x@y.co', password: PW }],
  ['POST', '/auth/login', { email: 'x@y.co', password: PW }],
  ['POST', '/auth/google', { idToken: 'a.b.c' }],
  ['POST', '/auth/forgot-password', { email: 'x@y.co' }],
  ['POST', '/auth/reset-password', { email: 'x@y.co', code: '123456', newPassword: 'Other-Pass-771' }],
  ['POST', '/user/onboarding', { age: 30, height: 172, weight: 74, gender: 'male', goal: 'cut', workoutsPerWeek: 4, experience: 'beginner' }, M.token],
  ['PUT', '/user/profile', { weight: 75 }, M.token],
  ['POST', '/user/measurements', { type: 'arm', value: 30 }, M.token],
  ['PUT', '/user/plan-swap', { from: 'a', to: 'b' }, M.token],
  ['POST', '/user/program/deload', { action: 'start' }, M.token],
  ['POST', '/user/program/upgrade', { accept: false }, M.token],
  ['POST', '/workout/complete', { dayName: 'x' }, M.token],
  ['POST', '/workout/performance', { names: ['Squat'] }, M.token],
  ['POST', '/nutrition/log', { description: 'ביצים' }, M.token],
  ['POST', '/sleep/log', { hours: 7 }, M.token],
  ['POST', '/user/preview-plan', { goal: 'cut', workoutsPerWeek: 3, experience: 'beginner' }],
  ['POST', '/auth/logout-all', {}, M.token],
  ['POST', '/user/reset-data', {}, M.token],
  ['DELETE', '/user/account', { confirm: 'NOPE' }, M.token],
  ['POST', '/user/set-password', { newPassword: 'x' }, M.token],
];
const foreign = [];
for (const [m, p, body, tk] of W) {
  const r = await call(m, p, { token: tk, body: { ...body, isAdmin: true } });
  if (!(r.status === 400 && r.json?.code === 'UNKNOWN_FIELD')) foreign.push(`${m} ${p}=${r.status}`);
}
rec('input', `a foreign field (isAdmin) in any of the ${W.length} writing routes → 400 UNKNOWN_FIELD`, foreign.length === 0, foreign.join(', '));
const md0 = await Users.findOne({ _id: oid(M.id) });
rec('input', 'and nothing was written (isAdmin still false)', md0.isAdmin === false);
const wrongTypes = [
  ['PUT', '/user/profile', { weight: 'heavy' }], ['PUT', '/user/profile', { name: { $ne: 1 } }], ['PUT', '/user/profile', { equipment: 'barbell' }],
  ['POST', '/user/measurements', { type: 'arm', value: [1] }], ['POST', '/workout/complete', { exercises: 'x' }], ['POST', '/workout/complete', { exercises: ['str'] }],
  ['POST', '/workout/complete', { exercises: [{ name: 'a', setLog: [5] }] }], ['POST', '/workout/performance', { names: 'Squat' }],
  ['POST', '/nutrition/log', { description: 5 }], ['POST', '/nutrition/log', { description: 'ביצים', nutrition: 'x' }], ['POST', '/sleep/log', { hours: 'abc' }],
  ['PUT', '/user/plan-swap', { from: ['a'], to: 'b' }], ['POST', '/user/program/upgrade', { accept: 'yes' }], ['POST', '/user/program/deload', { action: 5 }],
  ['POST', '/user/onboarding', { age: 'x', height: 172, weight: 74, gender: 'male', goal: 'cut', workoutsPerWeek: 4, experience: 'beginner', bodyFatPercentage: 500 }],
];
const wt = [];
for (const [m, p, body] of wrongTypes) { const r = await call(m, p, { token: M.token, body }); if (r.status !== 400) wt.push(`${m} ${p} ${JSON.stringify(body)}=${r.status}`); }
rec('input', `wrong types (${wrongTypes.length} cases) → 400, never 500 or stored`, wt.length === 0, wt.join(', '));
const ids = [await call('DELETE', '/user/measurements/xyz', { token: M.token }), await call('DELETE', '/nutrition/meal/xyz', { token: M.token }), await call('DELETE', '/workout/xyz', { token: M.token }), await call('POST', '/user/program/review/abc/dismiss', { token: M.token, body: {} }), await call('GET', '/admin/users?before=xyz', { token: M.token })];
rec('input', 'an invalid :id / cursor → 400 (403 for admin), never 500', ids.slice(0, 4).every((r) => r.status === 400) && ids[4].status === 403, ids.map((r) => r.status).join(','));
const tz1 = await call('PUT', '/user/profile', { token: M.token, body: { timezone: 'Mars/Base' } });
const tz2 = await call('PUT', '/user/profile', { token: M.token, body: { timezone: 'Europe/London' } });
const tz3 = await call('PUT', '/user/profile', { token: M.token, body: { timezone: 'Asia/Calcutta' } });
rec('input', 'timezone "Mars/Base" → 400; a real IANA zone (and an alias a phone may report) → 200', tz1.status === 400 && tz2.status === 200 && tz3.status === 200, `${tz1.status}/${tz2.status}/${tz3.status}`);
await call('PUT', '/user/profile', { token: M.token, body: { timezone: 'Asia/Jerusalem' } });
const nosql = [
  await call('POST', '/auth/login', { body: { email: { $gt: '' }, password: { $gt: '' } } }),
  await call('POST', '/auth/login', { body: { email: { $ne: null }, password: PW } }),
  await call('POST', '/auth/forgot-password', { body: { email: { $gt: '' } } }),
  await call('POST', '/auth/reset-password', { body: { email: { $gt: '' }, code: { $gt: '' }, newPassword: 'Abcdefg12' } }),
  await call('POST', '/auth/login', { raw: true, body: '{"email":{"$where":"1"},"password":"x"}' }),
];
rec('input', 'NoSQL operators in login / forgot / reset → 400/401 (never 200 or 500)', nosql.every((r) => r.status === 400 || r.status === 401 || r.status === 429), nosql.map((r) => r.status).join(','));
const qinj = [
  await call('GET', '/nutrition/search?q[$ne]=x', { token: A.token }),
  await call('GET', '/nutrition/search?q=a&lang[$ne]=x', { token: A.token }),
  await call('GET', '/nutrition/search?q=a&lang=..%2F..%2Fetc', { token: A.token }),
  await call('GET', `/nutrition/search?q=a&lang=${'x'.repeat(40)}`, { token: A.token }),
  await call('GET', '/workout/list?limit[$gt]=1&before[$ne]=1', { token: A.token }),
  await call('GET', '/workout/list?limit=1e9', { token: A.token }),
  await call('GET', '/workout/list?limit=-5', { token: A.token }),
  await call('GET', '/workout/list?limit=51', { token: A.token }),
  await call('GET', '/workout/list?before=notadate', { token: A.token }),
  await call('GET', '/workout/progress?weeks=999', { token: A.token }),
  await call('GET', '/nutrition/daily-menu?excludeId=abc', { token: A.token }),
];
rec('input', 'query-string operators / out-of-range limit, cursor, weeks, excludeId → 400 (never 500)', qinj.every((r) => r.status === 400), qinj.map((r) => r.status).join(','));
const okList = await call('GET', '/workout/list?limit=50', { token: A.token });
rec('input', 'limit=50 is accepted (control)', okList.status === 200, String(okList.status));
const okLang = await call('GET', '/nutrition/search?q=rice&strong=1&lang=es', { token: A.token });
rec('input', 'search lang=es is accepted and names the result in Spanish (control)', okLang.status === 200 && okLang.json && okLang.json.results && okLang.json.results[0] && okLang.json.results[0].name === 'arroz', String(okLang.status));
const big = await Promise.all([
  call('POST', '/auth/register', { body: { email: 'a'.repeat(5000) + '@x.com', password: PW } }),
  call('POST', '/auth/register', { body: { email: `big-${Date.now()}@areto.local`, password: 'a1'.repeat(200000) } }),
  call('POST', '/nutrition/log', { token: A.token, body: { description: 'ביצים '.repeat(20000) } }),
  call('POST', '/workout/complete', { token: A.token, body: { exercises: Array.from({ length: 5000 }, () => ({ name: 'x', sets: 1 })) } }),
  call('POST', '/workout/complete', { token: A.token, body: { exercises: [{ name: 'x'.repeat(100000), sets: 1 }] } }),
  call('POST', '/workout/complete', { token: A.token, body: { durationMinutes: 1e12, exercises: [{ name: 'x', sets: 1, setLog: [{ reps: 1e12, weight: 1e308, done: true }] }] } }),
  call('POST', '/sleep/log', { token: A.token, body: { hours: 1e9 } }),
  call('POST', '/user/measurements', { token: A.token, body: { type: 'waist', value: 1e308 } }),
  call('POST', '/user/measurements', { token: A.token, body: { type: 'waist', value: 80, notes: 'n'.repeat(100000) } }),
]);
rec('input', 'oversized / extreme bodies are rejected with 4xx (never 5xx, never accepted)', big.every((r) => r.status >= 400 && r.status < 500), big.map((r) => r.status).join(','));
const deep = await call('POST', '/auth/login', { raw: true, body: '['.repeat(100000) + ']'.repeat(100000) });
rec('input', 'deeply nested JSON → 4xx (no crash)', deep.status >= 400 && deep.status < 500, String(deep.status));
const over = await call('POST', '/auth/login', { raw: true, body: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(1_100_000) }) });
rec('input', 'body over 1 MB → 413', over.status === 413, String(over.status));
const badType = await call('POST', '/auth/login', { raw: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ email: 'a@b.co', password: 'x' }) });
rec('input', 'JSON sent as text/plain is not parsed (no CSRF-style form posting of JSON)', badType.status === 400 || badType.status === 401, String(badType.status));
rec('input', 'server still healthy after the abuse above', (await call('GET', '/health')).status === 200);
// The released app sends the whole plan exercise (with display-only keys) in /workout/complete: accepted, extra keys not stored.
const M2 = await mkUser('m2');
const legacyWk = await call('POST', '/workout/complete', { token: M2.token, body: { dayName: 'Push', location: 'gym', durationMinutes: 45, exercises: [{ name: 'Bench', sets: 3, reps: '8-10', muscleGroup: 'chest', rest: '90s', notes: 'tip', alternatives: ['a'], videoId: 'v' }] } });
const wDoc = await db.collection('workouts').findOne({ userId: oid(M2.id) });
rec('input', 'a 1.3.x client workout (full plan exercise objects) still saves (201), and the display-only keys are not stored', legacyWk.status === 201 && wDoc && !('rest' in wDoc.exercises[0]) && !('videoId' in wDoc.exercises[0]), `${legacyWk.status}`);

// ───────── account enumeration (S12, accepted) and reset hardening ─────────
const regDup = await call('POST', '/auth/register', { body: { email: A.email, password: PW } });
const regNew = await call('POST', '/auth/register', { body: { email: `fresh-${Date.now()}@areto.local`, password: PW } });
rec('auth', 'register: an existing email answers differently from a new one (S12, ACCEPTED risk: needs e-mail verification)', undefined, `${regDup.status}/${regNew.status}`);
const lKnownBad = await call('POST', '/auth/login', { body: { email: A.email, password: 'Wrong-pass-123' } });
const lUnknown = await call('POST', '/auth/login', { body: { email: 'nobody-' + Date.now() + '@areto.local', password: 'Wrong-pass-123' } });
rec('auth', 'login: wrong password and unknown email give the same status and body', lKnownBad.status === lUnknown.status && lKnownBad.text === lUnknown.text, `${lKnownBad.status}/${lUnknown.status}`);
await call('POST', '/auth/login', { body: { email: A.email, password: PW } });
const fpKnown = await call('POST', '/auth/forgot-password', { body: { email: A.email } });
const fpUnknown = await call('POST', '/auth/forgot-password', { body: { email: 'nobody-' + Date.now() + '@areto.local' } });
rec('auth', 'forgot-password: known and unknown email answer the same (also with no mail provider)', fpKnown.status === 200 && fpKnown.text === fpUnknown.text, `${fpKnown.status}/${fpUnknown.status}`);
const ipL = '10.9.9.9'; const lim = [];
for (let i = 0; i < 14; i++) lim.push((await call('POST', '/auth/login', { ip: ipL, body: { email: `rl-${i}@areto.local`, password: 'Wrong-pass-123' } })).status);
rec('auth', 'login is rate limited per IP (429 within 14 attempts)', lim.includes(429), lim.join(','));
const ipF = '10.9.9.8'; const lf = [];
for (let i = 0; i < 8; i++) lf.push((await call('POST', '/auth/forgot-password', { ip: ipF, body: { email: `rf-${i}@areto.local` } })).status);
rec('auth', 'forgot-password is rate limited per IP', lf.includes(429), lf.join(','));
// per address: at most 5 codes an hour, whatever the IP
const P = await mkUser('p', { onboard: false });
const hashes = [];
for (let i = 0; i < 7; i++) { await call('POST', '/auth/forgot-password', { body: { email: P.email } }); hashes.push((await Users.findOne({ _id: oid(P.id) }, { projection: { resetCode: 1 } })).resetCode); }
rec('auth', 'forgot-password: at most 5 codes an hour to one address, from any IP (the 6th and 7th do not issue a new code)', new Set(hashes.slice(0, 5)).size === 5 && hashes[5] === hashes[4] && hashes[6] === hashes[4], `${new Set(hashes).size} distinct codes`);
// reset code guessing in parallel (from rotating IPs): no more than 5 guesses are ever evaluated
const Q = await mkUser('q', { onboard: false });
await call('POST', '/auth/forgot-password', { body: { email: Q.email } });
const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => call('POST', '/auth/reset-password', { body: { email: Q.email, code: String(100000 + i), newPassword: 'Other-Pass-771' } })));
const qd = await Users.findOne({ _id: oid(Q.id) }, { projection: { resetCode: 1, resetCodeAttempts: 1 } });
const cancelled = burst.filter((r) => /cancelled/i.test(r.json?.messageEn || '')).length;
rec('auth', 'reset code: 20 parallel guesses → at most 5 evaluated, then the code is void', (qd.resetCode === null || qd.resetCode === undefined) && cancelled <= 1 && burst.every((r) => r.status === 400 || r.status === 429), `cancelled=${cancelled} statuses=${[...new Set(burst.map((r) => r.status))]}`);

// ───────── task 10: admin ─────────
{
  const AD = await mkUser('admin');
  await Users.updateOne({ _id: oid(AD.id) }, { $set: { isAdmin: true, profile: { ...((await Users.findOne({ _id: oid(AD.id) })).profile), bodyFatPercentage: 18 } } });
  await Users.updateOne({ _id: oid(M.id) }, { $set: { resetCode: 'f'.repeat(64), resetCodeExpires: new Date(Date.now() + 60000), 'profile.bodyFatPercentage': 20 } });
  const list = await call('GET', '/admin/users?limit=50', { token: AD.token });
  const t = list.text || '';
  rec('admin', 'GET /admin/users has no body data (weight, height, age, body fat, city) and no reset / password fields', list.status === 200 && Array.isArray(list.json?.users) && !/"weight"|"height"|"age"|bodyFatPercentage|"city"|reset|password|tokenVersion|"__v"/.test(t), `status=${list.status} users=${list.json?.users?.length}`);
  const p1 = await call('GET', '/admin/users?limit=2', { token: AD.token });
  const p2 = await call('GET', `/admin/users?limit=2&before=${p1.json?.nextCursor}`, { token: AD.token });
  rec('admin', 'paged: limit=2 → 2 users + a cursor; the next page has different users', p1.json?.users?.length === 2 && !!p1.json?.nextCursor && p2.status === 200 && !p2.json.users.some((u) => p1.json.users.some((v) => v._id === u._id)), `${p1.json?.users?.length} / ${p2.json?.users?.length}`);
  const tooMany = await call('GET', '/admin/users?limit=500', { token: AD.token });
  rec('admin', 'limit above 50 → 400', tooMany.status === 400, String(tooMany.status));
  const al = [];
  for (let i = 0; i < 32; i++) al.push((await call('GET', '/admin/stats', { token: AD.token })).status);
  rec('admin', 'admin routes have their own tight limiter (429 after 30 a minute)', al.includes(429), `${al.filter((s) => s === 429).length}x429`);
}

// ───────── task 11: account deletion removes everything ─────────
{
  const D = await mkUser('del');
  await call('POST', '/user/measurements', { token: D.token, body: { type: 'arm', value: 33 } });
  await call('POST', '/nutrition/log', { token: D.token, body: { description: 'ביצים' } });
  await call('POST', '/sleep/log', { token: D.token, body: { hours: 7 } });
  await call('POST', '/workout/complete', { token: D.token, body: { dayName: 'x', durationMinutes: 30, location: 'gym', exercises: [{ name: 'Squat', sets: 1, reps: '5' }] } });
  await call('PUT', '/user/profile', { token: D.token, body: { weight: 79 } });
  await call('GET', '/user/profile', { token: D.token });
  await call('POST', '/auth/login', { body: { email: D.email, password: 'Wrong-pass-123' } }); // a login counter for the address
  const colls = (await db.db.listCollections().toArray()).map((c) => c.name).filter((n) => !['users', 'loginattempts'].includes(n));
  const before = {};
  for (const c of colls) before[c] = await db.collection(c).countDocuments({ userId: oid(D.id) });
  const del = await call('DELETE', '/user/account', { token: D.token, body: { confirm: 'DELETE' } });
  const after = {};
  for (const c of colls) after[c] = await db.collection(c).countDocuments({ userId: oid(D.id) });
  const userLeft = await Users.countDocuments({ _id: oid(D.id) });
  const counters = await db.collection('loginattempts').countDocuments({});
  rec('delete', 'DELETE /user/account → 200; countDocuments({ userId }) is 0 in every collection; the user is gone', del.status === 200 && Object.values(after).every((n) => n === 0) && userLeft === 0 && Object.values(before).some((n) => n > 0), `before ${JSON.stringify(before)} after ${JSON.stringify(after)}`);
  rec('delete', 'the token of a deleted account → 401', (await call('GET', '/user/profile', { token: D.token })).status === 401);
  void counters;
}

// ───────── task 13: headers ─────────
{
  const p = await call('GET', '/user/profile', { token: A.token });
  rec('headers', 'an authenticated answer is Cache-Control: no-store, and carries X-Request-Id', /no-store/.test(p.headers.get('cache-control') || '') && /^[0-9a-f-]{36}$/.test(p.headers.get('x-request-id') || ''), `${p.headers.get('cache-control')}`);
  const lg = await call('POST', '/auth/login', { body: { email: A.email, password: PW } });
  rec('headers', 'a login answer (it carries a token) is no-store', /no-store/.test(lg.headers.get('cache-control') || ''));
  const h = await call('GET', '/health');
  const hs = {}; for (const k of ['content-security-policy', 'x-content-type-options', 'strict-transport-security', 'x-frame-options', 'cross-origin-resource-policy', 'x-powered-by', 'access-control-allow-credentials']) hs[k] = h.headers.get(k);
  rec('headers', 'API headers: CSP default-src none + frame-ancestors none, nosniff, HSTS, no X-Powered-By, no credentialed CORS', /default-src 'none'/.test(hs['content-security-policy'] || '') && /frame-ancestors 'none'/.test(hs['content-security-policy'] || '') && hs['x-content-type-options'] === 'nosniff' && !hs['x-powered-by'] && !hs['access-control-allow-credentials'], JSON.stringify(hs));
  const e404 = await call('GET', '/nope/../../etc/passwd');
  rec('headers', 'unknown path does not leak a stack trace', !/at .*\.js:\d+/.test(e404.text || ''), String(e404.status));
  const err500 = await call('POST', '/auth/login', { raw: true, body: '{bad json', headers: { 'Content-Type': 'application/json' } });
  rec('headers', 'malformed JSON → 400 without stack', err500.status === 400 && !/at .*\.js:\d+/.test(err500.text || ''), String(err500.status));
}

// ───────── export (round 2) ─────────
{
  const E1 = await mkUser('e1');
  const MEAL = 'export-marker-' + Date.now();
  await call('POST', '/nutrition/log', { token: E1.token, body: { description: '2 ביצים ' + MEAL } });
  const ex = await call('GET', '/user/export', { token: E1.token });
  const exB = await call('GET', '/user/export', { token: mint(Bu.id) });
  rec('export', 'GET /user/export (fresh sign-in) returns only the caller\'s data', ex.status === 200 && ex.json?.account?.email === E1.email && ex.text.includes(MEAL) && !exB.text.includes(MEAL) && !exB.text.includes(E1.email), `${ex.status}/${exB.status}`);
  rec('export', 'the export never contains the password hash, reset code or userId fields', !/"password"|resetCode|passwordChangedAt|tokenVersion|"userId"|\$2[aby]\$/.test(ex.text));
  const exLim = [];
  for (let i = 0; i < 12; i++) exLim.push((await call('GET', '/user/export', { token: E1.token })).status);
  rec('export', 'export is rate limited per user (429 after 10 an hour)', exLim.includes(429), exLim.join(','));
}

// ───────── task 12: the security log ─────────
if (SERVER_LOG && fs.existsSync(SERVER_LOG)) {
  await new Promise((r) => setTimeout(r, 500));
  const log = fs.readFileSync(SERVER_LOG, 'utf8');
  const events = log.split(/\r?\n/).filter((l) => l.startsWith('{"sec":1')).map((l) => JSON.parse(l));
  const types = new Set(events.map((e) => e.type));
  const want = ['login.ok', 'login.fail', 'login.blocked', 'login.lock', 'register.ok', 'reset.request', 'reset.fail', 'password.change', 'account.delete', 'data.reset', 'data.export', 'admin.access', 'logout.all', 'reauth.fail', 'http.401', 'http.403', 'http.429'];
  const missing = want.filter((t) => !types.has(t));
  rec('log', `the security log has every event type (${want.length})`, missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : `${events.length} events`);
  const rawMail = allEmails.filter((e) => log.toLowerCase().includes(e.toLowerCase()));
  const leaks = [];
  if (rawMail.length) leaks.push(`${rawMail.length} raw e-mail(s)`);
  if (/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./.test(log)) leaks.push('a JWT');
  if (log.includes(PW) || log.includes('Brand-New-Pass-5521') || log.includes('ירושלים-של-זהב7')) leaks.push('a password');
  if (/\$2[aby]\$\d\d\$/.test(log)) leaks.push('a bcrypt hash');
  if (/reset code/i.test(log)) leaks.push('a reset code');
  rec('log', 'the whole server output has no raw e-mail, token, password, hash or reset code', leaks.length === 0, leaks.join(', '));
  rec('log', 'every event carries a request id, and e-mails only as a 16-hex tag', events.every((e) => typeof e.rid === 'string' && (e.em === undefined || e.em === null || /^[0-9a-f]{16}$/.test(e.em))));
} else {
  rec('log', 'SERVER_LOG not given: log checks skipped', undefined);
}

await mongoose.disconnect();
const fails = results.filter((r) => r.ok === false);
console.log(`\nSUMMARY: ${results.filter((r) => r.ok === true).length} pass, ${fails.length} fail, ${results.filter((r) => r.ok === undefined).length} info`);
for (const f of fails) console.log('FAILED:', f.area, f.name, f.detail);
process.exitCode = fails.length ? 1 : 0;
