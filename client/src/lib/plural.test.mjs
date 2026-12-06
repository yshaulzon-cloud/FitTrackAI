// Run with:  node --test src/lib/plural.test.mjs   (from client/)
// These read the real catalogs, so a missing plural form in a language fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { daysWord, daysLabel, streakHeadline, streakChip } from './plural.mjs';
import { makeTranslator } from './i18n.mjs';

const LOCALES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'locales');
const read = (id) => (fs.existsSync(path.join(LOCALES, `${id}.json`)) ? JSON.parse(fs.readFileSync(path.join(LOCALES, `${id}.json`), 'utf8')) : null);
const CATALOGS = Object.fromEntries(['he', 'en', 'en-US', 'en-GB', 'en-AU', 'en-001', 'ru', 'ar', 'fr', 'zh'].map((id) => [id, read(id)]).filter(([, c]) => c));
const translator = (variant, locale) => makeTranslator({ variant, catalogs: CATALOGS, locale }).tr;
const he = translator('he', 'he-IL');
const en = translator('en-US', 'en-US');

test('Hebrew: 1 is "יום", everything else "ימים"', () => {
  assert.equal(daysWord(1, he), 'יום');
  for (const n of [0, 2, 3, 7, 11, 100]) assert.equal(daysWord(n, he), 'ימים');
});

test('English: 1 is "day", everything else "days"', () => {
  assert.equal(daysWord(1, en), 'day');
  for (const n of [0, 2, 30]) assert.equal(daysWord(n, en), 'days');
});

test('accepts numeric strings', () => {
  assert.equal(daysWord('1', he), 'יום');
});

test('daysLabel never prints "1 ימים" or "1 days"', () => {
  assert.equal(daysLabel(1, he), '1 יום');
  assert.equal(daysLabel(1, en), '1 day');
  assert.equal(daysLabel(4, he), '4 ימים');
  assert.equal(daysLabel(4, en), '4 days');
});

test('streak phrases', () => {
  assert.equal(streakHeadline(1, he), 'רצף של יום');
  assert.equal(streakHeadline(5, he), 'רצף של 5 ימים');
  assert.equal(streakHeadline(1, en), '1-day streak');
  assert.equal(streakChip(1, he), '1 יום ברצף');
  assert.equal(streakChip(12, he), '12 ימים ברצף');
  assert.equal(streakChip(3, en), '3-day streak');
});

// Every translated language must carry the plural forms its own rules use (Russian has one/few/many, Arabic six…).
test('each translated catalog has every plural form its language needs', () => {
  const intl = { ru: 'ru-RU', ar: 'ar', fr: 'fr-FR', zh: 'zh-CN', he: 'he-IL' };
  for (const [id, locale] of Object.entries(intl)) {
    const catalog = CATALOGS[id];
    if (!catalog) continue;
    const needed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    for (const key of Object.keys(catalog).filter((k) => k.startsWith('plural.'))) {
      const entry = catalog[key];
      assert.equal(typeof entry, 'object', `${id} ${key} must be a plural entry`);
      assert.equal(typeof entry.other, 'string', `${id} ${key} needs "other"`);
      for (const category of needed) {
        if (id === 'he' && (category === 'two' || category === 'many')) continue; // Hebrew words here are the same from 2 up
        if (category === 'many' && (id === 'fr')) continue; // French "many" is only for millions
        assert.ok(typeof entry[category] === 'string' || category === 'other', `${id} ${key} is missing the "${category}" form`);
      }
    }
  }
});

test('Russian and Arabic day counts follow their own rules', () => {
  if (!CATALOGS.ru || !CATALOGS.ar) return;
  const ru = translator('ru', 'ru-RU');
  assert.match(daysLabel(1, ru), /^1 день$/);
  assert.match(daysLabel(2, ru), /^2 дня$/);
  assert.match(daysLabel(5, ru), /^5 дней$/);
  assert.match(daysLabel(21, ru), /^21 день$/);
  const ar = translator('ar', 'ar');
  assert.ok(daysLabel(1, ar).includes('يوم'));
  assert.notEqual(daysLabel(1, ar), daysLabel(11, ar));
});
