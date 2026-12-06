// How the four English variants differ in the words and spelling of the text itself (dates and units are separate:
// lib/format.mjs, lib/units.mjs). src/locales/en.json is the one English source; en-US / en-GB / en-AU / en-001 hold only
// the keys whose text changes for that variant, GENERATED from en.json by scripts/i18n-variants.mjs with the table below
// (so an English text is written once, and a stale override file fails lib/i18nStructure.test.mjs).
//
//   en-US   American spelling and words (color, fiber, eggplant, french fries).
//   en-GB   British (colour, fibre, aubergine, chips, programme).
//   en-AU   British spelling, but "program", and Australian words (zucchini, coriander, rocket, prawn, lollies, mince).
//   en      International English (en-001): British conventions; units metric, dates day-first.
// The base text may contain either form; every variant rewrites toward its own.

// [id, { us, gb, au? }] — one group per word family; `au` defaults to `gb`.
const GROUPS = [];
const add = (id, forms) => GROUPS.push({ id, forms });

// -or / -our
for (const stem of ['color', 'flavor', 'favor', 'behavior', 'neighbor', 'honor', 'humor', 'labor', 'harbor', 'rumor', 'endeavor']) {
  const gbStem = stem.replace(/or$/, 'our');
  for (const suffix of ['', 's', 'ed', 'ing', 'ite', 'ites', 'ful', 'less']) add(`${stem}${suffix}`, { us: `${stem}${suffix}`, gb: `${gbStem}${suffix}` });
}
// -er / -re
for (const stem of ['center', 'fiber', 'meter', 'liter']) {
  const gbStem = stem.replace(/er$/, 're');
  for (const suffix of ['', 's']) add(`${stem}${suffix}`, { us: `${stem}${suffix}`, gb: `${gbStem}${suffix}` });
}
// -ize / -ise (the Oxford -ize is rare in British text: the shop-window British form is -ise)
for (const stem of ['optimiz', 'personaliz', 'organiz', 'customiz', 'recogniz', 'summariz', 'maximiz', 'minimiz', 'realiz', 'prioritiz', 'normaliz', 'stabiliz', 'visualiz', 'authoriz', 'synchroniz', 'categoriz', 'emphasiz', 'finaliz', 'specializ', 'utiliz', 'analyz']) {
  const gbStem = stem.replace(/z$/, 's');
  for (const suffix of ['e', 'es', 'ed', 'ing', 'ation', 'ations', 'er', 'ers']) add(`${stem}${suffix}`, { us: `${stem}${suffix}`, gb: `${gbStem}${suffix}` });
}
// a doubled l in British spelling
for (const stem of ['cancel', 'travel', 'label', 'model']) {
  for (const suffix of ['ed', 'ing', 'er', 'ers']) add(`${stem}${suffix}`, { us: `${stem}${suffix}`, gb: `${stem}l${suffix}` });
}
add('gray', { us: 'gray', gb: 'grey' });
add('license', { us: 'license', gb: 'licence' });
add('defense', { us: 'defense', gb: 'defence' });
add('offense', { us: 'offense', gb: 'offence' });
add('catalog', { us: 'catalog', gb: 'catalogue' });
add('program', { us: 'program', gb: 'programme', au: 'program' });
// everyday words, mostly food
add('eggplant', { us: 'eggplant', gb: 'aubergine', au: 'eggplant' });
add('zucchini', { us: 'zucchini', gb: 'courgette', au: 'zucchini' });
add('cilantro', { us: 'cilantro', gb: 'coriander' });
add('arugula', { us: 'arugula', gb: 'rocket' });
add('shrimp', { us: 'shrimp', gb: 'prawn' });
add('ground beef', { us: 'ground beef', gb: 'mince' });
add('candy', { us: 'candy', gb: 'sweets', au: 'lollies' });
add('french fries', { us: 'french fries', gb: 'chips' });
add('takeout', { us: 'takeout', gb: 'takeaway' });
add('cookie', { us: 'cookie', gb: 'biscuit' });

export const EN_VARIANTS = ['en-US', 'en-GB', 'en-AU', 'en-001'];
const FORM_OF = { 'en-US': 'us', 'en-GB': 'gb', 'en-AU': 'au', 'en-001': 'gb' };

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const caseLike = (from, to) => {
  if (from.length > 1 && from === from.toUpperCase()) return to.toUpperCase();
  if (from[0] === from[0].toUpperCase() && from[0] !== from[0].toLowerCase()) return to[0].toUpperCase() + to.slice(1);
  return to;
};

// → one function per variant: text → the text in that variant's words and spelling
const compiled = new Map();
function rulesFor(variant) {
  if (compiled.has(variant)) return compiled.get(variant);
  const want = FORM_OF[variant];
  const rules = [];
  for (const { forms } of GROUPS) {
    const target = forms[want] ?? forms.gb;
    const others = [...new Set(Object.values(forms))].filter((f) => f !== target);
    for (const other of others) rules.push({ re: new RegExp(`\\b${escapeRe(other)}(?=\\b)`, 'gi'), to: target });
  }
  compiled.set(variant, rules);
  return rules;
}

export function adaptEnglish(text, variant) {
  if (typeof text !== 'string' || !FORM_OF[variant]) return text;
  let out = text;
  for (const { re, to } of rulesFor(variant)) out = out.replace(re, (m) => caseLike(m, to));
  return out;
}

// The override catalog of a variant: only the keys whose text changes. Plural entries are adapted form by form.
export function buildOverrides(enCatalog, variant) {
  const out = {};
  for (const key of Object.keys(enCatalog).sort()) {
    const v = enCatalog[key];
    if (typeof v === 'string') {
      const next = adaptEnglish(v, variant);
      if (next !== v) out[key] = next;
    } else if (v && typeof v === 'object') {
      const next = Object.fromEntries(Object.entries(v).map(([k, s]) => [k, adaptEnglish(s, variant)]));
      if (JSON.stringify(next) !== JSON.stringify(v)) out[key] = next;
    }
  }
  return out;
}

// exposed for the tests
export const _groups = GROUPS;
