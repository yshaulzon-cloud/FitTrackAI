// Where the legal texts come from at run time (the choice logic is lib/legalChoice.mjs). Hebrew and English are bundled with the
// modal; each of the ten translated drafts is its own file that loads only when that language opens a document.
import he from '../legal/he.json';
import en from '../legal/en.json';

export const LEGAL_BUNDLED = { he, en };

const LAZY = import.meta.glob(['../legal/*.json', '!../legal/he.json', '!../legal/en.json']);

// → the translation object of a language, or null (no file, or the chunk did not load: English answers)
export async function loadLegalTranslation(lang) {
  const load = LAZY[`../legal/${lang}.json`];
  if (!load) return null;
  try { return (await load()).default; } catch { return null; }
}
