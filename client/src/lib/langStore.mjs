// Reading and writing the chosen interface language, outside React (the provider, the error screens, the
// API helper's error messages and the first-run language step all go through here). The storage and the
// device facts are passed in, so this is tested without a browser (langStore.test.mjs).
//
// What is stored (localStorage only, never sent anywhere):
//   'lang'        the variant the person chose: 'he', 'en-US', 'en-GB', 'en-AU', 'en', 'zh', 'hi', …
//   'lang.final'  '1' once the value is a deliberate pick among the four Englishes. Installs from before
//                 there were four Englishes stored a bare 'en' with no such mark: that one is matched once
//                 from the device (resolveLocale → 'migrated') and then stored here as final.
import { resolveLocale, isSupportedVariant, baseOf } from './locale.mjs';

export const LANG_KEY = 'lang';
export const LANG_FINAL_KEY = 'lang.final';

function get(storage, key) {
  try { return storage ? storage.getItem(key) : null; } catch { return null; }
}
function set(storage, key, value) {
  try { if (storage) storage.setItem(key, value); } catch { /* storage unavailable: the choice lasts until restart */ }
}

// What the browser says about the person: the device languages in order, and the time zone.
export function readDevice(nav = typeof navigator !== 'undefined' ? navigator : null) {
  let languages = [];
  if (nav) languages = Array.isArray(nav.languages) && nav.languages.length ? [...nav.languages] : (nav.language ? [nav.language] : []);
  let timeZone = null;
  try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { /* no Intl time zone */ }
  return { languages, timeZone };
}

// The variant to show now, and whether the person has ever chosen (the first-run language step is shown
// only when they have not). Performs the one-time 'en' migration.
export function loadVariant({ storage, languages, timeZone } = {}) {
  const raw = get(storage, LANG_KEY);
  const final = get(storage, LANG_FINAL_KEY) === '1';
  const hasChosen = isSupportedVariant(raw);
  const r = resolveLocale({ saved: raw, savedFinal: final, languages, timeZone });
  if (r.source === 'migrated') {
    set(storage, LANG_KEY, r.variant);
    set(storage, LANG_FINAL_KEY, '1');
  }
  return { variant: r.variant, source: r.source, hasChosen };
}

// A deliberate choice (Settings, the first-run step).
export function saveVariant(storage, variant) {
  if (!isSupportedVariant(variant)) return false;
  set(storage, LANG_KEY, variant);
  set(storage, LANG_FINAL_KEY, '1');
  return true;
}

// The base language ('he', 'en', 'zh', …) of what the person chose, or null if they never did.
export function savedBaseLang(storage) {
  const raw = get(storage, LANG_KEY);
  return isSupportedVariant(raw) ? baseOf(raw) : null;
}
