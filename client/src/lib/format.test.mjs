import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtDate, fmtTime, fmtNumber, setFormatLocale, getFormatLocale } from './format.mjs';
import { intlLocaleOf, LANGUAGES } from './locale.mjs';

const D = new Date(Date.UTC(2026, 11, 6, 9, 5)); // 6 Dec 2026, 09:05 UTC

test('dates follow the variant: en-US month first, en-AU / en-GB day first', () => {
  assert.equal(fmtDate(D, { timeZone: 'UTC' }, intlLocaleOf('en-US')), '12/6/2026');
  assert.equal(fmtDate(D, { timeZone: 'UTC' }, intlLocaleOf('en-AU')), '06/12/2026');
  assert.equal(fmtDate(D, { timeZone: 'UTC' }, intlLocaleOf('en-GB')), '06/12/2026');
  assert.equal(fmtDate(D, { timeZone: 'UTC' }, intlLocaleOf('en')), '06/12/2026'); // International: day / month / year
  assert.equal(fmtDate(D, { timeZone: 'UTC', day: 'numeric', month: 'long' }, intlLocaleOf('en-US')), 'December 6');
  assert.equal(fmtDate(D, { timeZone: 'UTC', day: 'numeric', month: 'long' }, intlLocaleOf('en-GB')), '6 December');
});

test('every language keeps Latin digits and the Gregorian year', () => {
  for (const l of LANGUAGES) {
    const s = fmtDate(D, { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }, intlLocaleOf(l.variant));
    assert.match(s, /2026/, `${l.variant}: ${s}`);
    assert.match(s, /\b6\b|\b06\b/, `${l.variant}: ${s}`);
    assert.doesNotMatch(s, /[٠-٩۰-۹০-৯०-९]/, `${l.variant} uses non-Latin digits: ${s}`);
  }
});

test('numbers: grouping per language, Latin digits, junk gives an empty string', () => {
  assert.equal(fmtNumber(2195, undefined, intlLocaleOf('en-US')), '2,195');
  assert.equal(fmtNumber(2195, undefined, intlLocaleOf('he')), '2,195');
  assert.equal(fmtNumber(1234567, undefined, intlLocaleOf('en-GB')), '1,234,567');
  assert.match(fmtNumber(2195, undefined, intlLocaleOf('ar')), /^2[,٬.]?195$/);
  assert.match(fmtNumber(12.5, { maximumFractionDigits: 1 }, intlLocaleOf('fr')), /^12[,.]5$/);
  assert.equal(fmtNumber('42', undefined, intlLocaleOf('en')), '42');
  for (const bad of [null, undefined, '', 'abc', NaN, Infinity]) assert.equal(fmtNumber(bad), '', String(bad));
  assert.equal(fmtNumber(0, undefined, intlLocaleOf('en')), '0');
});

test('time', () => {
  assert.equal(fmtTime(D, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }, intlLocaleOf('en-GB')), '09:05');
  assert.equal(fmtTime('nonsense'), '');
});

test('a bad time zone or a bad date never throws', () => {
  assert.match(fmtDate(D, { timeZone: 'Not/AZone' }, intlLocaleOf('en-US')), /2026/);
  assert.equal(fmtDate('garbage'), '');
  assert.equal(fmtDate(null), '');
  assert.equal(fmtDate(''), '');
  assert.equal(fmtDate(new Date(NaN)), '');
  assert.equal(fmtDate(D.toISOString(), { timeZone: 'UTC' }, intlLocaleOf('en-US')), '12/6/2026'); // ISO strings and timestamps work
  assert.equal(fmtDate(D.getTime(), { timeZone: 'UTC' }, intlLocaleOf('en-US')), '12/6/2026');
});

test('the current locale is module state: set by the provider, used when none is passed', () => {
  const before = getFormatLocale();
  setFormatLocale(intlLocaleOf('en-US'));
  assert.equal(fmtDate(D, { timeZone: 'UTC' }), '12/6/2026');
  setFormatLocale(intlLocaleOf('en-AU'));
  assert.equal(fmtDate(D, { timeZone: 'UTC' }), '06/12/2026');
  setFormatLocale(undefined);
  assert.match(getFormatLocale(), /^en-001/);
  setFormatLocale(before);
});
