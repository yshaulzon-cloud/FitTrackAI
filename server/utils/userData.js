// Everything the app stores about one user, in one place (security round 3, task 11).
//
// USER_DATA_MODELS lists every model whose documents carry a userId. utils/userData.test.js fails when
// a model with a userId is added to server/models without being listed here, so a new collection can
// never be left behind by "delete my account" or "reset my data".
//
// deleteAccount: under the user's lock, the data first and the User document LAST. When the database
// supports transactions (Atlas is a replica set, M0 included) it all runs in one transaction: either
// everything is gone or nothing is. On a standalone server (the local in-memory one) it runs step by
// step in the same order, which is safe to repeat: if a step fails the User still exists, the client
// gets a 500, and the user (still signed in) can simply try again; the second run finishes the job.
// The per-account sign-in counters (keyed by an e-mail tag, no userId) are removed too.
const mongoose = require('mongoose');
const User = require('../models/User');
const Measurement = require('../models/Measurement');
const Nutrition = require('../models/Nutrition');
const Workout = require('../models/Workout');
const Sleep = require('../models/Sleep');
const Progression = require('../models/Progression');
const TrainingProgram = require('../models/TrainingProgram');
const WeighIn = require('../models/WeighIn');
const WeeklyXP = require('../models/WeeklyXP');
const BoardReport = require('../models/BoardReport');
const League = require('../models/League');
const LeagueMember = require('../models/LeagueMember');
const PhotoQuota = require('../models/PhotoQuota');
const { withUserLock, closeUser } = require('./userLock');
const { deleteAllFor } = require('./loginGuard');

// Order: the big logs first; Progression / TrainingProgram last (they are recreated lazily from them).
const USER_DATA_MODELS = [Nutrition, Workout, Sleep, Measurement, WeighIn, WeeklyXP, BoardReport, LeagueMember, PhotoQuota, TrainingProgram, Progression];

function supportsTransactions() {
  if (process.env.DB_TRANSACTIONS === 'off') return false;
  try {
    const type = mongoose.connection.getClient().topology?.description?.type;
    return typeof type === 'string' && type !== 'Single' && type !== 'Unknown';
  } catch {
    return false;
  }
}

// The month's photo-scan counter is not something the person logged: erasing it on "reset my data"
// would hand out the free scans (which cost money) again and again. It goes only with the account.
const KEPT_ON_RESET = [PhotoQuota];

async function deleteData(userId, session, keep = []) {
  const options = session ? { session } : {};
  const leagueIds = await LeagueMember.distinct('leagueId', { userId }).session(session);
  const counts = {};
  for (const Model of USER_DATA_MODELS.filter((m) => !keep.includes(m))) {
    const r = await Model.deleteMany({ userId }, options);
    counts[Model.modelName] = r.deletedCount || 0;
  }
  // a private league this person was the last member of goes too
  for (const leagueId of leagueIds) {
    if (!(await LeagueMember.exists({ leagueId }).session(session))) await League.deleteOne({ _id: leagueId }, options);
  }
  return counts;
}

async function inTransaction(fn) {
  if (!supportsTransactions()) return fn(null);
  return mongoose.connection.transaction((session) => fn(session));
}

// "Reset my data": every logged document goes, the account stays. → counts per model name.
function resetUserData(userId) {
  return withUserLock(userId, () => inTransaction((session) => deleteData(userId, session, KEPT_ON_RESET)));
}

// "Delete my account". → { counts, transaction }
function deleteAccount(userId, email) {
  return withUserLock(userId, async () => {
    const transaction = supportsTransactions();
    const counts = await inTransaction(async (session) => {
      const c = await deleteData(userId, session);
      // and what others reported about this person's nickname
      await BoardReport.deleteMany({ targetId: userId }, session ? { session } : {});
      await User.deleteOne({ _id: userId }, session ? { session } : {});
      return c;
    });
    closeUser(userId);
    try { await deleteAllFor(email); } catch { /* counters expire by themselves within 24 h */ }
    return { counts, transaction };
  });
}

module.exports = { USER_DATA_MODELS, deleteAccount, resetUserData, supportsTransactions };
