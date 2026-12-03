// Regression tests for the security fixes (docs/security-audit-r2.md and docs/security-audit-r3.md).
// No database: models are stubbed. The end-to-end checks (real HTTP + in-memory MongoDB) are in
// scripts/security-local-tests.mjs.
//
// Run: cd server && node --test utils/securityHardening.test.js     (or: npm run test:security)
const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-for-the-hardening-tests-0123456789abcdef';
delete process.env.JWT_SECRET_PREVIOUS;
const User = require('../models/User');
const LoginAttempt = require('../models/LoginAttempt');
const auth = require('../middleware/auth');
const { requireRecentAuth } = require('../middleware/recentAuth');
const { errorHandler, statusOf } = require('./errorHandler');
const { signToken, verifyToken, ISSUER, AUDIENCE } = require('./tokens');
const { checkEnv, assertEnv } = require('./env');
const { passwordProblem } = require('./passwordPolicy');
const { strictBody, isTimeZone } = require('./validate');
const securityLog = require('./securityLog');
const { delayFor, LOCK_AT } = require('./loginGuard');

const SECRET = process.env.JWT_SECRET;
const UID = '65f0000000000000000000aa';
const now = () => Math.floor(Date.now() / 1000);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const bearer = (t) => ({ authorization: `Bearer ${t}` });
// A token as issued before round 3 (no iss / aud / tv / authTime), still valid until it expires.
const legacy = (payload = { userId: UID }, opts = {}) => jwt.sign(payload, SECRET, { expiresIn: '7d', ...opts });

// ── stubs ──
let dbUser = { _id: UID, email: 'a@b.co', passwordChangedAt: null, tokenVersion: 0 };
let lookups = 0;
let dbDown = false;
User.findById = (id) => ({
  select: async () => {
    lookups++;
    if (dbDown) throw Object.assign(new Error('connection to mongodb://u:p@h refused'), { name: 'MongoNetworkError' });
    return String(id) === UID ? dbUser : null;
  },
});
let attempts = 0;
LoginAttempt.findOneAndUpdate = () => ({ lean: async () => { attempts++; return { fails: attempts, lastBlocked: false, lockedUntil: null }; } });
LoginAttempt.deleteOne = async () => ({ deletedCount: 1 });

function mkRes() {
  return {
    statusCode: 200, body: null, headers: {}, locals: {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; this.done && this.done(); return this; },
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
  };
}
function run(mw, req) {
  return new Promise((resolve) => {
    const res = mkRes();
    res.done = () => resolve({ res, nextCalled: false, req });
    Promise.resolve(mw(req, res, () => resolve({ res, nextCalled: true, req }))).catch((e) => resolve({ res, error: e }));
  });
}
const runAuth = (headers) => run(auth, { headers });

// ─────────────────────────── auth middleware / tokens (round 2 + task 3, 7) ───────────────────────────
test('auth: a token from signToken passes, sets req.userId / authTime, and answers no-store', async () => {
  const r = await runAuth(bearer(signToken({ _id: UID, tokenVersion: 0 })));
  assert.strictEqual(r.nextCalled, true);
  assert.strictEqual(r.req.userId, UID);
  assert.ok(Math.abs(r.req.authTime - now()) <= 2);
  assert.strictEqual(r.res.headers['cache-control'], 'no-store');
});

test('auth: a token issued before round 3 (no iss/aud/tv) keeps working until it expires: nobody is signed out by the deploy', async () => {
  const r = await runAuth(bearer(legacy()));
  assert.strictEqual(r.nextCalled, true);
  const c = verifyToken(legacy({ userId: UID, iat: now() - 3600 }));
  assert.strictEqual(c.legacy, true);
  assert.strictEqual(c.tv, 0);
  assert.strictEqual(c.authTime, c.iat, 'a legacy token was issued at sign-in: its iat is its authTime');
});

test('auth: signToken carries iss, aud, jti, tv and authTime, HS256', () => {
  const t = signToken({ _id: UID, tokenVersion: 3 }, { authTime: 1700000000 });
  const [h] = t.split('.');
  assert.strictEqual(JSON.parse(Buffer.from(h, 'base64url')).alg, 'HS256');
  const d = jwt.decode(t);
  assert.strictEqual(d.iss, ISSUER);
  assert.strictEqual(d.aud, AUDIENCE);
  assert.strictEqual(d.tv, 3);
  assert.strictEqual(d.authTime, 1700000000);
  assert.match(d.jti, /^[0-9a-f-]{36}$/);
});

test('auth: no header, garbage, expired, wrong secret, alg:none, tampered, no exp, wrong aud / iss are all 401 SESSION_INVALID', async () => {
  const tampered = (() => { const p = legacy().split('.'); p[1] = b64({ userId: '65f0000000000000000000bb', iat: now(), exp: now() + 99 }); return p.join('.'); })();
  const cases = {
    'no header': {},
    'garbage': bearer('not.a.jwt'),
    'expired': bearer(jwt.sign({ userId: UID, iat: now() - 100, exp: now() - 10 }, SECRET)),
    'wrong secret': bearer(jwt.sign({ userId: UID }, 'another-secret', { expiresIn: '1h' })),
    'alg none': bearer(`${b64({ alg: 'none', typ: 'JWT' })}.${b64({ userId: UID, iat: now(), exp: now() + 99 })}.`),
    'tampered payload': bearer(tampered),
    'no exp': bearer(jwt.sign({ userId: UID }, SECRET)),
    'wrong aud': bearer(jwt.sign({ userId: UID, tv: 0, authTime: now() }, SECRET, { expiresIn: '1h', issuer: ISSUER, audience: 'other-app' })),
    'wrong iss': bearer(jwt.sign({ userId: UID, tv: 0, authTime: now() }, SECRET, { expiresIn: '1h', issuer: 'someone', audience: AUDIENCE })),
    'aud without iss': bearer(jwt.sign({ userId: UID }, SECRET, { expiresIn: '1h', audience: AUDIENCE })),
  };
  for (const [name, h] of Object.entries(cases)) {
    const r = await runAuth(h);
    assert.strictEqual(r.res.statusCode, 401, name);
    assert.strictEqual(r.res.body.code, 'SESSION_INVALID', name);
    assert.ok(r.res.body.messageEn && r.res.body.messageHe, name);
  }
});

test('auth: a token signed with the right secret but another algorithm (HS512) is refused', async () => {
  const r = await runAuth(bearer(jwt.sign({ userId: UID }, SECRET, { algorithm: 'HS512', expiresIn: '1h' })));
  assert.strictEqual(r.res.statusCode, 401);
});

test('auth: a userId that is not a 24-hex string never reaches the database', async () => {
  lookups = 0;
  for (const bad of [{ $ne: null }, ['x'], 12345, 'abc', '65f0000000000000000000aZ', null]) {
    const r = await runAuth(bearer(legacy({ userId: bad })));
    assert.strictEqual(r.res.statusCode, 401, JSON.stringify(bad));
  }
  assert.strictEqual(lookups, 0, 'a query was made with a malformed userId');
});

test('auth: a token issued before the last password change is refused', async () => {
  const saved = dbUser;
  dbUser = { ...saved, passwordChangedAt: new Date() };
  const r = await runAuth(bearer(jwt.sign({ userId: UID, iat: now() - 1000 }, SECRET, { expiresIn: '7d' })));
  dbUser = saved;
  assert.strictEqual(r.res.statusCode, 401);
});

test('task 3: after "sign out of all devices" (tokenVersion raised) an older token is 401, a new one passes', async () => {
  const old = signToken({ _id: UID, tokenVersion: 0 });
  const oldLegacy = legacy();
  const saved = dbUser;
  dbUser = { ...saved, tokenVersion: 1 };
  try {
    assert.strictEqual((await runAuth(bearer(old))).res.statusCode, 401);
    assert.strictEqual((await runAuth(bearer(oldLegacy))).res.statusCode, 401, 'a legacy token counts as version 0');
    assert.strictEqual((await runAuth(bearer(signToken({ _id: UID, tokenVersion: 1 })))).nextCalled, true);
  } finally { dbUser = saved; }
});

test('task 7: JWT_SECRET_PREVIOUS verifies (rotation without signing everybody out) but never signs', async () => {
  const oldSecret = 'the-previous-secret-0123456789abcdef-0123456789';
  const tokenFromOld = jwt.sign({ userId: UID }, oldSecret, { expiresIn: '1h' });
  assert.strictEqual((await runAuth(bearer(tokenFromOld))).res.statusCode, 401, 'unknown secret');
  process.env.JWT_SECRET_PREVIOUS = oldSecret;
  try {
    assert.strictEqual((await runAuth(bearer(tokenFromOld))).nextCalled, true, 'previous secret accepted');
    const fresh = signToken({ _id: UID });
    assert.doesNotThrow(() => jwt.verify(fresh, SECRET), 'new tokens are signed with the current secret');
    assert.throws(() => jwt.verify(fresh, oldSecret));
    const expiredOld = jwt.sign({ userId: UID, iat: now() - 100, exp: now() - 5 }, oldSecret);
    assert.strictEqual((await runAuth(bearer(expiredOld))).res.statusCode, 401, 'expired stays expired');
  } finally { delete process.env.JWT_SECRET_PREVIOUS; }
});

test('auth: a database outage is 503 (the app keeps the user signed in), and the log has no connection string', async () => {
  const logged = [];
  const orig = console.error; console.error = (...a) => logged.push(a.join(' '));
  dbDown = true;
  try {
    const r = await runAuth(bearer(signToken({ _id: UID })));
    assert.strictEqual(r.res.statusCode, 503);
  } finally { dbDown = false; console.error = orig; }
  assert.ok(logged.length && !logged.join('').includes('u:p@h'), logged.join('|'));
});

// ─────────────────────────── task 7: environment check ───────────────────────────
test('task 7: production without CORS_ORIGIN (or with a short JWT_SECRET) exits with code 1, naming the variable only', () => {
  const base = { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(48), MONGODB_URI: 'mongodb+srv://secret-user:secret-pass@h/db', GOOGLE_CLIENT_ID: 'id' };
  for (const [env, expect] of [
    [base, 'CORS_ORIGIN'],
    [{ ...base, CORS_ORIGIN: 'https://a', JWT_SECRET: 'short-secret' }, 'JWT_SECRET'],
    [{ ...base, CORS_ORIGIN: 'https://a', MONGODB_URI: '' }, 'MONGODB_URI'],
  ]) {
    let code = null; const lines = [];
    assertEnv(env, { exit: (c) => { code = c; }, log: (l) => lines.push(l) });
    assert.strictEqual(code, 1, expect);
    assert.ok(lines.join('\n').includes(expect));
    assert.ok(!lines.join('\n').includes('secret-pass') && !lines.join('\n').includes('xxxxxxxx'), 'never prints a value');
  }
  let code = null;
  assertEnv({ ...base, CORS_ORIGIN: 'https://a', RESEND_API_KEY: 're_x' }, { exit: (c) => { code = c; }, log: () => {} });
  assert.strictEqual(code, null, 'a complete production environment starts');
});

test('task 7: locally (no NODE_ENV) the server starts as before, even with nothing set', () => {
  let code = null;
  assert.strictEqual(assertEnv({}, { exit: (c) => { code = c; }, log: () => {} }), true);
  assert.strictEqual(code, null);
  assert.deepStrictEqual(checkEnv({ JWT_SECRET: 'x' }).errors, []);
});

// ─────────────────────────── task 2: step-up ───────────────────────────
function mkReauthReq({ authTime, body = {} }) {
  return { headers: {}, body, userId: UID, user: { email: 'a@b.co' }, authTime, ip: '203.0.113.9', id: 'rid-1' };
}

test('task 2: a 10-minute-old sign-in without a password → 401 REAUTH_REQUIRED (and it does not sign out)', async () => {
  const r = await run(requireRecentAuth(), mkReauthReq({ authTime: now() - 600 }));
  assert.strictEqual(r.nextCalled, false);
  assert.strictEqual(r.res.statusCode, 401);
  assert.strictEqual(r.res.body.code, 'REAUTH_REQUIRED');
  assert.ok(r.res.body.messageHe && r.res.body.messageEn);
});

test('task 2: a fresh sign-in (e.g. Google just now, the recovery flow) passes without a password', async () => {
  const r = await run(requireRecentAuth(), mkReauthReq({ authTime: now() - 30 }));
  assert.strictEqual(r.nextCalled, true);
  assert.strictEqual(r.req.reauthMethod, 'recent');
});

test('task 2: a wrong current password → 401 WRONG_PASSWORD; the right one → passes; currentPassword never reaches the route', async () => {
  const saved = dbUser;
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash('Right-pass-77', 4);
  dbUser = { ...saved, password: hash, comparePassword: User.prototype.comparePassword };
  try {
    const before = attempts;
    const wrong = await run(requireRecentAuth(), mkReauthReq({ authTime: now() - 600, body: { currentPassword: 'Wrong-pass-77' } }));
    assert.strictEqual(wrong.res.statusCode, 401);
    assert.strictEqual(wrong.res.body.code, 'WRONG_PASSWORD');
    assert.ok(attempts > before, 'a wrong password counts against the account (no unlimited guessing with a stolen token)');
    const ok = await run(requireRecentAuth(), mkReauthReq({ authTime: now() - 600, body: { currentPassword: 'Right-pass-77', confirm: 'DELETE' } }));
    assert.strictEqual(ok.nextCalled, true);
    assert.strictEqual(ok.req.reauthMethod, 'password');
    assert.deepStrictEqual(ok.req.body, { confirm: 'DELETE' });
    const obj = await run(requireRecentAuth(), mkReauthReq({ authTime: now() - 600, body: { currentPassword: { $ne: 1 } } }));
    assert.strictEqual(obj.res.statusCode, 401, 'an object is just a wrong password, not a 500');
  } finally { dbUser = saved; }
});

// ─────────────────────────── task 5 / 6: passwords ───────────────────────────
test('task 6: password rules: 72 bytes, common passwords, the e-mail, a Hebrew password', () => {
  assert.strictEqual(passwordProblem('a1' + 'b'.repeat(71), 'x@y.co').code, 'PASSWORD_LONG', '73 bytes');
  assert.strictEqual(passwordProblem('a1' + 'b'.repeat(70), 'x@y.co'), null, '72 bytes is fine');
  assert.strictEqual(passwordProblem('סיסמה1' + 'א'.repeat(31), 'x@y.co').code, 'PASSWORD_LONG', '37 Hebrew letters + a digit > 72 bytes');
  assert.strictEqual(passwordProblem('password123', 'x@y.co').code, 'PASSWORD_COMMON');
  assert.strictEqual(passwordProblem('Password123', 'x@y.co').code, 'PASSWORD_COMMON', 'case does not help');
  assert.strictEqual(passwordProblem('dana.cohen@mail.com1', 'dana.cohen@mail.com').code, 'PASSWORD_EMAIL');
  assert.strictEqual(passwordProblem('short1', 'x@y.co').code, 'PASSWORD_SHORT');
  assert.strictEqual(passwordProblem('nodigitshere', 'x@y.co').code, 'PASSWORD_DIGIT');
  assert.strictEqual(passwordProblem(undefined, 'x@y.co').code, 'PASSWORD_TYPE');
  assert.strictEqual(passwordProblem({ $gt: '' }, 'x@y.co').code, 'PASSWORD_TYPE');
  assert.strictEqual(passwordProblem('ירושלים-של-זהב7', 'x@y.co'), null, 'a valid Hebrew password');
  const p = passwordProblem('password123', 'x@y.co');
  assert.ok(p.message && p.messageHe && p.messageEn);
});

test('task 6: comparePassword with undefined, an object or a missing hash is false, never a throw', async () => {
  const bcrypt = require('bcryptjs');
  const doc = { password: await bcrypt.hash('abc12345', 4) };
  const cmp = User.prototype.comparePassword;
  assert.strictEqual(await cmp.call(doc, undefined), false);
  assert.strictEqual(await cmp.call(doc, { $ne: 1 }), false);
  assert.strictEqual(await cmp.call(doc, ''), false);
  assert.strictEqual(await cmp.call({}, 'abc12345'), false);
  assert.strictEqual(await cmp.call(doc, 'abc12345'), true);
});

test('task 5: the per-account delay grows after 5 failures and is capped; the lock starts at 20', () => {
  assert.strictEqual(delayFor(5), 0);
  assert.strictEqual(delayFor(6), 500);
  assert.strictEqual(delayFor(100), 3000);
  assert.strictEqual(LOCK_AT, 20);
});

// ─────────────────────────── task 8: input ───────────────────────────
test('task 8: strictBody refuses unknown top-level fields and non-object bodies with 400', async () => {
  const mw = strictBody(['weight', 'goal']);
  assert.strictEqual((await run(mw, { body: { weight: 70 } })).nextCalled, true);
  assert.strictEqual((await run(mw, { body: {} })).nextCalled, true);
  assert.strictEqual((await run(mw, { body: undefined })).nextCalled, true);
  for (const body of [{ weight: 70, isAdmin: true }, [1, 2], 'x', { ['$where']: 1 }, Object.assign(Object.create({ a: 1 }), { weight: 1 })]) {
    const r = await run(mw, { body });
    assert.strictEqual(r.res.statusCode, 400, JSON.stringify(body));
    assert.ok(['UNKNOWN_FIELD', 'INVALID_BODY'].includes(r.res.body.code));
    assert.ok(r.res.body.messageHe && r.res.body.messageEn);
  }
});

test('task 8: time zones are checked against the IANA list (aliases a phone may report included)', () => {
  for (const ok of ['Asia/Jerusalem', 'Europe/London', 'America/Argentina/Buenos_Aires', 'UTC', 'Asia/Calcutta', 'Europe/Kiev', 'Etc/GMT+2']) assert.ok(isTimeZone(ok), ok);
  for (const bad of ['Mars/Base', '+03:00', '', 'x'.repeat(70), 'Asia/Jerusalem; drop', '../etc', 3, null, { a: 1 }]) assert.strictEqual(isTimeZone(bad), false, String(bad));
});

// ─────────────────────────── task 12: security log ───────────────────────────
test('task 12: a security event is one JSON line with a keyed e-mail tag and a cut IP, never the raw address', () => {
  const lines = [];
  securityLog.setSinkForTests((l) => lines.push(l));
  try {
    securityLog.securityEvent({ id: 'r1', userId: UID, ip: '203.0.113.77' }, 'login.fail', { email: 'Dana@Example.com', count: 3, password: 'Secret123', note: 'token=abc.def Bearer eyJhbGciOi.eyJzdWIiOi.xyz' });
    securityLog.securityEvent({ ip: '2001:db8:abcd:12::1' }, 'login.ok', {});
  } finally { securityLog.setSinkForTests(null); }
  const rec = JSON.parse(lines[0]);
  assert.strictEqual(rec.type, 'login.fail');
  assert.strictEqual(rec.ip, '203.0.113.0');
  assert.strictEqual(rec.uid, UID);
  assert.match(rec.em, /^[0-9a-f]{16}$/);
  assert.strictEqual(rec.em, securityLog.emailTag('dana@example.com'), 'normalised: the same address always gives the same tag');
  assert.ok(!lines.join('').toLowerCase().includes('dana@example.com'));
  assert.ok(!lines.join('').includes('eyJhbGciOi'), 'no token');
  assert.strictEqual(JSON.parse(lines[1]).ip, '2001:db8:abcd::/48');
});

test('task 12: logError prints name, code and a scrubbed message, never an e-mail, token, key or connection string', () => {
  const logged = [];
  const orig = console.error; console.error = (...a) => logged.push(a.join(' '));
  try {
    const dup = Object.assign(new Error('E11000 duplicate key error collection: users index: email_1 dup key: { email: "victim@mail.com" }'), { name: 'MongoServerError', code: 11000 });
    securityLog.logError('Register error:', dup);
    securityLog.logError('Reset email delivery failed:', new Error('Resend 422: {"to":"victim@mail.com","key":"re_abcdefghijk123"}'));
    securityLog.logError('X:', new Error('mongodb+srv://user:pw@cluster0/db Bearer eyJabc.eyJdef.ghi password=hunter2'));
  } finally { console.error = orig; }
  const out = logged.join('\n');
  assert.ok(!/victim@mail\.com|re_abcdefghijk123|user:pw|eyJabc|hunter2/.test(out), out);
  assert.match(out, /duplicate key/);
});

// ─────────────────────────── error handler (round 2) ───────────────────────────
function handle(err) {
  const logged = [];
  const origErr = console.error; console.error = (...a) => logged.push(a.join(' '));
  const res = mkRes();
  try { errorHandler(err, {}, res, () => {}); } finally { console.error = origErr; }
  return { res, logged };
}

test('error handler: malformed JSON → 400, body too large → 413, blocked CORS origin → 403, none of them logged as errors', () => {
  const syntax = Object.assign(new SyntaxError('Unexpected token'), { status: 400, type: 'entity.parse.failed' });
  const tooBig = Object.assign(new Error('request entity too large'), { status: 413, type: 'entity.too.large' });
  const cors = new Error('CORS blocked: https://evil.example');
  const deep = new RangeError('Maximum call stack size exceeded');
  for (const [err, code] of [[syntax, 400], [tooBig, 413], [cors, 403], [deep, 400]]) {
    const { res, logged } = handle(err);
    assert.strictEqual(res.statusCode, code, err.message);
    assert.deepStrictEqual(logged, [], 'a client mistake must not write a stack trace');
    assert.ok(res.body.message && res.body.messageHe);
    assert.ok(!/Unexpected token|evil\.example|entity/.test(JSON.stringify(res.body)), 'the body must not echo parser internals or the origin');
  }
});

test('error handler: a real server error is still a 500, logged without secrets, and leaks nothing', () => {
  const { res, logged } = handle(new Error('boom: mongodb://user:pass@host'));
  assert.strictEqual(res.statusCode, 500);
  assert.strictEqual(logged.length, 1);
  assert.ok(!logged[0].includes('user:pass'));
  assert.ok(!JSON.stringify(res.body).includes('mongodb://'));
  assert.strictEqual(statusOf({ status: 200 }), 500);
  assert.strictEqual(statusOf(null), 500);
});
