import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogChain, makeTranslator, fill, placeholdersOf, isPluralEntry } from './i18n.mjs';

const CATALOGS = {
  he: { 'a.hello': 'שלום', 'a.name': 'שלום {name}', 'a.heOnly': 'רק בעברית', 't.kcal': 'קלוריות', 'a.days': { one: 'יום', other: '{count} ימים' } },
  en: { 'a.hello': 'Hello', 'a.name': 'Hello {name}', 't.kcal': 'kcal', 'a.color': 'Color', 'a.days': { one: '{count} day', other: '{count} days' } },
  'en-GB': { 'a.color': 'Colour' },
  'en-001': { 'a.color': 'Colour' },
  fr: { 'a.hello': 'Bonjour', 'a.name': 'Bonjour {name}' },
  ar: { 'a.days': { zero: 'لا أيام', one: 'يوم', two: 'يومان', few: '{count} أيام', many: '{count} يومًا', other: '{count} يوم' } },
  ru: { 'a.days': { one: '{count} день', few: '{count} дня', many: '{count} дней', other: '{count} дня' } },
};

test('the chain: variant, base, English, Hebrew, no repeats', () => {
  assert.deepEqual(catalogChain('he'), ['he', 'en']);
  assert.deepEqual(catalogChain('en-US'), ['en-US', 'en', 'he']);
  assert.deepEqual(catalogChain('en-GB'), ['en-GB', 'en', 'he']);
  assert.deepEqual(catalogChain('en'), ['en-001', 'en', 'he']);
  assert.deepEqual(catalogChain('fr'), ['fr', 'en', 'he']);
  assert.deepEqual(catalogChain('ar'), ['ar', 'en', 'he']);
  assert.deepEqual(catalogChain('not-a-language'), ['en-001', 'en', 'he']); // an unknown variant is International English
});

test('tr: the text of the language, English override on top of English, then English, then Hebrew', () => {
  const u = (variant) => makeTranslator({ variant, catalogs: CATALOGS, locale: 'en' }).tr;
  assert.equal(u('he')('a.hello'), 'שלום');
  assert.equal(u('en-US')('a.hello'), 'Hello');
  assert.equal(u('fr')('a.hello'), 'Bonjour');
  assert.equal(u('en-US')('a.color'), 'Color');      // no en-US override
  assert.equal(u('en-GB')('a.color'), 'Colour');     // thin override
  assert.equal(u('en')('a.color'), 'Colour');        // International English
  assert.equal(u('fr')('a.color'), 'Color');         // a language without the key falls back to English
  assert.equal(u('fr')('a.heOnly'), 'רק בעברית');    // and to Hebrew when English has nothing either
});

test('tr never returns the raw key', () => {
  const tr = makeTranslator({ variant: 'fr', catalogs: CATALOGS }).tr;
  assert.equal(tr('nothing.here'), '');
  assert.equal(tr(undefined), '');
  assert.equal(makeTranslator({ variant: 'fr' }).tr('a.hello'), ''); // no catalogs loaded yet
});

test('placeholders: filled, repeated, and a missing value stays visible', () => {
  assert.equal(fill('Hello {name}', { name: 'Dana' }), 'Hello Dana');
  assert.equal(fill('{a} + {a} = {b}', { a: 1, b: 2 }), '1 + 1 = 2');
  assert.equal(fill('Hello {name}', {}), 'Hello {name}');
  assert.equal(fill('Hello {name}', { name: null }), 'Hello {name}');
  assert.equal(fill('{n}', { n: 0 }), '0');                // zero is a value
  assert.equal(fill('no braces', { a: 1 }), 'no braces');
  const tr = makeTranslator({ variant: 'fr', catalogs: CATALOGS }).tr;
  assert.equal(tr('a.name', { name: 'Dana' }), 'Bonjour Dana');
  assert.deepEqual(placeholdersOf('{b} and {a} and {a}'), ['a', 'b']);
  assert.deepEqual(placeholdersOf({ one: '{count} day', other: '{count} days' }), ['count']);
  assert.deepEqual(placeholdersOf(42), []);
});

test('plural forms follow the language rules (English, Arabic, Russian)', () => {
  const en = makeTranslator({ variant: 'en-US', catalogs: CATALOGS, locale: 'en' }).tr;
  assert.equal(en('a.days', { count: 1 }), '1 day');
  assert.equal(en('a.days', { count: 0 }), '0 days');
  assert.equal(en('a.days', { count: 5 }), '5 days');
  const ar = makeTranslator({ variant: 'ar', catalogs: CATALOGS, locale: 'ar' }).tr;
  assert.equal(ar('a.days', { count: 0 }), 'لا أيام');
  assert.equal(ar('a.days', { count: 1 }), 'يوم');
  assert.equal(ar('a.days', { count: 2 }), 'يومان');
  assert.equal(ar('a.days', { count: 5 }), '5 أيام');
  assert.equal(ar('a.days', { count: 11 }), '11 يومًا');
  assert.equal(ar('a.days', { count: 100 }), '100 يوم');
  const ru = makeTranslator({ variant: 'ru', catalogs: CATALOGS, locale: 'ru' }).tr;
  assert.equal(ru('a.days', { count: 1 }), '1 день');
  assert.equal(ru('a.days', { count: 3 }), '3 дня');
  assert.equal(ru('a.days', { count: 5 }), '5 дней');
  assert.equal(ru('a.days', { count: 21 }), '21 день');
  // no count → the general form, a bad locale tag does not throw
  assert.equal(en('a.days'), '{count} days');
  assert.equal(makeTranslator({ variant: 'en-US', catalogs: CATALOGS, locale: 'not a locale' }).tr('a.days', { count: 1 }), '{count} days'.replace('{count}', '1'));
});

test('plural entries are recognised by shape', () => {
  assert.equal(isPluralEntry({ one: 'a', other: 'b' }), true);
  assert.equal(isPluralEntry({ other: 'b' }), true);
  assert.equal(isPluralEntry({ one: 'a' }), false);            // `other` is required
  assert.equal(isPluralEntry({ other: 'b', extra: 'c' }), false);
  assert.equal(isPluralEntry('text'), false);
  assert.equal(isPluralEntry(null), false);
});

test('the legacy t object reads "t.<name>" keys and is undefined for the rest', () => {
  const he = makeTranslator({ variant: 'he', catalogs: CATALOGS }).t;
  const fr = makeTranslator({ variant: 'fr', catalogs: CATALOGS }).t;
  assert.equal(he.kcal, 'קלוריות');
  assert.equal(fr.kcal, 'kcal');                 // French has none yet: English answers
  assert.equal(fr.missing, undefined);
  assert.equal(fr.missing || 'fallback', 'fallback');
  assert.equal('kcal' in fr, true);
  assert.equal('missing' in fr, false);
  assert.equal(fr[Symbol.iterator], undefined);
});
