import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOARD_TOP, layoutBoard } from './boardLayout.mjs';

const row = (rank, xp, isMe = false) => ({ rank, xp, isMe, nickname: `n${rank}`, ...(!isMe && { id: `id${rank}-${xp}` }) });
const ranks = (rows) => rows.map((r) => r.rank);
const table = (count) => Array.from({ length: count }, (_, i) => row(i + 1, 1000 - i));

test('the size of the top matches the server', () => {
  const server = fs.readFileSync(new URL('../../../server/utils/leaderboard.js', import.meta.url), 'utf8');
  assert.match(server, new RegExp(`const TOP = ${BOARD_TOP};`));
});

test('nobody, one, two and three scoring rows', () => {
  assert.deepEqual(layoutBoard([]), { podium: [], rest: [], apart: null });
  assert.deepEqual(ranks(layoutBoard([row(1, 50)]).podium), [1]);
  assert.deepEqual(ranks(layoutBoard(table(2)).podium), [1, 2]);
  assert.deepEqual(ranks(layoutBoard(table(3)).podium), [1, 2, 3]);
  assert.deepEqual(layoutBoard(table(3)).rest, []);
});

test('the fourth row onwards is the list', () => {
  const { podium, rest, apart } = layoutBoard(table(6));
  assert.deepEqual(ranks(podium), [1, 2, 3]);
  assert.deepEqual(ranks(rest), [4, 5, 6]);
  assert.equal(apart, null);
});

test('a tie for first keeps the real ranks', () => {
  assert.deepEqual(ranks(layoutBoard([row(1, 900), row(1, 900), row(3, 700)]).podium), [1, 1, 3]);
});

test('a hidden user leaves a gap in the ranks, not on the podium', () => {
  const { podium, rest } = layoutBoard([row(1, 900), row(3, 700), row(4, 600), row(5, 500)]);
  assert.deepEqual(ranks(podium), [1, 3, 4]);
  assert.deepEqual(ranks(rest), [5]);
});

test('my row under the top twenty is set apart', () => {
  const { podium, rest, apart } = layoutBoard([...table(BOARD_TOP), row(25, 10, true)]);
  assert.equal(apart.rank, 25);
  assert.equal(podium.length + rest.length, BOARD_TOP);
  // …and the twentieth place is part of the list
  const full = layoutBoard([...table(BOARD_TOP - 1), row(20, 10, true)]);
  assert.equal(full.apart, null);
  assert.equal(full.rest.at(-1).isMe, true);
});

test('with no XP yet my row stands alone, under the others', () => {
  const { podium, apart } = layoutBoard([row(1, 90), row(2, 80), row(3, 0, true)]);
  assert.deepEqual(ranks(podium), [1, 2]);
  assert.equal(apart.isMe, true);
  assert.deepEqual(layoutBoard([row(1, 0, true)]).podium, []);
});

test('my place in the top three stays on the podium', () => {
  const { podium, apart } = layoutBoard([row(1, 90), row(2, 80, true)]);
  assert.equal(podium[1].isMe, true);
  assert.equal(apart, null);
});
