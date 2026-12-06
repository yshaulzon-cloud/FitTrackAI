import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANGUAGES, DEFAULT_VARIANT, isSupportedVariant, getLanguage, baseOf, isRtlVariant, intlLocaleOf, filterLanguages,
  regionDefaults, parseTag, countryFromTimeZone, resolveLocale, LANGUAGE_SETTINGS_WORDS, languageSettingsSearchText,
} from './locale.mjs';

const pick = (languages, timeZone, extra = {}) => resolveLocale({ languages, timeZone, ...extra });
const v = (languages, timeZone, extra) => pick(languages, timeZone, extra).variant;

test('the list: 15 choices, 10 new languages + Hebrew + 4 Englishes, each written in itself', () => {
  assert.equal(LANGUAGES.length, 15);
  assert.deepEqual(LANGUAGES.map((l) => l.variant), ['he', 'en-US', 'en-GB', 'en-AU', 'en', 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id']);
  assert.deepEqual(new Set(LANGUAGES.map((l) => l.base)), new Set(['he', 'en', 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id']));
  assert.equal(new Set(LANGUAGES.map((l) => l.variant)).size, 15);
  assert.equal(getLanguage('es').label, 'Español');
  assert.equal(getLanguage('zh').label, '简体中文');
});

test('directions: Hebrew, Arabic and Urdu are right-to-left, nothing else is', () => {
  assert.deepEqual(LANGUAGES.filter((l) => l.dir === 'rtl').map((l) => l.variant), ['he', 'ar', 'ur']);
  assert.equal(isRtlVariant('ar'), true);
  assert.equal(isRtlVariant('en-GB'), false);
});

test('variants and bases', () => {
  assert.equal(baseOf('en-AU'), 'en');
  assert.equal(baseOf('en'), 'en');
  assert.equal(baseOf('pt'), 'pt');
  assert.equal(isSupportedVariant('en-US'), true);
  assert.equal(isSupportedVariant('de'), false);
  assert.equal(isSupportedVariant(null), false);
  assert.equal(getLanguage('nope').variant, DEFAULT_VARIANT); // unknown → International English, never undefined
});

test('every Intl locale is real, uses the Gregorian calendar and Latin digits', () => {
  for (const l of LANGUAGES) {
    const loc = intlLocaleOf(l.variant);
    assert.deepEqual(Intl.DateTimeFormat.supportedLocalesOf(loc).length, 1, `${loc} is not supported by Intl`);
    const d = new Date(Date.UTC(2026, 11, 6, 12));
    const s = new Intl.DateTimeFormat(loc, { timeZone: 'UTC', dateStyle: 'long' }).format(d);
    assert.match(s, /2026/, `${l.variant}: ${s}`); // Latin digits (an Islamic year would be 14xx, Arabic-Indic digits not \d)
    assert.equal(new Intl.NumberFormat(loc).format(1234.5).replace(/[^\d]/g, '').slice(0, 4), '1234', `${l.variant} digits`);
  }
  assert.equal(new Intl.DateTimeFormat(intlLocaleOf('en-AU'), { timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, 6))), '06/12/2026');
  assert.equal(new Intl.DateTimeFormat(intlLocaleOf('en-US'), { timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, 6))), '12/6/2026');
});

test('parseTag: language, region, scripts, old codes, junk', () => {
  assert.deepEqual(parseTag('en-AU'), { lang: 'en', region: 'AU' });
  assert.deepEqual(parseTag('es-MX'), { lang: 'es', region: 'MX' });
  assert.deepEqual(parseTag('zh-Hant-TW'), { lang: 'zh', region: 'TW' });
  assert.deepEqual(parseTag('pt_BR'), { lang: 'pt', region: 'BR' });
  assert.deepEqual(parseTag('es-419'), { lang: 'es', region: null });
  assert.deepEqual(parseTag('he'), { lang: 'he', region: null });
  assert.equal(parseTag('iw-IL').lang, 'he');
  assert.equal(parseTag('in-ID').lang, 'id');
  assert.equal(parseTag(''), null);
  assert.equal(parseTag(null), null);
  assert.equal(parseTag('!!'), null);
});

test('time zone → country: exact names, prefixes, unknown', () => {
  assert.equal(countryFromTimeZone('Australia/Sydney'), 'AU');
  assert.equal(countryFromTimeZone('Australia/Lord_Howe'), 'AU');
  assert.equal(countryFromTimeZone('America/Indiana/Knox'), 'US');
  assert.equal(countryFromTimeZone('America/Argentina/Cordoba'), 'AR');
  assert.equal(countryFromTimeZone('Asia/Jerusalem'), 'IL');
  assert.equal(countryFromTimeZone('Europe/London'), 'GB');
  assert.equal(countryFromTimeZone('Europe/Berlin'), null);
  assert.equal(countryFromTimeZone(''), null);
  assert.equal(countryFromTimeZone(undefined), null);
});

test('the doc matrix: device tag → variant', () => {
  assert.equal(v(['es-MX']), 'es');
  assert.equal(v(['pt-PT']), 'pt');
  assert.equal(v(['pt-BR']), 'pt');
  assert.equal(v(['en-AU']), 'en-AU');
  assert.equal(v(['en-GB']), 'en-GB');
  assert.equal(v(['en-US']), 'en-US');
  assert.equal(v(['en-IN']), 'en');
  assert.equal(v(['en-NZ']), 'en');
  assert.equal(v(['en-CA']), 'en');
  assert.equal(v(['de-DE']), 'en');
  assert.equal(v(['zh-TW']), 'zh');
  assert.equal(v(['zh-CN']), 'zh');
  assert.equal(v(['ar-SA']), 'ar');
  assert.equal(v(['ur-PK']), 'ur');
  assert.equal(v(['hi-IN']), 'hi');
  assert.equal(v(['id-ID']), 'id');
  assert.equal(v(['fr-CA']), 'fr');
  assert.equal(v(['ru-RU']), 'ru');
  assert.equal(v(['bn-BD']), 'bn');
  assert.equal(v(['he-IL']), 'he');
  assert.equal(v(['iw']), 'he');
  assert.equal(isRtlVariant(v(['ar-EG'])), true);
});

test('English without a region: the time zone picks the English', () => {
  assert.equal(v(['en'], 'Australia/Sydney'), 'en-AU');
  assert.equal(v(['en'], 'America/New_York'), 'en-US');
  assert.equal(v(['en'], 'Europe/London'), 'en-GB');
  assert.equal(v(['en'], 'Asia/Kolkata'), 'en');
  assert.equal(v(['en'], 'Asia/Jerusalem'), 'en'); // an English device in Israel stays English
  assert.equal(v(['en'], undefined), 'en');
  assert.equal(v(['en'], 'Mars/Olympus'), 'en');
  // a region in the tag beats the time zone
  assert.equal(v(['en-GB'], 'America/New_York'), 'en-GB');
});

test('a supported language later in the device list is used before any country guess', () => {
  assert.equal(v(['de-DE', 'en-US']), 'en-US');
  assert.equal(v(['ja-JP', 'es-ES']), 'es');
  assert.equal(v(['en-AU', 'he-IL']), 'en-AU'); // device order decides between two supported ones
});

test('an unsupported device language falls back to the country, tag region first, then time zone', () => {
  assert.equal(v(['de-DE'], 'Asia/Jerusalem'), 'he'); // lives in Israel, German device
  assert.equal(v(['ja-JP'], 'America/Los_Angeles'), 'en-US');
  assert.equal(v(['tr-TR'], 'Europe/Istanbul'), 'en');
  assert.equal(v(['de-BR']), 'pt');
  assert.equal(v(['sv-SE'], 'Australia/Perth'), 'en-AU');
  assert.equal(v(['ko-KR'], 'Asia/Seoul'), 'en');
});

test('no device language at all: the time zone decides, else International English', () => {
  assert.equal(v([], 'Australia/Sydney'), 'en-AU');
  assert.equal(v([], 'Asia/Jerusalem'), 'he');
  assert.equal(v([], 'America/Sao_Paulo'), 'pt');
  assert.equal(v([], 'Africa/Cairo'), 'ar');
  assert.equal(v([], 'Asia/Karachi'), 'ur');
  assert.equal(v([], 'Asia/Dhaka'), 'bn');
  assert.equal(v([], 'Asia/Jakarta'), 'id');
  assert.equal(v([], 'Asia/Taipei'), 'zh');
  assert.equal(v([], 'Europe/Moscow'), 'ru');
  assert.equal(v([], 'America/Mexico_City'), 'es');
  assert.equal(v([], 'Europe/Paris'), 'fr');
  assert.equal(v([], undefined), 'en');
  assert.equal(v(undefined, undefined), 'en');
  assert.equal(pick([], undefined).source, 'fallback');
});

test('a multilingual country: the device language decides between its languages', () => {
  assert.equal(v(['fr-CA'], 'America/Toronto'), 'fr');
  assert.equal(v(['en-CA'], 'America/Toronto'), 'en');
  assert.equal(v(['hi-IN'], 'Asia/Kolkata'), 'hi');
  assert.equal(v(['en-IN'], 'Asia/Kolkata'), 'en');
  assert.equal(v(['ar-IL'], 'Asia/Jerusalem'), 'ar');
  assert.equal(v(['he-IL'], 'Asia/Jerusalem'), 'he');
});

test('what the person chose always wins, over device and country', () => {
  assert.deepEqual(resolveLocale({ saved: 'he', languages: ['en-AU'], timeZone: 'Australia/Sydney' }), { variant: 'he', source: 'saved' });
  assert.equal(v(['es-MX'], 'America/Mexico_City', { saved: 'ar' }), 'ar');
  assert.equal(v(['en-US'], 'America/New_York', { saved: 'en-GB' }), 'en-GB');
  assert.equal(v([], undefined, { saved: 'id' }), 'id');
});

test('a saved value we do not support is ignored, not obeyed', () => {
  assert.equal(v(['es-MX'], undefined, { saved: 'de' }), 'es');
  assert.equal(v(['es-MX'], undefined, { saved: '' }), 'es');
  assert.equal(v(['es-MX'], undefined, { saved: 'EN-us' }), 'es');
});

test('migration: an old saved "en" is matched once from the device; a final "en" is International', () => {
  const legacy = (languages, timeZone) => resolveLocale({ saved: 'en', savedFinal: false, languages, timeZone });
  assert.deepEqual(legacy(['en-AU']), { variant: 'en-AU', source: 'migrated' });
  assert.equal(legacy(['en-US']).variant, 'en-US');
  assert.equal(legacy(['en'], 'Europe/London').variant, 'en-GB');
  assert.equal(legacy(['en-IN']).variant, 'en');
  // an English-by-choice user on a Hebrew or German device keeps English
  assert.equal(legacy(['he-IL'], 'Asia/Jerusalem').variant, 'en');
  assert.equal(legacy(['de-DE'], 'Europe/Berlin').variant, 'en');
  // once it is stored as final, "en" means International and is not matched again
  assert.deepEqual(resolveLocale({ saved: 'en', savedFinal: true, languages: ['en-AU'], timeZone: 'Australia/Sydney' }), { variant: 'en', source: 'saved' });
  // an old saved "he" is untouched either way
  assert.equal(resolveLocale({ saved: 'he', savedFinal: false, languages: ['en-AU'] }).variant, 'he');
});

test('search in the language list: native name, English name, Hebrew name, code', () => {
  const names = (q) => filterLanguages(q).map((l) => l.variant);
  assert.deepEqual(names('esp'), ['es']);
  assert.deepEqual(names('spanish'), ['es']);
  assert.deepEqual(names('ספרדית'), ['es']);
  assert.deepEqual(names('ESPAÑ'), ['es']);
  assert.deepEqual(names('english'), ['en-US', 'en-GB', 'en-AU', 'en']);
  assert.deepEqual(names('australia'), ['en-AU']);
  assert.deepEqual(names('中文'), ['zh']);
  assert.deepEqual(names('arabic'), ['ar']);
  assert.equal(filterLanguages('').length, 15);
  assert.equal(filterLanguages('   ').length, 15);
  assert.equal(filterLanguages('zzzz').length, 0);
});

test('regional unit defaults', () => {
  assert.deepEqual(regionDefaults('en-US'), { bodyWeight: 'lb', height: 'ftin', energy: 'kcal', lift: 'lb' });
  assert.deepEqual(regionDefaults('en-GB'), { bodyWeight: 'st', height: 'ftin', energy: 'kcal', lift: 'kg' });
  assert.deepEqual(regionDefaults('en-AU'), { bodyWeight: 'kg', height: 'cm', energy: 'kj', lift: 'kg' });
  for (const other of ['en', 'he', 'es', 'ar', 'zh', 'hi', 'ru', 'pt', 'ur', 'id', 'bn', 'fr']) {
    assert.deepEqual(regionDefaults(other), { bodyWeight: 'kg', height: 'cm', energy: 'kcal', lift: 'kg' }, other);
  }
});

test('the settings search finds "Language & region" by the word for language in every language', () => {
  const bases = [...new Set(LANGUAGES.map((l) => l.base))];
  assert.deepEqual(Object.keys(LANGUAGE_SETTINGS_WORDS).sort(), bases.sort(), 'one entry per base language');
  const all = languageSettingsSearchText();
  for (const word of ['שפה', 'language', '语言', 'भाषा', 'idioma', 'langue', 'اللغة', 'ভাষা', 'язык', 'زبان', 'bahasa']) {
    assert.ok(all.includes(word), word);
  }
  for (const [base, words] of Object.entries(LANGUAGE_SETTINGS_WORDS)) {
    assert.equal(words.split(' ').length >= 3, true, `${base}: language, region and units`);
  }
});
