// exerciseCategory (contract C2): the server copy of the client library's pattern → load category.
//
// Run: cd server && node --test utils/exerciseCategory.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { categoryFor, isCompound, englishKey, PATTERN_BY_ENGLISH } = require('./exerciseCategory');

test('lower-body compounds: Squat, Leg Press, Romanian Deadlift, Lunges', () => {
  for (const n of ['סקוואט (Squat)', 'לחיצת רגליים (Leg Press)', 'דדליפט רומני (Romanian Deadlift)', "לאנג'ים (Lunges)", 'דדליפט (Deadlift)', 'סקוואט בולגרי (Bulgarian Split Squat)']) {
    assert.strictEqual(categoryFor(n), 'lower-compound', n);
    assert.strictEqual(isCompound(n), true, n);
  }
});

test('upper-body compounds: Bench, Row, Pull Ups, OHP', () => {
  for (const n of ['לחיצת חזה שטוח (Bench Press)', 'חתירה במוט (Barbell Row)', 'מתח (Pull Ups)', 'לחיצת כתפיים (Overhead Press)', 'חתירה בכבל (Cable Row)', 'שכיבות סמיכה (Push Ups)']) {
    assert.strictEqual(categoryFor(n), 'upper-compound', n);
    assert.strictEqual(isCompound(n), true, n);
  }
});

test('isolation: Lateral Raise, Bicep Curl, Leg Curl (and the rest of the single-joint moves)', () => {
  for (const n of ['הרמה צדדית (Lateral Raise)', 'כפיפת מרפק (Bicep Curl)', 'מכפוף רגל (Leg Curl)', 'פרפר מכונה (Pec Fly)', 'יישור רגל (Leg Extension)', 'הרמות עקב (Calf Raise)', 'פשיטת מרפק בכבל (Tricep Pushdown)', 'הרמה צדדית עם בקבוקים (Lateral Raise - Bottles)']) {
    assert.strictEqual(categoryFor(n), 'isolation', n);
    assert.strictEqual(isCompound(n), false, n);
  }
});

test('core: Plank, Crunches, Leg Raise', () => {
  for (const n of ['פלאנק (Plank)', 'כפיפות בטן (Crunches)', 'הרמת רגליים (Leg Raise)']) {
    assert.strictEqual(categoryFor(n), 'core', n);
    assert.strictEqual(isCompound(n), false, n);
  }
});

test('unknown / cardio / empty → null, not compound', () => {
  for (const n of ['הליכה מהירה / אופניים (Zone 2)', 'Something Else', '', null, undefined]) {
    assert.strictEqual(categoryFor(n), null, String(n));
    assert.strictEqual(isCompound(n), false, String(n));
  }
});

test('matching is case-insensitive and also works on the bare English / full name', () => {
  assert.strictEqual(categoryFor('BENCH PRESS'), 'upper-compound');
  assert.strictEqual(categoryFor('squat'), 'lower-compound');
  assert.strictEqual(categoryFor('סקוואט (SQUAT)'), 'lower-compound');
  assert.strictEqual(englishKey('הרמה צדדית עם בקבוקים (Lateral Raise - Bottles)'), 'lateral raise bottles');
});

test('same as client exerciseLibrary.mjs: every library entry has the same pattern here', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../client/src/lib/exerciseLibrary.mjs'), 'utf8');
  const re = /x\('([^']+)',\s*(["'])(.*?)\2,\s*'[^']*',\s*'([^']+)'/g;
  const lib = [];
  let m;
  while ((m = re.exec(src))) lib.push({ id: m[1], name: m[3], pattern: m[4] });
  assert.ok(lib.length >= 40, `parsed ${lib.length} library entries`);
  const mismatched = lib.filter((e) => PATTERN_BY_ENGLISH[englishKey(e.name)] !== e.pattern)
    .map((e) => `${e.name}: library ${e.pattern}, server ${PATTERN_BY_ENGLISH[englishKey(e.name)]}`);
  assert.deepStrictEqual(mismatched, []);
});

test('every strength exercise the server plan generator uses has a category', () => {
  const src = fs.readFileSync(path.join(__dirname, 'calculations.js'), 'utf8');
  const re = /name: '((?:[^'\\]|\\.)*\([^)]*\))'[^}]*muscleGroup: '[^']*'/g;
  const names = new Set();
  let m;
  while ((m = re.exec(src))) names.add(m[1].replace(/\\'/g, "'"));
  assert.ok(names.size >= 15, `parsed ${names.size} plan exercises`);
  const missing = [...names].filter((n) => categoryFor(n) === null);
  assert.deepStrictEqual(missing, []);
});
