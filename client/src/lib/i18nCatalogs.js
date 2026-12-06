// Where the catalogs come from at run time (the pure engine is lib/i18n.mjs). Hebrew, English and the small English-variant
// overrides are bundled: the first screen never waits for them. The ten other languages are separate files that load on
// demand, so a French user downloads French and nobody downloads Hindi.
import { catalogChain } from './i18n.mjs';
import he from '../locales/he.json';
import en from '../locales/en.json';
import enUS from '../locales/en-US.json';
import enGB from '../locales/en-GB.json';
import enAU from '../locales/en-AU.json';
import en001 from '../locales/en-001.json';

export const BUNDLED = { he, en, 'en-US': enUS, 'en-GB': enGB, 'en-AU': enAU, 'en-001': en001 };

// every other catalog file; a language with no file yet simply has no loader and falls back along its chain
const LAZY = import.meta.glob([
  '../locales/*.json',
  '!../locales/he.json', '!../locales/en.json', '!../locales/en-US.json', '!../locales/en-GB.json', '!../locales/en-AU.json', '!../locales/en-001.json',
]);

const loaderFor = (id) => LAZY[`../locales/${id}.json`];

// Whether everything this language needs is already in the bundle (so the provider can render at once).
export const isFullyBundled = (variant) => catalogChain(variant).every((id) => id in BUNDLED || !loaderFor(id));

// → the bundled catalogs plus the ones this variant's chain needs. A file that fails to load is skipped (the chain falls back).
export async function loadCatalogsFor(variant) {
  const out = { ...BUNDLED };
  await Promise.all(catalogChain(variant).map(async (id) => {
    if (id in out) return;
    const load = loaderFor(id);
    if (!load) return;
    try { out[id] = (await load()).default; } catch { /* offline chunk, say: English answers */ }
  }));
  return out;
}
