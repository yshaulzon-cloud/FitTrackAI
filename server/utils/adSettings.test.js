const test = require('node:test');
const assert = require('node:assert');
const { FIELDS, toSettings } = require('./adSettings');
const AdSettings = require('../models/AdSettings');

test('nothing stored: ads are off', () => {
  const s = toSettings(null);
  assert.strictEqual(s.enabled, false);
  assert.deepStrictEqual(Object.keys(s).sort(), [...FIELDS].sort());
});

test('stored values are kept, bad or out-of-range ones fall back to the default', () => {
  const s = toSettings({
    enabled: true, bannerOnNutrition: true, interstitialMaxPerDay: 3,
    interstitialMinMinutes: -5, rewardedAdFreeHours: 1000, interstitialEveryMeals: 2.5, rewardedEnabled: 'yes',
  });
  assert.strictEqual(s.enabled, true);
  assert.strictEqual(s.bannerOnNutrition, true);
  assert.strictEqual(s.interstitialMaxPerDay, 3);
  assert.strictEqual(s.interstitialMinMinutes, 30);
  assert.strictEqual(s.rewardedAdFreeHours, 24);
  assert.strictEqual(s.interstitialEveryMeals, 0);
  assert.strictEqual(s.rewardedEnabled, true);
});

test('only the settings leave the server, not the database fields', () => {
  const doc = new AdSettings({ key: 'global', enabled: true }).toObject();
  assert.deepStrictEqual(Object.keys(toSettings(doc)).sort(), [...FIELDS].sort());
});

test('the model has every setting', () => {
  for (const name of FIELDS) assert.ok(AdSettings.schema.path(name), name);
});
