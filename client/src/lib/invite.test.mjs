import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CODE_LENGTH, cleanCode, codeFromReferrer, heldInviteCode, holdInviteCode, inviteLink } from './invite.mjs';

const mem = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('the link carries the code through Google Play and back', () => {
  const link = inviteLink('ABCD2345');
  assert.match(link, /^https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.areto\.app&referrer=/);
  const referrer = new URL(link).searchParams.get('referrer');
  assert.equal(codeFromReferrer(referrer), 'ABCD2345');
});

test('an ordinary install (no invite) gives no code', () => {
  for (const r of ['utm_source=google-play&utm_medium=organic', '', null, 'invite=short', 'xinvite=ABCD2345']) {
    assert.equal(codeFromReferrer(r), '', String(r));
  }
});

test('typing is forgiving, anything else is ignored', () => {
  assert.equal(cleanCode(' abcd-2345 '), 'ABCD2345');
  assert.equal(cleanCode('abc'), '');
  assert.equal(cleanCode(undefined), '');
});

test('the phone holds one code until it is cleared', () => {
  const s = mem();
  assert.equal(heldInviteCode(s), '');
  holdInviteCode(s, 'abcd2345');
  assert.equal(heldInviteCode(s), 'ABCD2345');
  holdInviteCode(s, '');
  assert.equal(heldInviteCode(s), '');
});

test('the app and the server agree on the code length', () => {
  const server = createRequire(import.meta.url)('../../../server/utils/adFree.js');
  assert.equal(CODE_LENGTH, server.CODE_LENGTH);
});
