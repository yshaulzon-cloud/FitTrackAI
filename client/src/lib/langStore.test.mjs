import test from 'node:test';
import assert from 'node:assert/strict';
import { LANG_KEY, LANG_FINAL_KEY, readDevice, loadVariant, saveVariant, savedBaseLang } from './langStore.mjs';

const mem = (init = {}) => {
  const m = { ...init };
  return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
};
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };

test('nothing stored: matched from the device, and "never chosen" so the first-run step shows', () => {
  const s = mem();
  const r = loadVariant({ storage: s, languages: ['es-MX'], timeZone: 'America/Mexico_City' });
  assert.equal(r.variant, 'es');
  assert.equal(r.hasChosen, false);
  assert.deepEqual(s.m, {}); // an automatic guess is not stored as if it were a choice
});

test('a stored choice wins and counts as chosen', () => {
  const s = mem({ [LANG_KEY]: 'ar', [LANG_FINAL_KEY]: '1' });
  const r = loadVariant({ storage: s, languages: ['en-US'], timeZone: 'America/New_York' });
  assert.deepEqual({ variant: r.variant, hasChosen: r.hasChosen, source: r.source }, { variant: 'ar', hasChosen: true, source: 'saved' });
});

test('an old install: "he" stays Hebrew', () => {
  const s = mem({ [LANG_KEY]: 'he' });
  assert.equal(loadVariant({ storage: s, languages: ['en-AU'], timeZone: 'Australia/Sydney' }).variant, 'he');
  assert.deepEqual(s.m, { [LANG_KEY]: 'he' });
});

test('an old install: a bare "en" is matched once from the device, stored, and marked final', () => {
  const s = mem({ [LANG_KEY]: 'en' });
  const r = loadVariant({ storage: s, languages: ['en-AU'], timeZone: 'Australia/Sydney' });
  assert.deepEqual({ variant: r.variant, source: r.source, hasChosen: r.hasChosen }, { variant: 'en-AU', source: 'migrated', hasChosen: true });
  assert.deepEqual(s.m, { [LANG_KEY]: 'en-AU', [LANG_FINAL_KEY]: '1' });
  // the second start reads the stored result and does not match again, even if the device changed
  assert.equal(loadVariant({ storage: s, languages: ['en-GB'], timeZone: 'Europe/London' }).variant, 'en-AU');
});

test('an old English user on a German phone stays English (International), final', () => {
  const s = mem({ [LANG_KEY]: 'en' });
  assert.equal(loadVariant({ storage: s, languages: ['de-DE'], timeZone: 'Europe/Berlin' }).variant, 'en');
  assert.equal(s.m[LANG_FINAL_KEY], '1');
});

test('choosing International English on purpose is final and is not re-matched', () => {
  const s = mem();
  assert.equal(saveVariant(s, 'en'), true);
  assert.equal(loadVariant({ storage: s, languages: ['en-AU'], timeZone: 'Australia/Sydney' }).variant, 'en');
});

test('saveVariant refuses what we do not support and writes nothing', () => {
  const s = mem();
  assert.equal(saveVariant(s, 'de'), false);
  assert.equal(saveVariant(s, null), false);
  assert.deepEqual(s.m, {});
});

test('savedBaseLang: the base of the stored choice, null when none or junk', () => {
  assert.equal(savedBaseLang(mem({ [LANG_KEY]: 'en-GB' })), 'en');
  assert.equal(savedBaseLang(mem({ [LANG_KEY]: 'he' })), 'he');
  assert.equal(savedBaseLang(mem({ [LANG_KEY]: 'xx' })), null);
  assert.equal(savedBaseLang(mem()), null);
});

test('storage that throws (private mode, blocked) does not break anything', () => {
  const r = loadVariant({ storage: broken, languages: ['fr-FR'] });
  assert.equal(r.variant, 'fr');
  assert.equal(r.hasChosen, false);
  assert.equal(saveVariant(broken, 'fr'), true);
  assert.equal(savedBaseLang(broken), null);
  assert.equal(loadVariant({ storage: null, languages: [] }).variant, 'en');
});

test('readDevice: languages in order, single language fallback, a time zone, and no navigator', () => {
  assert.deepEqual(readDevice({ languages: ['pt-BR', 'en-US'], language: 'pt-BR' }).languages, ['pt-BR', 'en-US']);
  assert.deepEqual(readDevice({ language: 'ru-RU' }).languages, ['ru-RU']);
  assert.deepEqual(readDevice({ languages: [], language: 'ru-RU' }).languages, ['ru-RU']);
  assert.deepEqual(readDevice(null).languages, []);
  assert.equal(typeof readDevice({}).timeZone === 'string' || readDevice({}).timeZone === null, true);
});
