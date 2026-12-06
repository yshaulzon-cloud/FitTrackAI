// The shape of the catalogs and of every call to them. These tests read the real files (src/locales/*.json and the source of
// the app), so a typo in a key, a placeholder that one language lost, a text written twice, or an English override that no
// longer matches en.json fails here, not on somebody's phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeholdersOf, isPluralEntry } from './i18n.mjs';
import { EN_VARIANTS, buildOverrides } from './enVariants.mjs';
import { LANGUAGES } from './locale.mjs';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = path.join(SRC, 'locales');
const readJson = (id) => JSON.parse(fs.readFileSync(path.join(LOCALES, `${id}.json`), 'utf8'));
const he = readJson('he');
const en = readJson('en');

const ENGINE_FILES = new Set(['context/LanguageContext.jsx', 'lib/i18n.mjs', 'lib/i18nCatalogs.js', 'lib/enVariants.mjs']);
function sources() {
  const out = [];
  (function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) { if (name !== 'locales') walk(p); continue; }
      if (/\.(jsx?|mjs)$/.test(name) && !/\.test\.mjs$/.test(name)) out.push(p);
    }
  })(SRC);
  return out.sort()
    .map((p) => ({ rel: path.relative(SRC, p).replace(/\\/g, '/'), text: fs.readFileSync(p, 'utf8') }))
    .filter((f) => !ENGINE_FILES.has(f.rel)); // these only quote tr('…') in their documentation
}
const SOURCES = sources();

// every tr('key' …) call: { key, vars: [names], file }
function trCalls() {
  const calls = [];
  for (const { rel, text } of SOURCES) {
    const re = /\btr\(\s*'([A-Za-z0-9_.]+)'\s*(,\s*\{)?/g;
    let m;
    while ((m = re.exec(text))) {
      const vars = [];
      if (m[2]) {
        let depth = 1; let i = re.lastIndex; let cur = '';
        const parts = [];
        for (; i < text.length && depth > 0; i++) {
          const c = text[i];
          if ('{[('.includes(c)) depth++;
          else if ('}])'.includes(c)) { depth--; if (depth === 0) break; }
          if (c === ',' && depth === 1) { parts.push(cur); cur = ''; } else cur += c;
        }
        parts.push(cur);
        for (const p of parts) { const n = /^\s*([A-Za-z0-9_]+)/.exec(p); if (n) vars.push(n[1]); }
      }
      calls.push({ key: m[1], vars, file: rel });
    }
  }
  return calls;
}
const CALLS = trCalls();

// The two languages may use different placeholders for the same key (a Hebrew sentence form of an energy, say): each
// call passes every placeholder either side needs (checked below), and a translation may only use the English ones.
test('he.json and en.json have the same keys', () => {
  assert.deepEqual(Object.keys(he).filter((k) => !(k in en)), [], 'keys only in he.json');
  assert.deepEqual(Object.keys(en).filter((k) => !(k in he)), [], 'keys only in en.json');
});

test('every catalog value is a non-empty string or a plural entry with `other`', () => {
  for (const [id, catalog] of [['he', he], ['en', en]]) {
    for (const [k, v] of Object.entries(catalog)) {
      const ok = (typeof v === 'string' && v.trim() !== '') || isPluralEntry(v);
      assert.ok(ok, `${id}.json "${k}" must be a non-empty string or a plural entry`);
    }
  }
});

test('every key used in the code exists in both languages', () => {
  const missing = CALLS.filter((c) => !(c.key in he) || !(c.key in en)).map((c) => `${c.file}: ${c.key}`);
  assert.deepEqual([...new Set(missing)], []);
});

test('every call passes a value for each placeholder of its text', () => {
  const problems = [];
  for (const c of CALLS) {
    if (!(c.key in en)) continue;
    const need = new Set([...placeholdersOf(en[c.key]), ...placeholdersOf(he[c.key])]);
    for (const name of need) if (!c.vars.includes(name)) problems.push(`${c.file}: ${c.key} needs {${name}}`);
  }
  assert.deepEqual([...new Set(problems)], []);
});

// Keys of the old `t.someKey` object are read as t.name, t['name'] or through a computed key; the computed ones are listed here.
const DYNAMIC_T_PREFIXES = ['badge_', 'classification', 'goal', 'level', 'kg', 'cm'];
test('no orphan keys: every catalog key is used somewhere', () => {
  const all = SOURCES.map((s) => s.text).join('\n');
  const orphans = [];
  for (const k of Object.keys(en)) {
    if (k.startsWith('t.')) {
      const name = k.slice(2);
      const direct = new RegExp(`\\bt\\.${name}\\b|\\bt\\[\\s*['"]${name}['"]\\s*\\]|['"\`]${name}['"\`]`).test(all);
      const dynamic = DYNAMIC_T_PREFIXES.some((p) => name.startsWith(p)) && /\bt\[/.test(all);
      if (!direct && !dynamic) orphans.push(k);
    } else if (!all.includes(`'${k}'`)) orphans.push(k);
  }
  assert.deepEqual(orphans, [], `${orphans.length} unused key(s): delete them from he.json and en.json`);
});

test('the English variant files are exactly what en.json generates (run node scripts/i18n-variants.mjs)', () => {
  for (const variant of EN_VARIANTS) {
    assert.deepEqual(readJson(variant), buildOverrides(en, variant), `${variant}.json is out of date`);
  }
});

test('every catalog file belongs to a language of the app', () => {
  const known = new Set(['he', 'en', 'en-US', 'en-GB', 'en-AU', 'en-001', ...LANGUAGES.map((l) => l.variant)]);
  for (const f of fs.readdirSync(LOCALES)) {
    if (!f.endsWith('.json')) continue;
    assert.ok(known.has(f.replace(/\.json$/, '')), `${f} is not a known catalog id`);
  }
});

test('no catalog text holds a stray brace or a leftover template marker', () => {
  const bad = [];
  for (const [id, catalog] of [['he', he], ['en', en]]) {
    for (const [k, v] of Object.entries(catalog)) {
      const texts = typeof v === 'string' ? [v] : Object.values(v);
      for (const text of texts) {
        const stripped = text.replace(/\{[A-Za-z0-9_]+\}/g, '');
        if (/[{}]|\$\{/.test(stripped)) bad.push(`${id} ${k}: ${text.slice(0, 60)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

// Text still written as `isHe ? 'עברית' : 'English'` has not moved to the catalogs. What is left is a documented list (module-level
// helpers that are not components: they have no `tr` in scope, and a few data-driven names). The numbers may only go down.
const LEFTOVER = {
  'App.jsx': 2, 'components/LevelUpgradeSheet.jsx': 10, 'components/NutritionTracker.jsx': 1,
  'components/Progress.jsx': 4, 'components/WorkoutPlan.jsx': 1, 'components/WorkoutSession.jsx': 6, 'lib/dayTypeNote.mjs': 4,
  'lib/exportReport.mjs': 6, 'lib/foodAttribution.mjs': 4, 'lib/foodPick.mjs': 2, 'lib/goalSuggestion.mjs': 11,
  'lib/logFeedback.mjs': 16, 'lib/manualMeal.mjs': 11, 'lib/mealEdit.mjs': 1, 'lib/notifications.js': 1, 'lib/printHtml.js': 2,
  'lib/workoutAdapt.mjs': 35, 'lib/workoutProgress.mjs': 3, 'pages/Login.jsx': 6, 'pages/OnboardingFlow.jsx': 8,
};
test('literal isHe pairs: only the documented leftovers, and never more of them', () => {
  const grew = [];
  for (const { rel, text } of SOURCES) {
    const n = (text.match(/isHe\s*\?\s*['"`]/g) || []).length;
    const allowed = LEFTOVER[rel] || 0;
    if (n > allowed) grew.push(`${rel}: ${n} (allowed ${allowed})`);
  }
  assert.deepEqual(grew, []);
});
