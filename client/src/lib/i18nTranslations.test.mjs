// The ten translated catalogs (src/locales/<base>.json). They were written at development time (no translation service in
// the app) and are loaded lazily, so a broken file would only show up on the phone of someone who picked that language.
// These tests read the real files and check what a machine can check: the same keys as en.json, the same placeholders,
// the plural forms each language really needs, Latin digits, no Hebrew leaking in. Wording is for a human reviewer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeholdersOf, isPluralEntry } from './i18n.mjs';

const LOCALES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'locales');
const readJson = (id) => JSON.parse(fs.readFileSync(path.join(LOCALES, `${id}.json`), 'utf8'));
const en = readJson('en');

const TRANSLATED = ['zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id'];
// English on purpose: the HTML `lang` / data-table selector, the brand name and the tab name shared with the logo.
// They are left out of the translated files and come from en.json through the fallback chain.
const KEPT_ENGLISH = new Set(['common.en', 'nutritionTracker.myMenu', 't.appName']);
const catalogs = Object.fromEntries(TRANSLATED.map((id) => [id, readJson(id)]));

const textsOf = (v) => (typeof v === 'string' ? [v] : Object.values(v));
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

test('each of the 10 translated languages has a catalog file', () => {
  for (const id of TRANSLATED) assert.ok(fs.existsSync(path.join(LOCALES, `${id}.json`)), `${id}.json is missing`);
});

test('translated catalogs hold exactly the keys of en.json (minus the ones kept in English)', () => {
  const expected = Object.keys(en).filter((k) => !KEPT_ENGLISH.has(k)).sort();
  for (const id of TRANSLATED) {
    const keys = Object.keys(catalogs[id]).sort();
    assert.deepEqual(expected.filter((k) => !keys.includes(k)), [], `${id}: keys not translated`);
    assert.deepEqual(keys.filter((k) => !(k in en)), [], `${id}: keys that do not exist in en.json`);
    assert.deepEqual(keys.filter((k) => KEPT_ENGLISH.has(k)), [], `${id}: a key that must stay English was translated`);
  }
});

test('every translated value is a non-empty string or a plural entry with `other`', () => {
  for (const id of TRANSLATED) {
    for (const [k, v] of Object.entries(catalogs[id])) {
      const ok = (typeof v === 'string' && v.trim() !== '') || isPluralEntry(v);
      assert.ok(ok, `${id} "${k}" must be a non-empty string or a plural entry`);
    }
  }
});

test('a translation keeps the placeholders of the English text, no more and no fewer', () => {
  const bad = [];
  for (const id of TRANSLATED) {
    for (const [k, v] of Object.entries(catalogs[id])) {
      const src = en[k];
      if (src === undefined) continue;
      if (typeof v === 'string') {
        if (typeof src !== 'string') { bad.push(`${id} ${k}: English is a plural entry, translation is not`); continue; }
        if (!sameSet(placeholdersOf(v), placeholdersOf(src))) bad.push(`${id} ${k}: ${placeholdersOf(v)} vs ${placeholdersOf(src)}`);
      } else {
        if (typeof src === 'string') { bad.push(`${id} ${k}: translation is a plural entry, English is not`); continue; }
        // `other` carries the same placeholders as the English `other` form. The singular and dual forms may drop the
        // count itself (Arabic says "يوم واحد" / "يومان", no digit), but never add a placeholder English does not have.
        const want = placeholdersOf(src.other);
        for (const [cat, text] of Object.entries(v)) {
          const got = placeholdersOf(text);
          const ok = cat === 'other' ? sameSet(got, want) : got.every((p) => want.includes(p));
          if (!ok) bad.push(`${id} ${k}.${cat}: ${got} vs ${want}`);
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('plural entries carry every category the language uses for whole numbers', () => {
  const bad = [];
  for (const id of TRANSLATED) {
    const rules = new Intl.PluralRules(id);
    const needed = new Set();
    for (let n = 0; n <= 200; n++) needed.add(rules.select(n));
    const valid = new Set(rules.resolvedOptions().pluralCategories);
    for (const [k, v] of Object.entries(catalogs[id])) {
      if (typeof v === 'string') continue;
      for (const cat of needed) if (!(cat in v)) bad.push(`${id} ${k}: missing "${cat}"`);
      for (const cat of Object.keys(v)) if (!valid.has(cat)) bad.push(`${id} ${k}: "${cat}" is not a ${id} category`);
    }
  }
  assert.deepEqual(bad, []);
});

test('no stray braces, no non-Latin digits, no Hebrew letters in any translation', () => {
  const bad = [];
  for (const id of TRANSLATED) {
    for (const [k, v] of Object.entries(catalogs[id])) {
      for (const text of textsOf(v)) {
        const stripped = text.replace(/\{[A-Za-z0-9_]+\}/g, '');
        if (/[{}]|\$\{/.test(stripped)) bad.push(`${id} ${k}: stray brace`);
        if (/[٠-٩۰-۹०-९০-৯]/.test(text)) bad.push(`${id} ${k}: non-Latin digit`);
        if (/[֐-׿]/.test(text)) bad.push(`${id} ${k}: Hebrew letters`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('a long English sentence is never left as it is in a translated catalog', () => {
  const bad = [];
  for (const id of TRANSLATED) {
    for (const [k, v] of Object.entries(catalogs[id])) {
      const src = en[k];
      if (typeof v !== 'string' || typeof src !== 'string') continue;
      if (v === src && src.length > 24 && /[A-Za-z]{3,} [A-Za-z]{3,}/.test(src)) bad.push(`${id} ${k}: ${src.slice(0, 50)}`);
    }
  }
  assert.deepEqual(bad, []);
});
