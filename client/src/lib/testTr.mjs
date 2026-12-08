// Test helper: the app's own translator over the real catalogs, for the pure helpers that take `tr`.
// Only tests import it.
import { readFileSync } from 'node:fs';
import { makeTranslator } from './i18n.mjs';

const catalog = (id) => JSON.parse(readFileSync(new URL(`../locales/${id}.json`, import.meta.url), 'utf8'));

export const testTr = (id = 'he') => makeTranslator({
  variant: id,
  locale: id,
  catalogs: { [id]: catalog(id), en: catalog('en'), he: catalog('he') },
}).tr;

// `{ tr, isHe }`, as the helpers that also pick a name by language take it
export const HE = { tr: testTr('he'), isHe: true };
export const EN = { tr: testTr('en'), isHe: false };
