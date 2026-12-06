// Runs the free-text corpus (utils/foodText.corpus.json, task 9) through the engine and says, per sentence,
// what is wrong. Used by utils/foodText.corpus.test.js and by scripts/food-corpus-report.js.
const corpus = require('./foodText.corpus.json');
const { normalizeText } = require('./foodText');
const { NAME_LANGS } = require('../data/foods/langs');

// The ten translated languages each have a corpus of their own (task 2h): utils/foodText.corpus.<lang>.json, the
// same 66 cases in every language (the concept list is the same, the sentences are written in the language).
const LANG_CORPORA = {};
for (const lang of NAME_LANGS) {
  try { LANG_CORPORA[lang] = require(`./foodText.corpus.${lang}.json`); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
}

const near = (g, want) => (Array.isArray(want) ? g >= want[0] - 0.05 && g <= want[1] + 0.05 : Math.abs(g - want) <= 1);

// -> [{ t, c, known, problems: [string] }]
function runCorpus(parse, which = corpus) {
  return which.sentences.map((s) => {
    const r = parse(s.t);
    const problems = [];
    const got = r.foods.map((f) => ({ id: f.entry.id, grams: f.grams, assumed: f.quantityAssumed, basis: f.basis, fuzzy: f.fuzzy }));
    const left = [...got];
    for (const [id, want, flags = ''] of s.f) {
      const k = left.findIndex((g) => g.id === id);
      if (k < 0) { problems.push(`missing ${id}`); continue; }
      const g = left.splice(k, 1)[0];
      if (!near(g.grams, want)) problems.push(`${id}: ${g.grams} g, expected ${Array.isArray(want) ? want.join('-') : want}`);
      if (flags.includes('a') && !g.assumed) problems.push(`${id}: should be marked assumed`);
      if (flags.includes('n') && g.assumed) problems.push(`${id}: marked assumed, but the amount was written`);
      if (flags.includes('z') && !g.fuzzy) problems.push(`${id}: should be marked as a spelling correction`);
      if (!flags.includes('z') && g.fuzzy) problems.push(`${id}: found by spelling correction, not expected`);
      if (flags.includes('i') && g.basis !== 'grams-implied') problems.push(`${id}: basis ${g.basis}, expected grams-implied`);
    }
    for (const g of left) problems.push(`extra ${g.id} (${g.grams} g)`);
    for (const w0 of s.w || []) { const w = normalizeText(w0); if (!(r.without || []).some((x) => x === w || x.endsWith(w) || w.endsWith(x))) problems.push(`"${w0}" not reported as without`); }
    if (s.u) { const extra = (r.unmatched || []).filter((w) => !s.u.includes(w)); if (extra.length) problems.push(`not understood: ${extra.join(', ')}`); }
    return { t: s.t, c: s.c, known: s.known || null, problems };
  });
}

module.exports = { runCorpus, corpus, LANG_CORPORA };
