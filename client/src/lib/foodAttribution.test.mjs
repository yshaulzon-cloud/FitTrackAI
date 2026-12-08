import test from 'node:test';
import assert from 'node:assert/strict';
import { attributionText, FOOD_SOURCES } from './foodAttribution.mjs';
import { HE, EN } from './testTr.mjs';

test('the credit names every source the database uses, in Hebrew and in English', () => {
  for (const isHe of [true, false]) {
    const a = attributionText(isHe ? HE : EN);
    assert.equal(a.sources.length, 6);
    const all = a.sources.map((s) => s.text).join(' ');
    for (const must of ['data.gov.il', 'FoodData Central', 'BLS', 'CoFID', 'Canada', 'Food Standards Australia New Zealand']) assert.ok(all.includes(must), must);
    assert.ok(a.title && a.intro && a.note);
  }
  assert.match(attributionText(HE).note, /אינם נותנים לה חסות/);
});

test('the fixed licence sentences are word for word, with a link to each licence that asks for one', () => {
  const en = FOOD_SOURCES.map((s) => s.en);
  assert.ok(en.includes('Contains public sector information licensed under the Open Government Licence v3.0 (UK CoFID 2021)'));
  assert.ok(en.some((t) => t.startsWith('Contains information licensed under the Open Government Licence – Canada')));
  for (const s of FOOD_SOURCES) if (/CC BY|Open Government/.test(s.en)) assert.match(s.license, /^https:\/\//);
});
