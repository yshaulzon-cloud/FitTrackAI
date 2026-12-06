// Dates and numbers in the interface language. One place decides the locale, so every screen formats the
// same way in every language: Latin digits and the Gregorian calendar everywhere (see lib/locale.mjs), the
// day/month order and the grouping of the person's own variant (en-US 12/6/2026, en-AU 06/12/2026).
//
// The locale is module state set by LanguageProvider while it renders (setFormatLocale), so a component can
// just call fmtDate / fmtNumber without reading the language from context; they all re-render on a language
// change anyway. Pass `locale` explicitly in code that must not depend on the current language (tests, the
// data report, which is built for a language it is given).
const FALLBACK = 'en-001-u-ca-gregory-nu-latn';
let current = FALLBACK;

export function setFormatLocale(locale) { current = locale || FALLBACK; }
export const getFormatLocale = () => current;

function toDate(value) {
  if (value == null || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// A bad option (an unknown time zone, say) never throws into the screen: it retries without the
// time zone, then without options, then gives up with ''.
function attempt(fn, opts) {
  try { return fn(opts); } catch { /* fall through */ }
  if (opts && opts.timeZone) {
    const { timeZone, ...rest } = opts; // eslint-disable-line no-unused-vars
    try { return fn(rest); } catch { /* fall through */ }
  }
  try { return fn(undefined); } catch { return ''; }
}

// fmtDate(value, { day: 'numeric', month: 'short' }) → '6 Dec' / '6 בדצמ׳' / '6 déc.'
export function fmtDate(value, opts, locale = current) {
  const d = toDate(value);
  return d ? attempt((o) => d.toLocaleDateString(locale, o), opts) : '';
}

export function fmtTime(value, opts, locale = current) {
  const d = toDate(value);
  return d ? attempt((o) => d.toLocaleTimeString(locale, o), opts) : '';
}

// fmtNumber(2195) → '2,195' (grouping per language); non-numbers give ''.
export function fmtNumber(value, opts, locale = current) {
  const n = typeof value === 'number' ? value : Number(value);
  if (value == null || value === '' || !Number.isFinite(n)) return '';
  return attempt((o) => n.toLocaleString(locale, o), opts);
}
