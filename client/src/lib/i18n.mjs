// The translation engine: one flat catalog per language (src/locales/<id>.json, key → text), a fallback chain, `{name}`
// placeholders and plural forms. Pure (no React, no Vite), so every rule here is covered by node --test.
//
//   const tr = makeTranslator({ variant: 'fr', catalogs, locale: 'fr-FR-u-ca-gregory-nu-latn' }).tr;
//   tr('dashboard.startYourDay')                       → "Commencez votre journée"
//   tr('dashboard.startYourDayTarget', { energy })     → "Commencez votre journée : {energy}"  (placeholder filled)
//   tr('common.daysCount', { count: 3 })               → picks `one` / `few` / `other` … by Intl.PluralRules
//
// Catalogs (all in src/locales/):
//   he.json, en.json   always bundled, the floor of every chain: a key written in the code exists in both.
//   en-001.json        International English: spelling/words over en.json.
//   en-US / en-GB / en-AU.json  thin overrides, only the keys that differ from en.json.
//   <base>.json        zh, hi, es, fr, ar, bn, pt, ru, ur, id: full catalogs, loaded on demand (lib/i18nCatalogs.js).
//
// A key that is missing in a language falls back along the chain (variant → base → English → Hebrew), so the screen
// never shows a raw key and a language can ship before its catalog is complete.
import { getLanguage } from './locale.mjs';

// The catalogs that answer for `variant`, most specific first. 'en' (International) has its own overrides file.
export function catalogChain(requested) {
  const { variant, base } = getLanguage(requested); // an unknown variant is International English
  const ids = [];
  if (variant === 'en') ids.push('en-001');
  else if (variant !== base) ids.push(variant); // en-US, en-GB, en-AU
  ids.push(base, 'en', 'he');
  return [...new Set(ids)];
}

const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g;
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// Fills `{name}` with vars.name; a name with no value stays visible as `{name}` (a bug you can see, not a blank).
export function fill(text, vars) {
  if (!vars || typeof text !== 'string' || !text.includes('{')) return text;
  return text.replace(PLACEHOLDER, (whole, name) => (has(vars, name) && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : whole));
}

// The `{name}` placeholders of a text (used by the structure tests: both languages must agree).
export function placeholdersOf(text) {
  if (typeof text === 'string') return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))].sort();
  if (text && typeof text === 'object') return [...new Set(Object.values(text).flatMap(placeholdersOf))].sort();
  return [];
}

const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];
export const isPluralEntry = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.other === 'string'
  && Object.keys(v).every((k) => PLURAL_CATEGORIES.includes(k));

// → { tr, has, t }
//   tr(key, vars?)  the text in the person's language ('' when no catalog has the key at all: never the raw key)
//   has(key)        whether any catalog in the chain has the key
//   t               the legacy `t.someKey` object (keys stored as "t.someKey"); undefined for an unknown key, so
//                   `t[x] || fallback` still works
export function makeTranslator({ variant, catalogs = {}, locale } = {}) {
  const chain = catalogChain(variant);
  let rules = null;
  try { rules = new Intl.PluralRules(locale || undefined); } catch { /* the plural form falls back to `other` */ }

  const lookup = (key) => {
    for (const id of chain) {
      const catalog = catalogs[id];
      if (catalog && has(catalog, key)) return catalog[key];
    }
    return undefined;
  };

  const choose = (entry, vars) => {
    if (typeof entry === 'string') return entry;
    if (isPluralEntry(entry)) {
      const n = Number(vars && vars.count);
      const category = rules && Number.isFinite(n) ? rules.select(n) : 'other';
      return entry[category] ?? entry.other;
    }
    return undefined;
  };

  const hasKey = (key) => lookup(key) !== undefined;
  const tr = (key, vars) => {
    const text = choose(lookup(key), vars);
    return text === undefined ? '' : fill(text, vars);
  };

  const t = new Proxy({}, {
    get: (_, name) => (typeof name === 'string' && hasKey(`t.${name}`) ? tr(`t.${name}`) : undefined),
    has: (_, name) => typeof name === 'string' && hasKey(`t.${name}`),
  });

  return { tr, has: hasKey, t, chain };
}
