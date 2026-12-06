// Language-neutral text folding shared by the food database checks (data/foods/integrity.js), the
// free-text reader (utils/foodText.js) and the live search (utils/foodSearch.js). Pure functions.
//
// `fold` makes two spellings of the same word equal without touching the meaning:
//   - NFKC (full-width letters, digits and punctuation of Chinese/Japanese keyboards become ASCII)
//   - lower case; zero-width and bidi marks removed
//   - digits of Arabic-Indic, Persian, Devanagari and Bengali scripts become 0-9
//   - Arabic script: vowel marks and tatweel removed; alef/yeh/teh-marbuta/heh variants unified; the
//     Persian/Urdu letters (ی ک ہ ھ ے ں) become their Arabic twins
//   - Cyrillic: ё -> е
//   - Latin: accents removed ("café" = "cafe", "açaí" = "acai"), ß -> ss, æ -> ae, œ -> oe, ø -> o, ł -> l, đ -> d.
//     "té" and "thé" (tea in Spanish and French) fold to "tea": "thé" would otherwise become the English
//     filler word "the"
// Hebrew and plain English text is returned unchanged except for case, so the engine's Hebrew/English
// behaviour (and its corpus) does not move.
const DIGIT_ZERO = [0x0660, 0x06f0, 0x0966, 0x09e6]; // Arabic-Indic, Persian, Devanagari, Bengali

function digitsToAscii(s) {
  return s.replace(/[٠-٩۰-۹०-९০-৯]/g, (ch) => {
    const c = ch.charCodeAt(0);
    for (const z of DIGIT_ZERO) if (c >= z && c <= z + 9) return String(c - z);
    return ch;
  });
}

const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
const ARABIC_MAP = {
  'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ې': 'ي', 'ے': 'ي', 'ئ': 'ي', 'ة': 'ه', 'ہ': 'ه', 'ھ': 'ه', 'ە': 'ه',
  'ک': 'ك', 'ں': 'ن', 'ؤ': 'و', 'ۂ': 'ه', 'ۃ': 'ه',
};
const ARABIC_RE = /[أإآٱىیېےئةہھەکںؤۂۃ]/g;
const LATIN_EXTRA = { 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ß': 'ss', 'ı': 'i' };

function foldLatin(w) {
  return w.normalize('NFD').replace(/\p{M}+/gu, '').replace(/[æœøłđßı]/g, (c) => LATIN_EXTRA[c]);
}

function fold(input) {
  let s = String(input === null || input === undefined ? '' : input).normalize('NFKC').toLowerCase();
  s = s.replace(/[​-‏‪-‮⁦-⁩﻿]/g, '');
  s = digitsToAscii(s);
  if (/[؀-ۿ]/.test(s)) s = s.replace(ARABIC_MARKS, '').replace(ARABIC_RE, (c) => ARABIC_MAP[c] || c);
  if (/[Ѐ-ӿ]/.test(s)) s = s.replace(/ё/g, 'е');
  // Devanagari: the dot under a letter (nukta: ज़ फ़ क़) is often left out when typing, and the nasal sign
  // chandrabindu (ँ) is written as anusvara (ं) by many: one spelling for both
  if (/[ऀ-ॿ]/.test(s)) s = s.replace(/़/g, '').replace(/ँ/g, 'ं');
  if (/[a-zÀ-ɏ]/.test(s)) {
    s = s.replace(/(^|[^\p{L}\p{M}])(?:thé|té)(?=$|[^\p{L}\p{M}])/gu, '$1tea');
    s = s.replace(/[a-zÀ-ɏ]+/g, foldLatin);
  }
  return s;
}

// Strips the Arabic definite article "ال" (and the one-letter prefixes و ب ل ف ك that can sit in front of it)
// from every word, for comparing names: "عصير البرتقال" = "عصير برتقال".
function arabicStem(word) {
  const m = /^(?:[وفبكل]?ال|[وفب]?لل)(.{2,})$/u.exec(word);
  return m ? m[1] : word;
}

// A comparison key for a food NAME: folded, punctuation turned into single spaces, Arabic article removed.
// Used to find the same name on two foods, in any language.
function nameKey(name) {
  const f = fold(name).replace(/[^\p{L}\p{M}\p{N}%]+/gu, ' ').trim();
  if (!f) return '';
  return f.split(' ').map((w) => (/[؀-ۿ]/.test(w) ? arabicStem(w) : w)).join(' ');
}

// Which writing systems a string uses (letters only), as a Set of script names.
const SCRIPT_TESTS = [
  ['Latin', /\p{Script=Latin}/u], ['Hebrew', /\p{Script=Hebrew}/u], ['Han', /\p{Script=Han}/u], ['Devanagari', /\p{Script=Devanagari}/u],
  ['Arabic', /\p{Script=Arabic}/u], ['Bengali', /\p{Script=Bengali}/u], ['Cyrillic', /\p{Script=Cyrillic}/u],
  ['Hiragana', /\p{Script=Hiragana}/u], ['Katakana', /\p{Script=Katakana}/u], ['Hangul', /\p{Script=Hangul}/u], ['Greek', /\p{Script=Greek}/u], ['Thai', /\p{Script=Thai}/u],
];
function scriptsIn(s) {
  const out = new Set();
  for (const ch of String(s)) {
    if (!/\p{L}/u.test(ch)) continue;
    for (const [name, re] of SCRIPT_TESTS) if (re.test(ch)) { out.add(name); break; }
  }
  return out;
}

module.exports = { fold, nameKey, digitsToAscii, arabicStem, scriptsIn };
