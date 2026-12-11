// Private leagues: the same weekly XP as the public table (utils/leaderboard.js), counted only among
// the people who have the league's code. Joining one takes a nickname and the table rules, but does not
// put anybody in the public table. Members see of each other only the nickname, the week's XP, the
// rank and a random row handle (to report or hide it). There is no ranking before three members.
const League = require('../models/League');
const LeagueMember = require('../models/LeagueMember');
const Progression = require('../models/Progression');
const WeeklyXP = require('../models/WeeklyXP');
const board = require('./leaderboard');
const { newCode, normalizeCode } = require('./adFree'); // the same 8-character codes as invitations
const { withUserLock } = require('./userLock');

const MIN_RANKED = 3;
const MAX_MEMBERS = 50;
const MAX_LEAGUES = 5;

// What a person typed, or what arrived in a link: small letters, spaces and dashes are fine.
const leagueCode = (value) => (typeof value === 'string' ? normalizeCode(value.replace(/[\s-]/g, '')) : null);

async function findLeague(value) {
  const code = leagueCode(value);
  return code ? League.findOne({ code }).lean() : null;
}

const countIn = (leagueId) => LeagueMember.countDocuments({ leagueId });
const countOf = (userId) => LeagueMember.countDocuments({ userId });

// Members with their nickname, the longest-standing first. Somebody whose nickname was removed after
// reports is left out until they choose another.
async function membersOf(leagueId) {
  const members = await LeagueMember.find({ leagueId }).sort({ joinedAt: 1, _id: 1 }).lean();
  const docs = await Progression.find({ userId: { $in: members.map((m) => m.userId) } }).select('userId board').lean();
  const boardOf = new Map(docs.map((d) => [String(d.userId), d.board || {}]));
  return members
    .map((m) => {
      const theirs = boardOf.get(String(m.userId)) || {};
      return { userId: String(m.userId), nickname: theirs.nickname || '', publicId: theirs.publicId || '' };
    })
    .filter((m) => m.nickname);
}

// One league as `userId` sees it this week.
async function viewOf(league, userId, hidden, week) {
  const members = await membersOf(league._id);
  const view = { code: league.code, owner: members[0]?.nickname || '', members: members.length };
  if (members.length < MIN_RANKED) return { ...view, missing: MIN_RANKED - members.length, entries: [] };
  const counters = await WeeklyXP.find({ week, userId: { $in: members.map((m) => m.userId) } }).select('userId xp').lean();
  const xpOf = new Map(counters.map((c) => [String(c.userId), Math.max(0, c.xp)]));
  // ranks are the real ones, counted before this user's hidden rows are left out
  const ranked = board.rankRows(members.map((m) => ({ ...m, xp: xpOf.get(m.userId) || 0 })));
  const visible = ranked.filter((r) => r.userId === String(userId) || !hidden.has(r.publicId));
  return {
    ...view,
    scored: ranked.filter((r) => r.xp > 0).length,
    hidden: ranked.length - visible.length,
    entries: visible.map((r) => {
      const isMe = r.userId === String(userId);
      return { rank: r.rank, nickname: r.nickname, xp: r.xp, isMe, ...(!isMe && r.publicId && { id: r.publicId }) };
    }),
  };
}

// What GET /progression/leagues answers.
async function leaguesFor(userId, now = new Date()) {
  const mine = (await Progression.findOne({ userId }).select('board').lean())?.board || {};
  const memberships = await LeagueMember.find({ userId }).sort({ joinedAt: 1, _id: 1 }).lean();
  const found = await League.find({ _id: { $in: memberships.map((m) => m.leagueId) } }).lean();
  const byId = new Map(found.map((l) => [String(l._id), l]));
  const week = board.weekKey(now);
  const hidden = new Set(mine.hidden || []);
  const list = [];
  for (const m of memberships) {
    const league = byId.get(String(m.leagueId));
    if (!league) continue;
    const view = await viewOf(league, userId, hidden, week);
    // without a nickname (it was removed) there is no table until a new one is chosen
    list.push(mine.nickname ? view : { ...view, entries: [] });
  }
  return {
    nickname: mine.nickname || '',
    rulesAccepted: !!mine.rulesAcceptedAt,
    ...(mine.wasRemoved && { removed: true }),
    limits: { minMembers: MIN_RANKED, maxLeagues: MAX_LEAGUES, maxMembers: MAX_MEMBERS },
    leagues: list,
  };
}

// → { ok, opened: code } or { code: why not }. `nickname` is undefined when the person keeps theirs.
async function create(userId, nickname, acceptRules) {
  if (await countOf(userId) >= MAX_LEAGUES) return { code: 'TOO_MANY_LEAGUES' };
  const identity = await board.setIdentity(userId, nickname, acceptRules);
  if (identity.code) return identity;
  return withUserLock(userId, async () => {
    if (await countOf(userId) >= MAX_LEAGUES) return { code: 'TOO_MANY_LEAGUES' };
    for (let attempt = 1; ; attempt++) {
      try {
        const league = await League.create({ code: newCode() });
        await LeagueMember.create({ userId, leagueId: league._id });
        return { ok: true, opened: league.code };
      } catch (err) {
        if (err.code !== 11000 || attempt >= 5) throw err; // 11000 = that code is taken: draw another
      }
    }
  });
}

async function whyNotJoin(userId, leagueId) {
  if (await countIn(leagueId) >= MAX_MEMBERS) return 'LEAGUE_FULL';
  if (await countOf(userId) >= MAX_LEAGUES) return 'TOO_MANY_LEAGUES';
  return null;
}

// Somebody who is already in it just gets it opened.
async function join(userId, value, nickname, acceptRules) {
  const league = await findLeague(value);
  if (!league) return { code: 'CODE_NOT_FOUND' };
  const member = await LeagueMember.exists({ userId, leagueId: league._id });
  const refused = member ? null : await whyNotJoin(userId, league._id);
  if (refused) return { code: refused };
  if (!member || nickname !== undefined) {
    const identity = await board.setIdentity(userId, nickname, acceptRules);
    if (identity.code) return identity;
  }
  if (!member) {
    // one at a time per league, so two people cannot both take the last place
    const late = await withUserLock(`league:${league._id}`, () => withUserLock(userId, async () => {
      if (!(await League.exists({ _id: league._id }))) return 'CODE_NOT_FOUND';
      const why = await whyNotJoin(userId, league._id);
      if (why) return why;
      await LeagueMember.updateOne({ userId, leagueId: league._id }, { $setOnInsert: { joinedAt: new Date() } }, { upsert: true });
      return null;
    }));
    if (late) return { code: late };
  }
  return { ok: true, opened: league.code };
}

// The creator leaving changes nothing for the others; the last one out deletes the league.
async function leave(userId, value) {
  const league = await findLeague(value);
  if (!league) return { code: 'CODE_NOT_FOUND' };
  const wasIn = await withUserLock(`league:${league._id}`, async () => {
    const { deletedCount } = await LeagueMember.deleteOne({ userId, leagueId: league._id });
    if (!deletedCount) return false;
    if (!(await LeagueMember.exists({ leagueId: league._id }))) await League.deleteOne({ _id: league._id });
    return true;
  });
  if (!wasIn) return { code: 'CODE_NOT_FOUND' };
  await board.forgetUnusedNickname(userId);
  return { ok: true };
}

// "Join X's league?" — what somebody holding the code may see before they are in.
async function preview(userId, value) {
  const league = await findLeague(value);
  if (!league) return null;
  const members = await membersOf(league._id);
  return {
    code: league.code,
    owner: members[0]?.nickname || '',
    members: members.length,
    member: !!(await LeagueMember.exists({ userId, leagueId: league._id })),
    full: (await countIn(league._id)) >= MAX_MEMBERS,
  };
}

module.exports = { MIN_RANKED, MAX_MEMBERS, MAX_LEAGUES, leagueCode, leaguesFor, create, join, leave, preview };
