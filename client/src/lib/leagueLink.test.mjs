import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  cleanLeagueCode, codeFromLink, codeFromPath, heldLeagueCode, holdLeagueCode, leagueLink, onLeagueLink,
} from './leagueLink.mjs';

const storage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};

test('a typed code may have small letters, spaces and dashes', () => {
  assert.equal(cleanLeagueCode(' abcd 2345 '), 'ABCD2345');
  assert.equal(cleanLeagueCode('ABCD-2345'), 'ABCD2345');
  for (const bad of ['', 'ABCD234', 'ABCD23456', 'ABCD234O', 'ABCD2341', '<script>', null, undefined]) {
    assert.equal(cleanLeagueCode(bad), '', String(bad));
  }
});

test('only a league link of ours gives a code', () => {
  const link = leagueLink('ABCD2345');
  assert.equal(link, 'https://app.digtal-c.co.il/league/ABCD2345');
  assert.equal(codeFromLink(link), 'ABCD2345');
  assert.equal(codeFromLink(`${link}/`), 'ABCD2345');
  assert.equal(codeFromLink(`${link}?utm=x`), 'ABCD2345');
  for (const bad of [
    'https://evil.example/league/ABCD2345',
    'http://app.digtal-c.co.il/league/ABCD2345',
    'https://app.digtal-c.co.il.evil.example/league/ABCD2345',
    'https://app.digtal-c.co.il/league/ABCD234',
    'https://app.digtal-c.co.il/league/ABCD2345/more',
    'https://app.digtal-c.co.il/other/ABCD2345',
    'not a link', '', null,
  ]) {
    assert.equal(codeFromLink(bad), '', String(bad));
  }
  assert.equal(codeFromPath('/league/abcd2345'), 'ABCD2345');
  assert.equal(codeFromPath('/league/ABCD%202345'), '');
});

test('the code is held until it is cleared, and a new one is announced', () => {
  const store = storage();
  const target = new EventTarget();
  let heard = 0;
  const off = onLeagueLink(() => { heard += 1; }, target);
  assert.equal(heldLeagueCode(store), '');
  holdLeagueCode(store, 'abcd2345', target);
  assert.equal(heldLeagueCode(store), 'ABCD2345');
  assert.equal(heard, 1);
  holdLeagueCode(store, '', target);
  assert.equal(heldLeagueCode(store), '');
  assert.equal(heard, 1);
  off();
});

test('the app and the server accept the same codes', () => {
  const server = createRequire(import.meta.url)('../../../server/utils/adFree.js');
  for (const c of server.CODE_ALPHABET) assert.equal(cleanLeagueCode(c.repeat(server.CODE_LENGTH)), c.repeat(server.CODE_LENGTH));
  for (const c of '01ILO') assert.equal(cleanLeagueCode(c.repeat(server.CODE_LENGTH)), '', c);
});
