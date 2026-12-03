// Search over the whole food database (task 14, utils/foodSearch.js). Works without the source files.
// Run: cd server && node --test utils/foodSearch.test.js
const test = require('node:test');
const assert = require('node:assert');
const { FOOD_DB, estimator } = require('./calculations');
const { searchFoods } = require('./foodSearch');

const search = (q) => searchFoods(q, { foodDb: FOOD_DB, portionOf: estimator.portionOf, limit: 8 });
const ids = (q) => search(q).map((r) => r.id);

test('"חזה" puts chicken breast first; "פד" finds pad thai; exact beats prefix beats inside', () => {
  assert.strictEqual(ids('חזה')[0], 'areto:chicken-breast');
  assert.ok(ids('פד').includes('areto:pad-thai'));
  assert.strictEqual(ids('חומוס')[0], 'areto:hummus');
  assert.strictEqual(ids('banana')[0], 'areto:banana');
  const r = search('ניצל').map((x) => x.nameHe);
  assert.ok(r.some((n) => /שניצל/.test(n)), 'a match inside a word is found too');
});

test('eight results at most; each keeps the fields the app reads and adds source and confidence', () => {
  const r = search('עוף');
  assert.ok(r.length === 8);
  for (const x of r) {
    for (const k of ['name', 'nameHe', 'nameEn', 'cal', 'p', 'c', 'f', 'fb', 'serving', 'source', 'confidence']) assert.ok(k in x, `${k} missing`);
    assert.ok(typeof x.cal === 'number' && typeof x.p === 'number');
  }
  assert.strictEqual(search('חזה עוף')[0].source, 'usda');
  assert.ok(['cross-checked', 'single-source', 'derived', 'label', 'unverified'].includes(search('חזה עוף')[0].confidence));
});

test('the catalog is searched too: a food that is not curated is found, Israeli records before foreign ones', () => {
  const r = search('בורקס תרד');
  assert.ok(r.length && r[0].id.startsWith('moh:'), JSON.stringify(r[0]));
  assert.ok(search('pho').some((x) => x.id === 'areto:pho'));
  assert.ok(search('quinoa').length === 8);
});

test('full and defective spelling, and a Hebrew prefix, find the same food', () => {
  assert.strictEqual(ids('עגבניה')[0], ids('עגבנייה')[0]);
  assert.strictEqual(ids('שוארמה')[0], ids('שווארמה')[0]);
  assert.strictEqual(ids('והחומוס')[0], 'areto:hummus');
  assert.deepStrictEqual(search(''), []);
});

test('speed: p95 under 30 ms per query over the whole database (after the catalog is loaded once)', () => {
  search('א'); // load
  const qs = ['ח', 'חז', 'חזה', 'חזה ע', 'חזה עוף', 'א', 'או', 'אור', 'אורז', 'ב', 'במ', 'במב', 'פיצה', 'שוקולד', 'ch', 'chi', 'chicken', 'rice', 'bread', 'יוגורט', 'קוטג', 'סל', 'סלט ירקות', 'גבינה צהובה', 'עוגת גבינה', 'pad', 'פד תאי', 'תות', 'קפה', 'bananas'];
  const times = [];
  for (let round = 0; round < 3; round++) for (const q of qs) { const t0 = process.hrtime.bigint(); search(q); times.push(Number(process.hrtime.bigint() - t0) / 1e6); }
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95)];
  console.log(`# search p95 ${p95.toFixed(1)} ms, median ${times[Math.floor(times.length / 2)].toFixed(1)} ms over ${times.length} queries`);
  assert.ok(p95 < 30, `p95 ${p95.toFixed(1)} ms`);
});
