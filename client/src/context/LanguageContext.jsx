import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  resolveLocale, isSupportedVariant, baseOf, isRtlVariant, intlLocaleOf, getLanguage,
} from '../lib/locale.mjs';
import { loadVariant, saveVariant, savedBaseLang, readDevice } from '../lib/langStore.mjs';
import { setFormatLocale } from '../lib/format.mjs';
import { makeTranslator } from '../lib/i18n.mjs';
import { BUNDLED, isFullyBundled, loadCatalogsFor } from '../lib/i18nCatalogs.js';

const LanguageContext = createContext(null);

// The language in use is a "variant" (lib/locale.mjs): 'he', 'en-US', 'en-GB', 'en-AU', 'en' (International
// English) and eleven other languages. `lang` stays the BASE language ('he', 'en', 'zh', …), which is what
// `isHe = lang === 'he'` and every language-specific table keys on; `variant` is the full choice.
//
// The ONE localStorage key for the UI language lives in lib/langStore.mjs. Everything that needs the
// language outside React (ErrorBoundary, AuthContext error messages, the first-run language step) reads it
// through the helpers below.
export { LANG_KEY } from '../lib/langStore.mjs';

const browserStorage = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

// The base language of what the person chose ('he', 'en', 'zh', …), or null if they never did.
export function readSavedLang() {
  return savedBaseLang(browserStorage());
}

// Whether the person has ever chosen a language (the first-run language step is shown only if not).
export function hasChosenLang() {
  return readSavedLang() !== null;
}

// The language to use right now, outside React: the choice if there is one, otherwise matched from the
// device. Returns the full variant ('en-AU') and the base ('en').
export function getEffectiveVariant() {
  return loadVariant({ storage: browserStorage(), ...readDevice() }).variant;
}
export const getEffectiveLang = () => baseOf(getEffectiveVariant());

// Best guess from the device alone (ignores any stored choice): used to preselect the first-run step.
export function detectDeviceLang() {
  return resolveLocale({ ...readDevice() }).variant;
}

// The text of the app lives in src/locales/<language>.json (lib/i18n.mjs is the engine). `tr('screen.key', { name })` is the
// call every component uses; the old `t.someKey` object still works and reads the same catalogs ("t.someKey" keys). A
// language with no file yet, or a key missing from it, falls back along the chain (variant, base, English, Hebrew), which
// is how a language can ship step by step.
export function LanguageProvider({ children }) {
  const [variant, setVariant] = useState(() => loadVariant({ storage: browserStorage(), ...readDevice() }).variant);
  // Hebrew and the English variants are in the bundle, so they render at once. Any other language loads its file first:
  // the app waits for it only on the very first paint, and a later switch keeps the old language on screen until the new
  // text is in.
  const [catalogs, setCatalogs] = useState(() => (isFullyBundled(variant) ? BUNDLED : null));
  const switchSeq = useRef(0);

  useEffect(() => {
    if (catalogs) return undefined;
    let alive = true;
    loadCatalogsFor(variant).then((loaded) => { if (alive) setCatalogs(loaded); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- first load only
  }, []);

  const setLanguage = useCallback((next) => {
    if (!isSupportedVariant(next)) return;
    const seq = ++switchSeq.current;
    loadCatalogsFor(next).then((loaded) => {
      if (seq !== switchSeq.current) return; // a newer choice won
      setCatalogs((prev) => ({ ...(prev || BUNDLED), ...loaded }));
      setVariant(next);
      saveVariant(browserStorage(), next);
    });
  }, []);

  const lang = baseOf(variant);
  const isRtl = isRtlVariant(variant);
  const dir = isRtl ? 'rtl' : 'ltr';
  const intlLocale = intlLocaleOf(variant);

  // Dates and numbers everywhere format with this locale (lib/format.mjs). Set while rendering, before any
  // child renders, so a language change never shows one frame in the old format.
  setFormatLocale(intlLocale);

  // index.html is hard-coded lang="he" dir="rtl". Keep <html> in step with the language before the first
  // paint and on every switch: a saved English or Arabic choice must not open as the wrong direction.
  useLayoutEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = getLanguage(variant).intl;
  }, [dir, variant]);

  const translator = useMemo(() => makeTranslator({ variant, catalogs: catalogs || BUNDLED, locale: intlLocale }), [variant, catalogs, intlLocale]);

  const value = useMemo(() => ({
    lang, variant, isHe: lang === 'he', isRtl, dir, intlLocale, setLanguage, tr: translator.tr, t: translator.t,
  }), [lang, variant, isRtl, dir, intlLocale, setLanguage, translator]);

  if (!catalogs) return null; // first paint of a language that is not in the bundle: its file is on the way

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLang must be used within LanguageProvider');
  return ctx;
}
