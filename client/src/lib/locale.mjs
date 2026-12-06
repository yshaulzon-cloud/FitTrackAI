// Which interface language (and which English) a person gets, and the regional defaults that go with it.
// Pure: no React, no storage, no browser globals; the caller passes in what the browser says. Tested in
// locale.test.mjs. Nothing here is ever sent to the server (the choice lives in localStorage only).
//
// A "variant" is the unit of choice: 'he', 'en-US', 'en-GB', 'en-AU', 'en' (International English),
// 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id'. Its "base" language is the part before the
// dash ('en' for all four Englishes). Catalogs are per variant, the English variants being thin
// overrides over 'en' (see lib/i18n.mjs).
import { ZONES_BY_COUNTRY, COUNTRY_VARIANT } from './localeData.mjs';

// Every date and number in the app uses Latin digits and the Gregorian calendar, in every language
// (charts, targets and food amounts stay consistent; ar-SA would otherwise default to the Islamic calendar).
const INTL_SUFFIX = '-u-ca-gregory-nu-latn';

// Order = the order of the language list in Settings. `search` is what the picker's search box matches
// besides the label: English name, Hebrew name, codes. `label` is always written in the language itself.
export const LANGUAGES = [
  { variant: 'he', base: 'he', label: 'עברית', dir: 'rtl', intl: 'he-IL', search: 'hebrew עברית he' },
  { variant: 'en-US', base: 'en', label: 'English (United States)', dir: 'ltr', intl: 'en-US', search: 'english אנגלית usa america en-us' },
  { variant: 'en-GB', base: 'en', label: 'English (United Kingdom)', dir: 'ltr', intl: 'en-GB', search: 'english אנגלית uk britain england en-gb' },
  { variant: 'en-AU', base: 'en', label: 'English (Australia)', dir: 'ltr', intl: 'en-AU', search: 'english אנגלית australia en-au' },
  { variant: 'en', base: 'en', label: 'English (International)', dir: 'ltr', intl: 'en-001', search: 'english אנגלית international en' },
  { variant: 'zh', base: 'zh', label: '简体中文', dir: 'ltr', intl: 'zh-CN', search: 'chinese mandarin simplified סינית zh' },
  { variant: 'hi', base: 'hi', label: 'हिन्दी', dir: 'ltr', intl: 'hi-IN', search: 'hindi הינדי hi' },
  { variant: 'es', base: 'es', label: 'Español', dir: 'ltr', intl: 'es-419', search: 'spanish ספרדית es' },
  { variant: 'fr', base: 'fr', label: 'Français', dir: 'ltr', intl: 'fr-FR', search: 'french צרפתית fr' },
  { variant: 'ar', base: 'ar', label: 'العربية', dir: 'rtl', intl: 'ar', search: 'arabic ערבית ar' },
  { variant: 'bn', base: 'bn', label: 'বাংলা', dir: 'ltr', intl: 'bn-BD', search: 'bengali bangla בנגלית bn' },
  { variant: 'pt', base: 'pt', label: 'Português', dir: 'ltr', intl: 'pt-BR', search: 'portuguese פורטוגזית pt' },
  { variant: 'ru', base: 'ru', label: 'Русский', dir: 'ltr', intl: 'ru-RU', search: 'russian רוסית ru' },
  { variant: 'ur', base: 'ur', label: 'اردو', dir: 'rtl', intl: 'ur-PK', search: 'urdu אורדו ur' },
  { variant: 'id', base: 'id', label: 'Bahasa Indonesia', dir: 'ltr', intl: 'id-ID', search: 'indonesian אינדונזית id' },
];

// The words a person types in the settings search to reach "Language & region": the word "language", "region"
// and "units" in every language of the app, so someone who landed in a language they cannot read can still
// find the way back by typing it in their own (the language names themselves are matched through
// LANGUAGES[].label / .search above). Written at development time; native-speaker review pending (docs/i18n-review.md).
export const LANGUAGE_SETTINGS_WORDS = {
  he: 'שפה אזור יחידות',
  en: 'language region units',
  zh: '语言 地区 单位',
  hi: 'भाषा क्षेत्र इकाइयाँ',
  es: 'idioma región unidades',
  fr: 'langue région unités',
  ar: 'اللغة المنطقة الوحدات',
  bn: 'ভাষা অঞ্চল একক',
  pt: 'idioma região unidades',
  ru: 'язык регион единицы',
  ur: 'زبان علاقہ اکائیاں',
  id: 'bahasa wilayah satuan',
};
export const languageSettingsSearchText = () => Object.values(LANGUAGE_SETTINGS_WORDS).join(' ');

const BY_VARIANT = new Map(LANGUAGES.map((l) => [l.variant, l]));
const BASES = new Set(LANGUAGES.map((l) => l.base));

export const DEFAULT_VARIANT = 'en'; // International English: what anyone we cannot place gets

export const isSupportedVariant = (v) => typeof v === 'string' && BY_VARIANT.has(v);
export const getLanguage = (variant) => BY_VARIANT.get(variant) || BY_VARIANT.get(DEFAULT_VARIANT);
export const baseOf = (variant) => getLanguage(variant).base;
export const isRtlVariant = (variant) => getLanguage(variant).dir === 'rtl';
export const intlLocaleOf = (variant) => `${getLanguage(variant).intl}${INTL_SUFFIX}`;

// Matches a search box query against the language list (label, English name, Hebrew name, code), any case.
export function filterLanguages(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return LANGUAGES;
  return LANGUAGES.filter((l) => `${l.label} ${l.search} ${l.variant}`.toLowerCase().includes(q));
}

// ── unit defaults (used by lib/units.mjs) ────────────────────────────────────
// Body weight: kg | lb | st (stone + pounds). Height: cm | ftin. Energy: kcal | kj (kJ first, kcal in
// brackets). Lifts: the weight shown on the bars and plates in the workout: kg | lb.
export function regionDefaults(variant) {
  switch (variant) {
    case 'en-US': return { bodyWeight: 'lb', height: 'ftin', energy: 'kcal', lift: 'lb' };
    case 'en-GB': return { bodyWeight: 'st', height: 'ftin', energy: 'kcal', lift: 'kg' };
    case 'en-AU': return { bodyWeight: 'kg', height: 'cm', energy: 'kj', lift: 'kg' };
    default: return { bodyWeight: 'kg', height: 'cm', energy: 'kcal', lift: 'kg' };
  }
}

// ── reading what the browser says ────────────────────────────────────────────
// 'en-AU' → { lang: 'en', region: 'AU' }; 'zh-Hant-TW' → { lang: 'zh', region: 'TW' }; 'iw' → 'he'.
export function parseTag(tag) {
  const parts = String(tag || '').replace(/_/g, '-').split('-').filter(Boolean);
  if (!parts.length) return null;
  let lang = parts[0].toLowerCase();
  if (!/^[a-z]{2,3}$/.test(lang)) return null;
  if (lang === 'iw') lang = 'he'; // old code for Hebrew
  if (lang === 'in') lang = 'id'; // old code for Indonesian
  let region = null;
  for (const p of parts.slice(1)) {
    if (/^[A-Za-z]{2}$/.test(p)) { region = p.toUpperCase(); break; } // 4 letters = script, 3 digits = UN region: skipped
  }
  return { lang, region };
}

const EXACT_ZONE = new Map();
const PREFIX_ZONES = [];
for (const [country, zones] of Object.entries(ZONES_BY_COUNTRY)) {
  for (const z of zones) {
    if (z.endsWith('/')) PREFIX_ZONES.push([z, country]);
    else EXACT_ZONE.set(z, country);
  }
}

// 'Australia/Sydney' → 'AU'; null for a zone we do not know (or no zone).
export function countryFromTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone) return null;
  if (EXACT_ZONE.has(timeZone)) return EXACT_ZONE.get(timeZone);
  for (const [prefix, country] of PREFIX_ZONES) if (timeZone.startsWith(prefix)) return country;
  return null;
}

// Only the US, the UK and Australia have their own English; everyone else gets the International one.
function englishVariantFor(country) {
  const v = country ? COUNTRY_VARIANT[country] : null;
  return v === 'en-US' || v === 'en-GB' || v === 'en-AU' ? v : 'en';
}

// Which English: the region in an English device tag ('en-AU'), else the country of the time zone,
// else International.
function detectEnglishVariant(tags, tzCountry) {
  const en = tags.find((t) => t.lang === 'en' && t.region);
  if (en) return englishVariantFor(en.region);
  return englishVariantFor(tzCountry);
}

// The decision, in order:
//   1. what the person chose (always wins);
//   2. the device language, when we have it (an English device tag picks the English by its region, or by
//      the time zone when the tag has none); the first device language we support, in the device's order;
//   3. otherwise the country (the region of the first device tag, then the country of the time zone) and
//      the language it speaks;
//   4. otherwise International English.
//
// `saved` is what is in storage: a variant id or null. `savedFinal` is false only for an old install that
// stored plain 'en' before there were four Englishes: that one is not trusted as "International", it is
// matched once from the device (the caller then stores the result and marks it final).
//
// Returns { variant, source } where source is 'saved' | 'migrated' | 'device' | 'country' | 'fallback'.
export function resolveLocale({ saved = null, savedFinal = true, languages = [], timeZone = null } = {}) {
  const tags = (Array.isArray(languages) ? languages : [languages]).map(parseTag).filter(Boolean);
  const tzCountry = countryFromTimeZone(timeZone);

  if (isSupportedVariant(saved)) {
    if (saved === 'en' && !savedFinal) return { variant: detectEnglishVariant(tags, tzCountry), source: 'migrated' };
    return { variant: saved, source: 'saved' };
  }

  for (const tag of tags) {
    if (!BASES.has(tag.lang)) continue;
    if (tag.lang === 'en') return { variant: detectEnglishVariant(tags, tzCountry), source: 'device' };
    return { variant: tag.lang, source: 'device' };
  }

  for (const country of [tags[0]?.region, tzCountry]) {
    const v = country ? COUNTRY_VARIANT[country] : null;
    if (v) return { variant: v, source: 'country' };
  }
  return { variant: DEFAULT_VARIANT, source: 'fallback' };
}
