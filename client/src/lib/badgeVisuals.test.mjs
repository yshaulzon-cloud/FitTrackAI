import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { ALL_BADGES, badgeVisual } from './badgeVisuals.mjs';

const require = createRequire(import.meta.url);
const { BADGES } = require('../../../server/utils/progression.js');
const catalog = (id) => JSON.parse(fs.readFileSync(new URL(`../locales/${id}.json`, import.meta.url), 'utf8'));

test('the client lists exactly the badges the server can award', () => {
  assert.deepEqual([...ALL_BADGES].sort(), BADGES.map((b) => b.id).sort());
});

test('every badge has its own icon, and the two of a family differ by their number', () => {
  const seen = new Set();
  for (const id of ALL_BADGES) {
    const v = badgeVisual(id);
    assert.ok(v.icon, `${id} has no icon`);
    const key = `${v.icon}/${v.tier}`;
    assert.ok(!seen.has(key), `${id} looks exactly like another badge (${key})`);
    seen.add(key);
  }
});

test('every badge has a name and a description in Hebrew and English', () => {
  for (const lang of ['he', 'en']) {
    const c = catalog(lang);
    for (const id of ALL_BADGES) {
      assert.ok(c[`t.badge_${id}`], `${lang}: t.badge_${id}`);
      assert.ok(c[`t.badge_${id}_desc`], `${lang}: t.badge_${id}_desc`);
    }
  }
});

test('big XP numbers are shortened on the medal', () => {
  assert.equal(badgeVisual('xp_2500').tier, '2.5K');
  assert.equal(badgeVisual('xp_25000').tier, '25K');
  assert.equal(badgeVisual('xp_500').tier, '500');
  assert.equal(badgeVisual('first_sleep').tier, '');
});

test('every badge icon is drawn in the line icon set', () => {
  const source = fs.readFileSync(new URL('../components/LineIcon.jsx', import.meta.url), 'utf8');
  for (const id of ALL_BADGES) {
    const { icon } = badgeVisual(id);
    // a drawing is `name: <path …>` or `name: (<>…</>)`
    assert.match(source, new RegExp(`\\n  ${icon}: [(<]`), `${id}: no drawing named ${icon}`);
  }
});
