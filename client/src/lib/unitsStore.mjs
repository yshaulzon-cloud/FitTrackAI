// Reading and writing the unit choices on the device (localStorage only, never sent anywhere), outside React:
// the provider and the code that builds a notification or a report both go through here. The storage is passed
// in so this is tested without a browser (unitsStore.test.mjs).
//
// What is stored: only what the person chose, as JSON under 'areto:units', e.g. {"lift":"lb"}. A key that was
// never chosen follows the defaults of the language in use (lib/locale.mjs regionDefaults).
import { parseStoredOverrides, cleanOverrides, resolveUnits, UNIT_OPTIONS } from './units.mjs';

export const UNITS_KEY = 'areto:units';

function get(storage) {
  try { return storage ? storage.getItem(UNITS_KEY) : null; } catch { return null; }
}

export const loadOverrides = (storage) => parseStoredOverrides(get(storage));

export function saveOverrides(storage, overrides) {
  const clean = cleanOverrides(overrides);
  try {
    if (!storage) return clean;
    if (Object.keys(clean).length) storage.setItem(UNITS_KEY, JSON.stringify(clean));
    else storage.removeItem(UNITS_KEY);
  } catch { /* storage unavailable: the choice lasts until restart */ }
  return clean;
}

// One choice (key: 'bodyWeight' | 'height' | 'energy' | 'lift'): returns the new overrides, and stores them.
export function setUnitChoice(storage, current, key, value) {
  if (!UNIT_OPTIONS[key] || !UNIT_OPTIONS[key].includes(value)) return cleanOverrides(current);
  return saveOverrides(storage, { ...cleanOverrides(current), [key]: value });
}

// The units in force now for a language variant.
export const loadUnits = (storage, variant) => resolveUnits(loadOverrides(storage), variant);
