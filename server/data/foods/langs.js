// The languages the food database names are kept in, besides Hebrew and English (docs/food-i18n.md).
//
//   NAME_LANGS   the ten translated languages; foods.json carries names.<lang> for each (an array, maybe empty)
//                and nameSources.<lang> ('translated' | 'same-as-en' | 'absent') for every non-tail food.
//   EN_VARIANTS  the four English interface variants; English names are shared by all of them, a few foods
//                carry a different display name per variant (foods.json enDisplay).
//   SCRIPT       the writing system of a language, for the integrity check (a Chinese name must contain Han
//                characters, no name may contain Hebrew letters, and so on).
const NAME_LANGS = ['zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id'];
const EN_VARIANTS = ['en-US', 'en-GB', 'en-AU', 'en'];
// "en" (International) follows British spelling and metric units: its display names are the en-GB ones.
const EN_DISPLAY_KEY = { 'en-US': 'en-US', 'en-GB': 'en-GB', 'en-AU': 'en-AU', en: 'en-GB' };
const SCRIPT = { zh: 'Han', hi: 'Devanagari', es: 'Latin', fr: 'Latin', ar: 'Arabic', bn: 'Bengali', pt: 'Latin', ru: 'Cyrillic', ur: 'Arabic', id: 'Latin' };
const NAME_SOURCES = ['translated', 'same-as-en', 'absent'];

// A UI language tag the client sends (`lang` of GET /nutrition/search) -> what the server understands.
// Unknown tags fall back to English. The tag is never stored.
function resolveLang(tag) {
  const t = String(tag || '').trim();
  if (!t) return { base: 'en', variant: 'en' };
  if (t === 'he') return { base: 'he', variant: 'he' };
  if (EN_VARIANTS.includes(t)) return { base: 'en', variant: t };
  if (NAME_LANGS.includes(t)) return { base: t, variant: t };
  return { base: 'en', variant: 'en' };
}

module.exports = { NAME_LANGS, EN_VARIANTS, EN_DISPLAY_KEY, SCRIPT, NAME_SOURCES, resolveLang };
