// Account deletion and data reset (security round 3, task 11). No database: model statics are stubbed.
// Run: cd server && node --test utils/userData.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { USER_DATA_MODELS, deleteAccount, resetUserData } = require('./userData');
const { withUserLock } = require('./userLock');
const User = require('../models/User');
const LoginAttempt = require('../models/LoginAttempt');

test('every model with a userId is deleted with the account (a new one must be added to USER_DATA_MODELS)', () => {
  const dir = path.join(__dirname, '..', 'models');
  const listed = new Set(USER_DATA_MODELS.map((m) => m.modelName));
  const missing = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const Model = require(path.join(dir, f));
    if (!Model || !Model.schema) continue;
    if (Model.schema.path('userId') && !listed.has(Model.modelName)) missing.push(Model.modelName);
  }
  assert.deepStrictEqual(missing, [], `models with a userId that account deletion would leave behind: ${missing.join(', ')}`);
  assert.ok(listed.size >= 7);
});

function stubAll({ failOn = null } = {}) {
  const calls = [];
  const restore = [];
  for (const M of [...USER_DATA_MODELS, User]) {
    const orig = { deleteMany: M.deleteMany, deleteOne: M.deleteOne };
    restore.push(() => { M.deleteMany = orig.deleteMany; M.deleteOne = orig.deleteOne; });
    M.deleteMany = async (filter) => {
      calls.push(`${M.modelName}.deleteMany`);
      if (failOn === M.modelName) throw new Error('simulated failure');
      // reports ABOUT the person are found by targetId; everything else by userId
      assert.ok(filter && (filter.userId || (M.modelName === 'BoardReport' && filter.targetId)), 'always filtered by userId');
      return { deletedCount: 1 };
    };
    M.deleteOne = async (filter) => { calls.push(`${M.modelName}.deleteOne`); assert.ok(filter && filter._id); return { deletedCount: 1 }; };
  }
  // the leagues this person is in are looked up first (here: none)
  const LeagueMember = USER_DATA_MODELS.find((m) => m.modelName === 'LeagueMember');
  const distinct = LeagueMember.distinct;
  LeagueMember.distinct = () => ({ session: async () => [] });
  restore.push(() => { LeagueMember.distinct = distinct; });
  const la = LoginAttempt.deleteMany;
  LoginAttempt.deleteMany = async () => { calls.push('LoginAttempt.deleteMany'); return { deletedCount: 1 }; };
  restore.push(() => { LoginAttempt.deleteMany = la; });
  return { calls, restore: () => restore.forEach((r) => r()) };
}

test('deleteAccount: all data first, the User document LAST, then the sign-in counters', async () => {
  const s = stubAll();
  try {
    const out = await deleteAccount('65f0000000000000000000a1', 'a@b.co');
    assert.strictEqual(out.transaction, false, 'no connection here: the step-by-step path');
    const iUser = s.calls.indexOf('User.deleteOne');
    assert.ok(iUser > 0);
    for (const M of USER_DATA_MODELS) assert.ok(s.calls.indexOf(`${M.modelName}.deleteMany`) < iUser, M.modelName);
    assert.ok(s.calls.includes('LoginAttempt.deleteMany'));
  } finally { s.restore(); }
});

test('deleteAccount: a failure in Workout.deleteMany leaves the User in place, and a second run finishes the job', async () => {
  const uid = '65f0000000000000000000a2';
  let s = stubAll({ failOn: 'Workout' });
  try {
    await assert.rejects(deleteAccount(uid, 'b@b.co'), /simulated failure/);
    assert.ok(!s.calls.includes('User.deleteOne'), 'the account must still exist so the user can retry');
  } finally { s.restore(); }
  s = stubAll();
  try {
    await deleteAccount(uid, 'b@b.co');
    assert.ok(s.calls.includes('User.deleteOne'));
  } finally { s.restore(); }
});

test('after deletion, a write queued behind it for the same user is refused (no orphan data)', async () => {
  const uid = '65f0000000000000000000a3';
  const s = stubAll();
  try {
    const del = deleteAccount(uid, 'c@b.co');
    const queued = withUserLock(uid, async () => 'wrote a meal');
    await del;
    await assert.rejects(queued, (e) => e.code === 'USER_CLOSED');
    assert.strictEqual(await withUserLock('65f0000000000000000000a4', async () => 'other user ok'), 'other user ok');
  } finally { s.restore(); }
});

test('resetUserData: every logged data model, never the User or the photo-scan counter', async () => {
  const s = stubAll();
  try {
    const counts = await resetUserData('65f0000000000000000000a5');
    assert.strictEqual(Object.keys(counts).length, USER_DATA_MODELS.length - 1);
    assert.ok(!s.calls.includes('PhotoQuota.deleteMany'), 'a reset must not hand out the free scans again');
    assert.ok(!s.calls.includes('User.deleteOne'));
  } finally { s.restore(); }
});
