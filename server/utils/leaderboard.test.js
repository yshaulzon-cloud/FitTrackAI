// The pure rules of the weekly XP table: where a week begins and ends, which nicknames are accepted,
// ranking and who wins. (The database side was checked against an in-memory MongoDB.)
// Run: cd server && node --test utils/leaderboard.test.js
const test = require('node:test');
const assert = require('node:assert');
const { weekStart, weekKey, weekEndOfKey, cleanNickname, rankRows, winnersOf } = require('./leaderboard');

test('a week runs from Sunday 00:00 to Saturday 24:00, Israel time', () => {
  // Sunday 6 Dec 2026 00:00 in Israel (UTC+2) is Saturday 22:00 UTC
  assert.strictEqual(weekKey(new Date('2026-12-05T21:59:59Z')), '2026-11-29');
  assert.strictEqual(weekKey(new Date('2026-12-05T22:00:00Z')), '2026-12-06');
  assert.strictEqual(weekKey(new Date('2026-12-12T21:59:59Z')), '2026-12-06');
  assert.strictEqual(weekKey(new Date('2026-12-12T22:00:00Z')), '2026-12-13');
  assert.strictEqual(weekStart(new Date('2026-12-09T10:00:00Z')).toISOString(), '2026-12-05T22:00:00.000Z');
  assert.strictEqual(weekEndOfKey('2026-12-06').toISOString(), '2026-12-12T22:00:00.000Z');
});

test('weeks around a clock change keep their local midnights', () => {
  // clocks go back on Sunday 25 Oct 2026: that Sunday starts at UTC+3 and ends at UTC+2
  assert.strictEqual(weekStart(new Date('2026-10-28T12:00:00Z')).toISOString(), '2026-10-24T21:00:00.000Z');
  assert.strictEqual(weekEndOfKey('2026-10-25').toISOString(), '2026-10-31T22:00:00.000Z');
});

test('nickname: 2 to 20 characters of letters, numbers and spaces, in any language', () => {
  assert.strictEqual(cleanNickname('  דן   כהן '), 'דן כהן');
  assert.strictEqual(cleanNickname("O'Neil_2.0"), "O'Neil_2.0");
  assert.strictEqual(cleanNickname('राहुल'), 'राहुल');
  assert.strictEqual(cleanNickname('ab'), 'ab');
  assert.strictEqual(cleanNickname('a'.repeat(20)), 'a'.repeat(20));
  for (const bad of ['a', 'a'.repeat(21), 'me@mail.com', 'http://x.co', '<b>hi</b>', '   ', '..', 'ab‮cd', 'two\nlines', 42, null, undefined, {}]) {
    assert.strictEqual(cleanNickname(bad), null, String(bad));
  }
});

const row = (nickname, xp) => ({ userId: nickname, nickname, xp });

test('ranking: most XP first, equal XP shares a rank', () => {
  const ranked = rankRows([row('c', 10), row('a', 80), row('b', 80), row('d', 0)]);
  assert.deepStrictEqual(ranked.map((r) => [r.nickname, r.rank]), [['a', 1], ['b', 1], ['c', 3], ['d', 4]]);
});

test('winner: needs two people with XP; a tie at the top makes all of them winners', () => {
  assert.deepStrictEqual(winnersOf([row('a', 90)]), []);
  assert.deepStrictEqual(winnersOf([row('a', 90), row('b', 0)]), []);
  assert.deepStrictEqual(winnersOf([row('a', 0), row('b', 0)]), []);
  assert.deepStrictEqual(winnersOf([row('a', 90), row('b', 50), row('c', 20)]).map((r) => r.nickname), ['a']);
  assert.deepStrictEqual(winnersOf([row('a', 90), row('b', 90), row('c', 20)]).map((r) => r.nickname), ['a', 'b']);
});
