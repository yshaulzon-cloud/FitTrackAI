'use strict';
// Other written forms of a word, per writing system, for the free-text reader (utils/foodText.js). The input
// is a word already folded by textFold.fold; the output are the forms it may be a food NAME in ("huevos" ->
// "huevo", "الأرز" -> "ارز", "курицей" -> "куриц", "केले" -> "केला", "ডিমের" -> "ডিম"). Pure functions.
// Hebrew and English are handled in foodText.js itself (their behaviour is the corpus's contract).
//
// Rules, not a dictionary: a form is only a CANDIDATE; the reader prefers the word as written and looks the
// candidates up in the food names, so a wrong candidate costs nothing unless it is itself a food name.

const RE = {
  arabic: /^[؀-ۿ]+$/,
  cyrillic: /^[Ѐ-ӿ]+$/,
  devanagari: /^[ऀ-ॿ]+$/,
  bengali: /^[ঀ-৿]+$/,
  han: /\p{Script=Han}/u,
};

const adder = (w, out) => (x) => { if (x && x.length >= 2 && x !== w && !out.includes(x)) out.push(x); };

// ── Arabic script (Arabic and Urdu; the text is folded: أ إ آ -> ا, ة -> ه, ى ی -> ي, ں -> ن, ے -> ي) ──
function arabicForms(w) {
  const out = [];
  const add = adder(w, out);
  // the article and the one-letter prefixes (و and, ف so, ب with/in, ك like, ل to/for): "والأرز", "بالأرز", "للحليب"
  const peel = (s, depth) => {
    if (s.startsWith('ال') && s.length - 2 >= 2) add(s.slice(2));
    if (s.startsWith('لل') && s.length - 2 >= 2) add(s.slice(2));
    if (depth < 2 && s.length > 3 && 'وفبكل'.includes(s[0])) { const r = s.slice(1); add(r); peel(r, depth + 1); }
  };
  peel(w, 0);
  for (const b of [w, ...out]) {
    if (b.endsWith('ات') && b.length > 4) { add(b.slice(0, -2)); add(`${b.slice(0, -2)}ه`); }          // تفاحات -> تفاحه
    if (b.endsWith('ه') && b.length > 3) add(`${b.slice(0, -1)}ات`);
  }
  // Urdu: ے (folded to ي) is the plural/oblique of -ا nouns, ياں (folded يان) of -ي nouns, ں (folded ن) of the rest.
  // Only on the word as written: a peeled Arabic form ("بالليمون" -> "ليمون") must not lose its ون ("ليم" is a lime)
  if (w.endsWith('ي') && w.length > 3) add(`${w.slice(0, -1)}ا`);                                       // کیلے -> کیلا
  if (w.endsWith('يان') && w.length > 4) add(`${w.slice(0, -3)}ي`);                                      // مچھلیاں -> مچھلی
  if (w.endsWith('ين') && w.length > 4) add(w.slice(0, -2));                                            // دالیں -> دال
  if (w.endsWith('ون') && w.length > 4) { add(w.slice(0, -2)); add(`${w.slice(0, -2)}ا`); }              // کیلوں -> کیلا
  return out;
}
const stripArabicArticle = (w) => {
  const m = /^(?:ال|لل)(.{2,})$/u.exec(w);
  return m ? m[1] : w;
};

// ── Russian: endings of case and number are cut ("курицей", "куриц", "курицу" -> "куриц") ──
const RU_ENDINGS = ['ами', 'ями', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ией', 'ой', 'ей', 'ом', 'ем', 'ам', 'ям', 'ах', 'ях', 'ов', 'ев', 'ий', 'ый', 'ая', 'яя',
  'ое', 'ее', 'ие', 'ые', 'ую', 'юю', 'ых', 'их', 'ою', 'ею', 'а', 'я', 'у', 'ю', 'е', 'ы', 'и', 'о', 'ь'];
function russianStem(w) {
  if (w.length <= 3) return w;
  for (const e of RU_ENDINGS) if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length);
  return w;
}
function russianForms(w) {
  const out = [];
  const add = adder(w, out);
  add(russianStem(w));
  // short words lose or change a letter: чая, чаю -> чай; сока -> сок
  if (w.length <= 4 && /[аяуюеыио]$/.test(w)) { add(`${w.slice(0, -1)}й`); add(w.slice(0, -1)); }
  if (w.endsWith('ья') || w.endsWith('ье')) add(`${w.slice(0, -2)}ь`);
  return out;
}

// ── Hindi (Devanagari; the text is folded: no nukta, ँ -> ं) ──
function hindiForms(w) {
  const out = [];
  const add = adder(w, out);
  if (w.endsWith('े')) add(`${w.slice(0, -1)}ा`);                                    // केले -> केला, अंडे -> अंडा
  if (w.endsWith('ें')) add(w.slice(0, -2));                                          // दालें -> दाल
  if (w.endsWith('ों')) { add(w.slice(0, -2)); add(`${w.slice(0, -2)}ा`); }            // केलों -> केला
  if (w.endsWith('ियां') || w.endsWith('ियों')) add(`${w.slice(0, -4)}ी`);             // रोटियां -> रोटी
  if (w.endsWith('ां')) add(w.slice(0, -2));
  if (w.endsWith('ाएं') || w.endsWith('ाये')) add(w.slice(0, -3));
  return out;
}

// ── Bengali: the case and the "the/this" endings are cut ("ডিমের", "ডিমটা", "ডিমগুলো" -> "ডিম") ──
// (written NFKC like the folded text: য় is য + nukta)
const BN_SUFFIXES = ['গুলোকে', 'গুলিকে', 'গুলোর', 'গুলির', 'গুলো', 'গুলি', 'খানা', 'খানি', 'টিকে', 'টাকে', 'টির', 'টার', 'টা', 'টি', 'দের', 'য়ের', 'য়ে', 'ের', 'কে', 'তে', 'র', 'ে', 'ও']
  .map((x) => x.normalize('NFKC'));
function bengaliForms(w) {
  const out = [];
  const add = adder(w, out);
  for (const s of BN_SUFFIXES) if (w.endsWith(s) && w.length - s.length >= 2) { add(w.slice(0, -s.length)); break; }
  return out;
}

// ── Latin script, the Romance languages and Indonesian: plural rules on top of the English ones ──
function latinForms(w) {
  const out = [];
  const add = adder(w, out);
  if (/(oes|aes|aos)$/.test(w) && w.length > 5) add(`${w.slice(0, -3)}ao`);              // pt: limões -> limao, pães -> pao
  if (/ns$/.test(w) && w.length > 4) add(`${w.slice(0, -2)}m`);                          // pt: bens -> bem
  if (/ces$/.test(w) && w.length > 4) add(`${w.slice(0, -3)}z`);                         // es: peces -> pez
  if (/(eau|au|ou|eu)x$/.test(w) && w.length > 4) add(w.slice(0, -1));                   // fr: gâteaux -> gateau
  if (/(ais|eis|ois|uis)$/.test(w) && w.length > 4) add(`${w.slice(0, -2)}l`);           // pt: pastéis -> pastel
  if (/res$/.test(w) && w.length > 4) add(w.slice(0, -2));                               // es/pt: flores, colheres -> colher (the "s" rule gives "flore")
  if (/ones$/.test(w) && w.length > 5) add(w.slice(0, -2));                              // es: limones -> limon, melones
  return out;
}

const scriptOf = (w) => (RE.han.test(w) ? 'han' : RE.arabic.test(w) ? 'arabic' : RE.cyrillic.test(w) ? 'cyrillic'
  : RE.devanagari.test(w) ? 'devanagari' : RE.bengali.test(w) ? 'bengali' : /^[a-z]+$/.test(w) ? 'latin' : null);

function formsOf(w) {
  switch (scriptOf(w)) {
    case 'arabic': return arabicForms(w);
    case 'cyrillic': return russianForms(w);
    case 'devanagari': return hindiForms(w);
    case 'bengali': return bengaliForms(w);
    case 'latin': return latinForms(w);
    default: return [];
  }
}

module.exports = { formsOf, scriptOf, russianStem, stripArabicArticle, arabicForms, hindiForms, bengaliForms, latinForms, RE };
