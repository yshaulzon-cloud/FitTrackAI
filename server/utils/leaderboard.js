// The weekly XP table. Opt-in only: a person appears in it after accepting the nickname rules and
// choosing a nickname, and what leaves the server about them is that nickname, the week's XP, the rank
// and a random row handle (to report or hide it) — never the account id, e-mail or name.
// Private leagues (utils/leagues.js) use the same nickname, rules and moderation, without putting the
// person in this public table.
//
// Moderation: any participant can report or hide a row. Three different reporters take a nickname out
// by themselves; an admin can remove or dismiss it sooner (routes/admin.js). A removed nickname cannot
// be used again.
//
// One week for everybody: Sunday 00:00 to Saturday 24:00, Israel time. There is no scheduler (free
// hosting): a finished week is closed by the first request that comes after it, and closing twice
// changes nothing. The winner gets the 'weekly_champion' badge; it takes at least two people with XP
// that week, and a tie at the top makes all of them winners.
const crypto = require('crypto');
const WeeklyXP = require('../models/WeeklyXP');
const BoardWeek = require('../models/BoardWeek');
const BoardReport = require('../models/BoardReport');
const Progression = require('../models/Progression');
const LeagueMember = require('../models/LeagueMember');
const { startOfUserDay, startOfUserDayOffset } = require('./dates');
const { withUserLock } = require('./userLock');
const { logError } = require('./securityLog');

const BOARD_TZ = 'Asia/Jerusalem';
const TOP = 20;
const WINNER_BADGE = 'weekly_champion';
const NICKNAME_MIN = 2;
const NICKNAME_MAX = 20;
const REPORTS_TO_REMOVE = 3;
const HIDDEN_MAX = 500;

const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: BOARD_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const weekday = new Intl.DateTimeFormat('en-US', { timeZone: BOARD_TZ, weekday: 'short' });
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HALF_DAY = 12 * 3600000;

// The instant of Sunday 00:00 (Israel) of the week that holds `date`.
function weekStart(date = new Date()) {
  const day = startOfUserDay(BOARD_TZ, date);
  const index = WEEKDAYS.indexOf(weekday.format(new Date(day.getTime() + HALF_DAY)));
  return startOfUserDayOffset(BOARD_TZ, -index, day);
}

const weekKey = (date = new Date()) => ymd.format(new Date(weekStart(date).getTime() + HALF_DAY));

// The first instant after the week that is named by its Sunday ("2026-12-06").
function weekEndOfKey(key) {
  const start = weekStart(new Date(`${key}T12:00:00Z`));
  return startOfUserDayOffset(BOARD_TZ, 7, start);
}

// Letters and digits of any language, spaces and . _ ' - only: no e-mail addresses, no links with
// slashes, no invisible direction marks. → the cleaned nickname, or null.
function cleanNickname(value) {
  if (typeof value !== 'string') return null;
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ');
  const length = [...name].length;
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) return null;
  if (!/^[\p{L}\p{M}\p{N} ._'-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
  return name;
}

// Most XP first; equal XP shares a rank (1, 1, 3).
function rankRows(rows) {
  const sorted = [...rows].sort((a, b) => b.xp - a.xp || a.nickname.localeCompare(b.nickname));
  let rank = 0;
  return sorted.map((row, i) => {
    if (i === 0 || row.xp !== sorted[i - 1].xp) rank = i + 1;
    return { ...row, rank };
  });
}

function winnersOf(rows) {
  const scored = rows.filter((r) => r.xp > 0);
  if (scored.length < 2) return [];
  const best = Math.max(...scored.map((r) => r.xp));
  return scored.filter((r) => r.xp === best);
}

// ── The weekly counter ──────────────────────────────────
// A failure here must never cost somebody their XP or block a deletion, so it is logged and swallowed.
async function addWeeklyXP(userId, amount, date = new Date()) {
  if (!(amount > 0)) return;
  try {
    await WeeklyXP.updateOne({ userId, week: weekKey(date) }, { $inc: { xp: amount } }, { upsert: true });
  } catch (err) {
    logError('Weekly XP add error:', err);
  }
}

// Taken back from the week it was given in (`grantedAt`), never from the current one. No upsert: a
// week that was never counted stays uncounted.
async function removeWeeklyXP(userId, amount, grantedAt = new Date()) {
  if (!(amount > 0)) return;
  try {
    await WeeklyXP.updateOne({ userId, week: weekKey(grantedAt) }, { $inc: { xp: -amount } });
  } catch (err) {
    logError('Weekly XP remove error:', err);
  }
}

// ── Reading the table ───────────────────────────────────
// Everyone who joined (and had joined before `before`), with their XP of week `key`.
async function participantsOf(key, before) {
  const members = await Progression.find({ 'board.joined': true }).select('userId board').lean();
  const eligible = before ? members.filter((m) => !m.board.joinedAt || m.board.joinedAt < before) : members;
  if (!eligible.length) return [];
  const counters = await WeeklyXP.find({ week: key, userId: { $in: eligible.map((m) => m.userId) } }).select('userId xp').lean();
  const xpOf = new Map(counters.map((c) => [String(c.userId), Math.max(0, c.xp)]));
  return eligible.map((m) => ({
    userId: String(m.userId), publicId: m.board.publicId || '', nickname: m.board.nickname, xp: xpOf.get(String(m.userId)) || 0,
  }));
}

// What GET /progression/leaderboard answers. Someone who did not join sees no table at all.
async function boardFor(userId, now = new Date()) {
  const mine = await Progression.findOne({ userId }).select('board').lean();
  const start = weekStart(now);
  const week = { start: weekKey(now), endsAt: startOfUserDayOffset(BOARD_TZ, 7, start).toISOString() };
  if (!mine?.board?.joined) {
    // a nickname without `joined` belongs to somebody who is only in private leagues
    return {
      joined: false, week,
      ...(mine?.board?.nickname && { nickname: mine.board.nickname }),
      ...(mine?.board?.wasRemoved && { removed: true }),
    };
  }

  const rows = await participantsOf(week.start);
  // ranks are the real ones, counted before this user's hidden rows are left out
  const ranked = rankRows(rows);
  const hidden = new Set(mine.board.hidden || []);
  const visible = ranked.filter((r) => !hidden.has(r.publicId));
  const pub = (r) => {
    const isMe = r.userId === String(userId);
    return { rank: r.rank, nickname: r.nickname, xp: r.xp, isMe, ...(!isMe && r.publicId && { id: r.publicId }) };
  };
  const top = visible.filter((r) => r.xp > 0).slice(0, TOP);
  // my own row is always there, also with 0 XP or far below the top
  const me = ranked.find((r) => r.userId === String(userId));
  if (me && !top.includes(me)) top.push(me);
  return {
    joined: true,
    nickname: mine.board.nickname,
    week,
    participants: rows.length,
    // how many have XP this week, hidden rows included: that decides whether there can be a winner
    scored: rows.filter((r) => r.xp > 0).length,
    hidden: rows.length - visible.length,
    entries: top.map(pub),
  };
}

// ── Joining, leaving, moderating ────────────────────────
const NOT_IN = { joined: false, nickname: '', joinedAt: null };
const boardFields = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [`board.${k}`, v]));

// Join, or change the nickname. The Progression document must exist. → { ok } or { code }.
async function join(userId, nickname, acceptRules, now = new Date()) {
  return withUserLock(userId, async () => {
    const mine = (await Progression.findOne({ userId }).select('board').lean())?.board || {};
    if (!mine.rulesAcceptedAt && acceptRules !== true) return { code: 'RULES_REQUIRED' };
    if ((mine.removed || []).includes(nickname.toLowerCase())) return { code: 'NICKNAME_REMOVED' };
    await Progression.updateOne({ userId }, { $set: boardFields({
      joined: true,
      nickname,
      joinedAt: mine.joined ? mine.joinedAt : now,
      publicId: mine.publicId || crypto.randomBytes(12).toString('hex'),
      rulesAcceptedAt: mine.rulesAcceptedAt || now,
      wasRemoved: false,
    }) });
    return { ok: true };
  });
}

// The nickname and the rules without joining the public table (for private leagues). With no
// nickname given, what the person already has must be enough. The Progression document must exist.
async function setIdentity(userId, nickname, acceptRules, now = new Date()) {
  return withUserLock(userId, async () => {
    const mine = (await Progression.findOne({ userId }).select('board').lean())?.board || {};
    if (nickname === undefined) return mine.nickname && mine.rulesAcceptedAt ? { ok: true } : { code: 'NICKNAME_REQUIRED' };
    if (!mine.rulesAcceptedAt && acceptRules !== true) return { code: 'RULES_REQUIRED' };
    if ((mine.removed || []).includes(nickname.toLowerCase())) return { code: 'NICKNAME_REMOVED' };
    await Progression.updateOne({ userId }, { $set: boardFields({
      nickname,
      publicId: mine.publicId || crypto.randomBytes(12).toString('hex'),
      rulesAcceptedAt: mine.rulesAcceptedAt || now,
      wasRemoved: false,
    }) });
    return { ok: true };
  });
}

// Leaving removes the nickname, unless a private league still shows it; the choices about what to
// hide stay for a return.
async function leave(userId) {
  await withUserLock(userId, async () => {
    const inLeague = await LeagueMember.exists({ userId });
    const out = inLeague ? { joined: false, joinedAt: null } : NOT_IN;
    await Progression.updateOne({ userId }, { $set: boardFields(out) });
  });
}

// After leaving a league: a nickname that nothing shows any more is not kept.
async function forgetUnusedNickname(userId) {
  await withUserLock(userId, async () => {
    if (await LeagueMember.exists({ userId })) return;
    await Progression.updateOne({ userId, 'board.joined': { $ne: true } }, { $set: { 'board.nickname': '' } });
  });
}

async function hideRow(userId, publicId) {
  await withUserLock(userId, () => Progression.updateOne(
    { userId, 'board.hidden': { $ne: publicId } },
    { $push: { 'board.hidden': { $each: [publicId], $slice: -HIDDEN_MAX } } },
  ));
}

async function showHidden(userId) {
  await withUserLock(userId, () => Progression.updateOne({ userId }, { $set: { 'board.hidden': [] } }));
}

// Take a nickname out of the table and of every league (reports or an admin). → true when it was
// still the one in use.
async function removeNickname(targetId, nickname) {
  const result = await withUserLock(targetId, () => Progression.updateOne(
    { userId: targetId, 'board.nickname': nickname },
    { $set: { ...boardFields(NOT_IN), 'board.wasRemoved': true }, $addToSet: { 'board.removed': nickname.toLowerCase() } },
  ));
  await BoardReport.updateMany({ targetId, nickname }, { $set: { open: false } });
  return result.modifiedCount > 0;
}

// A participant reports a row: it is recorded, hidden from the reporter, and removed for everybody once
// enough different people reported the same nickname. → { ok } or { code }.
async function reportRow(userId, publicId) {
  const mine = await Progression.findOne({ userId }).select('board').lean();
  const joined = !!mine?.board?.joined;
  const myLeagues = await LeagueMember.distinct('leagueId', { userId });
  if (!joined && !myLeagues.length) return { code: 'NOT_JOINED' };
  const target = await Progression.findOne({ 'board.publicId': publicId, 'board.nickname': { $ne: '' } }).select('userId board').lean();
  if (!target || String(target.userId) === String(userId)) return { code: 'ROW_NOT_FOUND' };
  // only a row the reporter can see: both in the public table, or both in the same league
  const visible = (joined && target.board.joined)
    || (myLeagues.length > 0 && !!(await LeagueMember.exists({ userId: target.userId, leagueId: { $in: myLeagues } })));
  if (!visible) return { code: 'ROW_NOT_FOUND' };
  const { nickname } = target.board;
  await BoardReport.updateOne(
    { userId, targetId: target.userId, nickname },
    { $setOnInsert: { open: true, createdAt: new Date() } },
    { upsert: true },
  );
  await hideRow(userId, publicId);
  const reports = await BoardReport.countDocuments({ targetId: target.userId, nickname, open: true });
  if (reports >= REPORTS_TO_REMOVE) await removeNickname(target.userId, nickname);
  return { ok: true };
}

// For the admin screen: open reports, one line per reported nickname.
async function openReports() {
  const rows = await BoardReport.aggregate([
    { $match: { open: true } },
    { $group: { _id: { targetId: '$targetId', nickname: '$nickname' }, reports: { $sum: 1 }, last: { $max: '$createdAt' } } },
    { $sort: { reports: -1, last: -1 } },
    { $limit: 100 },
  ]);
  return rows.map((r) => ({ targetId: String(r._id.targetId), nickname: r._id.nickname, reports: r.reports, last: r.last }));
}

async function dismissReports(targetId, nickname) {
  await BoardReport.updateMany({ targetId, nickname }, { $set: { open: false } });
}

// ── Closing finished weeks ──────────────────────────────
async function awardWinner(userId) {
  await withUserLock(userId, () => Progression.updateOne(
    { userId, 'badges.id': { $ne: WINNER_BADGE } },
    { $push: { badges: { id: WINNER_BADGE, unlockedAt: new Date() } } },
  ));
}

let checkedForWeek = null; // this process has already closed everything before that week

// Safe to call on every request. Must not be called while holding a user lock (awarding takes one).
async function closeFinishedWeeks(now = new Date()) {
  const current = weekKey(now);
  if (checkedForWeek === current) return;
  const past = await WeeklyXP.distinct('week', { week: { $lt: current } });
  const done = new Set((await BoardWeek.find({ _id: { $in: past } }).select('_id').lean()).map((w) => w._id));
  for (const key of past.filter((k) => !done.has(k)).sort()) {
    const winners = winnersOf(await participantsOf(key, weekEndOfKey(key)));
    for (const winner of winners) await awardWinner(winner.userId);
    // marked only after the badges are in: a crash in between repeats a harmless step
    await BoardWeek.updateOne({ _id: key }, { $setOnInsert: { closedAt: new Date() } }, { upsert: true });
  }
  checkedForWeek = current;
}

function resetClosedCache() { checkedForWeek = null; }

module.exports = {
  BOARD_TZ,
  TOP,
  WINNER_BADGE,
  NICKNAME_MIN,
  NICKNAME_MAX,
  REPORTS_TO_REMOVE,
  join,
  setIdentity,
  leave,
  forgetUnusedNickname,
  hideRow,
  showHidden,
  reportRow,
  removeNickname,
  openReports,
  dismissReports,
  weekStart,
  weekKey,
  weekEndOfKey,
  cleanNickname,
  rankRows,
  winnersOf,
  addWeeklyXP,
  removeWeeklyXP,
  boardFor,
  closeFinishedWeeks,
  resetClosedCache,
};
