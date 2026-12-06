// Which version of a legal document the modal shows (task 2ט, docs/legal-i18n.md). Pure, no React.
//
// Hebrew and English are the owner's own texts (src/legal/he.json, en.json). The ten other languages are translated
// DRAFTS (src/legal/<lang>.json, status "draft") until the owner marks one "approved". Until then:
//   - the modal opens with the ENGLISH text (the binding one) and a short notice in the user's language saying so,
//     plus a button that shows the translated draft;
//   - the draft is shown with a "draft pending legal and human review" banner and a button back to the English text.
// An approved translation is shown as it is, with no notice. Any other language (an English variant, a tag with no
// file, a file that failed to load) gets the English text.

export const LEGAL_LANGS = ['zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id'];
const RTL = new Set(['he', 'ar', 'ur']);
export const isLegalLang = (lang) => LEGAL_LANGS.includes(lang);

const pick = (src, doc) => ({ title: src[doc].title, updated: src[doc].updated, tldr: src[doc].tldr || [], sections: src[doc].sections });

// → { data, dir, mode, notice, toggle, toggleLabel, tldrLabel }
//   mode    'he' | 'en' | 'approved' | 'draft' | 'english-binding'
//   dir     the direction of the document text itself ('rtl' | 'ltr'), not of the app
//   notice  a short line in the user's language (draft banner or "the English text is binding"), or null
//   toggle  'showDraft' | 'showEnglish' | null, toggleLabel its text in the user's language
//   tldrLabel  the heading of the summary box, in the language of the text shown (null: the modal's own "TL;DR")
export function chooseLegal({ doc, lang, translation = null, showDraft = false, he, en }) {
  const plain = { notice: null, toggle: null, toggleLabel: null, tldrLabel: null };
  if (lang === 'he') return { data: pick(he, doc), dir: 'rtl', mode: 'he', ...plain };
  if (!isLegalLang(lang) || !translation || !translation[doc]) return { data: pick(en, doc), dir: 'ltr', mode: 'en', ...plain };
  const ui = translation.ui || {};
  const dir = RTL.has(lang) ? 'rtl' : 'ltr';
  if (translation.status === 'approved') return { data: pick(translation, doc), dir, mode: 'approved', ...plain, tldrLabel: ui.tldrLabel || null };
  if (showDraft) return { data: pick(translation, doc), dir, mode: 'draft', ...plain, notice: ui.banner || null, toggle: 'showEnglish', toggleLabel: ui.showEnglish || null, tldrLabel: ui.tldrLabel || null };
  return { data: pick(en, doc), dir: 'ltr', mode: 'english-binding', ...plain, notice: ui.notice || null, toggle: 'showDraft', toggleLabel: ui.showDraft || null };
}
