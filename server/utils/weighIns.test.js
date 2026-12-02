// Run: cd server && node --test utils/weighIns.test.js
const test = require('node:test');
const assert = require('node:assert');
const { shouldRecordWeighIn, pickBlockWeighIns, recordWeighIn } = require('./weighIns');

const TZ = 'Asia/Jerusalem';
// Local midnight in Israel in November (UTC+2) = 22:00 UTC the day before.
const day = (d) => new Date(Date.UTC(2026, 10, d - 1, 22));

test('shouldRecordWeighIn: only a real change, or a first weight', () => {
  assert.strictEqual(shouldRecordWeighIn(80, 80), false);       // body screen re-sent the old weight
  assert.strictEqual(shouldRecordWeighIn(80, 80.02), false);
  assert.strictEqual(shouldRecordWeighIn(80, 79.9), true);
  assert.strictEqual(shouldRecordWeighIn(80, 82), true);
  assert.strictEqual(shouldRecordWeighIn(undefined, 75), true);  // no previous weight
  assert.strictEqual(shouldRecordWeighIn(80, null), false);
  assert.strictEqual(shouldRecordWeighIn(80, 20), false);         // outside the model range
});

test('pickBlockWeighIns: readings inside the block + the latest one before it as the start', () => {
  const from = new Date(Date.UTC(2026, 10, 2, 16)); // Mon 2 Nov 18:00 local, first workout
  const to = new Date(Date.UTC(2026, 11, 10, 16));
  const all = [
    { day: day(1), weight: 79 },                // 1 Nov, inside the 14-day lookback
    { day: day(10), weight: 80 },
    { day: day(24), weight: 80.6 },
    { day: new Date(Date.UTC(2026, 9, 10, 21)), weight: 70 }, // Oct 10: too early
    { day: new Date(Date.UTC(2026, 11, 20, 22)), weight: 90 }, // after the block
  ];
  const r = pickBlockWeighIns(all, from, to, { tz: TZ });
  assert.deepStrictEqual(r.map((x) => x.weight), [79, 80, 80.6]);
  assert.strictEqual(r[0].date, day(1).toISOString());
});

test('pickBlockWeighIns: only the latest pre-block reading is kept; same-day reading counts as inside', () => {
  const from = new Date(Date.UTC(2026, 10, 2, 5)); // 2 Nov 07:00 local
  const to = new Date(Date.UTC(2026, 10, 20, 5));
  const r = pickBlockWeighIns([
    { day: day(1), weight: 79.5 },
    { day: new Date(Date.UTC(2026, 9, 25, 22)), weight: 78 },
    { day: day(2), weight: 79.8 }, // the reading of the block's first day (midnight before the workout)
  ], from, to, { tz: TZ });
  assert.deepStrictEqual(r.map((x) => x.weight), [79.5, 79.8]);
});

test('pickBlockWeighIns: bad input -> []', () => {
  assert.deepStrictEqual(pickBlockWeighIns(null, day(1), day(5), { tz: TZ }), []);
  assert.deepStrictEqual(pickBlockWeighIns([{ day: day(2), weight: 80 }], 'bad', day(5), { tz: TZ }), []);
  assert.deepStrictEqual(pickBlockWeighIns([{ day: 'x', weight: 80 }, { day: day(3), weight: 'heavy' }], day(1), day(5), { tz: TZ }), []);
});

test('recordWeighIn: one upsert per local day, never throws', async () => {
  const calls = [];
  const Model = { updateOne: async (...a) => { calls.push(a); } };
  // 23:30 local on 25 Nov = 21:30 UTC → stored on the local day 25 Nov
  const ok = await recordWeighIn(Model, { userId: 'u', weight: 81.2, tz: TZ, now: new Date(Date.UTC(2026, 10, 25, 21, 30)) });
  assert.strictEqual(ok, true);
  assert.deepStrictEqual(calls[0][0], { userId: 'u', day: day(25) });
  assert.deepStrictEqual(calls[0][1].$set, { weight: 81.2, source: 'profile' });
  assert.deepStrictEqual(calls[0][2], { upsert: true });
  assert.strictEqual(await recordWeighIn(Model, { userId: 'u', weight: 5, tz: TZ }), false);
  const broken = { updateOne: async () => { throw new Error('db down'); } };
  const origError = console.error; console.error = () => {};
  try {
    assert.strictEqual(await recordWeighIn(broken, { userId: 'u', weight: 80, tz: TZ }), false);
  } finally { console.error = origError; }
});
