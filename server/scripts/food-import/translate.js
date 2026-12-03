// Development-time translation of foreign food names to Hebrew (task 6). No service, no AI at runtime: a
// glossary kept in this repository (glossary/*.json, written and reviewed by hand) and a few fixed rules.
//
// How a name is translated (USDA, CNF, CoFID, AFCD and BLS names are all "Item, detail, detail" lists):
// 1. the name is split at commas; each segment is translated on its own and the segments keep their order
//    (the Ministry of Health's own Hebrew names have the same shape: "בשר בקר, טחון, מבושל");
// 2. a segment found whole in glossary/segments.json is taken from there; otherwise glossary/phrases.json
//    replaces known multi-word phrases, and the rest goes word by word through glossary/words-*.json;
// 3. inside a segment, words are cut into chunks at function words (with, without, in, and, ...); in each chunk
//    the order is reversed, because English puts the head noun last and Hebrew first ("chocolate chip cookies"
//    -> "עוגיות שבבי שוקולד"); a number stays in front of the word it counts ("85% lean" -> "85% רזה");
//    a glossary value starting with ">" is a post-modifier and stays at the end of its chunk ("lean only");
// 4. a word that is not in the glossary makes the whole name untranslatable: translate() returns null, and the
//    word is reported (missingWords) so the glossary can grow. Nothing is guessed.
// ALL-CAPS tokens (brands such as KELLOGG'S) and the words in glossary/brands.json stay in Latin letters.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'glossary');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).sort() : [];
const WORDS = Object.assign({}, ...files.filter((f) => /^words-.*\.json$/.test(f)).map(readJson));
const PHRASES = Object.assign({}, ...files.filter((f) => /^phrases.*\.json$/.test(f)).map(readJson));
const SEGMENTS = files.includes('segments.json') ? readJson('segments.json') : {};
const BRANDS = new Set(files.includes('brands.json') ? readJson('brands.json') : []);

// Function words. `attach`: written as a prefix of the next Hebrew word (ב+מים -> במים).
const FN = {
  with: { he: 'עם' }, without: { he: 'ללא' }, no: { he: 'ללא' }, and: { he: 'ו', attach: true }, or: { he: 'או' },
  in: { he: 'ב', attach: true }, to: { he: 'ל', attach: true }, from: { he: 'מ', attach: true }, on: { he: 'על' },
  for: { he: 'ל', attach: true }, by: { he: 'לפי' }, than: { he: 'מ', attach: true }, as: { he: 'כ', attach: true },
  not: { he: 'לא' }, of: { he: '' }, a: { he: '' }, an: { he: '' }, the: { he: '' }, at: { he: 'ב', attach: true },
  madefrom: { he: 'העשוי מ', attach: true }, madewith: { he: 'העשוי עם' },
  per: { he: 'ל', attach: true }, plus: { he: 'ועוד' }, but: { he: 'אבל' }, into: { he: 'ל', attach: true }, over: { he: 'מעל' },
};
// Cooking / processing words: always last in their chunk, in the order written ("fried chicken", "bologna canned",
// "chicken, fried" all read "... מטוגן" after the noun).
const POST = new Set(['raw', 'cooked', 'fried', 'boiled', 'canned', 'frozen', 'dried', 'roasted', 'baked', 'braised', 'grilled', 'stewed',
  'steamed', 'smoked', 'sliced', 'salted', 'broiled', 'pickled', 'ground', 'chopped', 'minced', 'peeled', 'drained', 'uncooked', 'poached',
  'toasted', 'mashed', 'scrambled', 'cured', 'sprouted', 'whipped', 'strained', 'shredded', 'grated', 'diced', 'dehydrated', 'refrigerated',
  'simmered', 'marinated', 'deep-frozen', 'dried-frozen', 'sweetened', 'unsweetened', 'flavoured', 'flavored', 'filled', 'unfilled',
  'glazed', 'covered', 'coated', 'seasoned', 'stuffed', 'fortified', 'enriched', 'bleached', 'unbleached', 'sulphured', 'sulfured',
  'iced', 'frosted', 'pasteurized', 'pasteurised', 'cubed', 'crushed', 'pitted', 'seeded', 'unpeeled', 'heated', 'thickened', 'diluted',
  'undiluted', 'blanched', 'unblanched', 'parboiled', 'refried', 'barbecued', 'casseroled', 'sauteed', 'floured', 'battered', 'candied',
  'made', 'added', 'skimmed', 'reduced-fat', 'low-fat', 'fat-free', 'sugar-free', 'low-sodium', 'reduced-sodium', 'salt-free', 'gluten-free',
  'egg-free', 'lactose-free', 'non-fat', 'nonfat', 'unsalted', 'low-calorie', 'ready-to-eat', 'ready-to-serve', 'ready-to-drink',
  'ready-to-heat', 'ready-to-feed', 'ready-to-bake', 'prepared', 'instant', 'unprepared', 'breaded', 'pan-fried', 'deep-fried', 'stir-fried', 'microwaved', 'reheated', 'rinsed', 'pre-cooked', 'cooled']);
// Hyphenated adjective + noun that keeps its order in Hebrew ("low-sodium" -> "דל נתרן").
const KEEP_ORDER = new Set(['low', 'high', 'reduced', 'light', 'semi', 'multi', 'pre', 'self', 'non', 'extra']);
const TOK = /[A-Za-z]+(?:['’\-][A-Za-z]+)*|\d+(?:[.,/]\d+)*%?|[()&/<>]/g;
const isNum = (t) => /^\d/.test(t);
const isHeb = (s) => /^[֐-׿]/.test(s);

function phraseReplace(seg) {
  let s = seg;
  const keys = Object.keys(PHRASES).sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const holes = [];
  for (const k of keys) {
    const re = new RegExp(`(^|[^a-z0-9'-])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9'-])`, 'g');
    s = s.replace(re, (m, pre) => { holes.push(PHRASES[k]); return `${pre}\u0001${holes.length - 1}\u0001`; });
  }
  return { s, holes };
}

// Translates one comma-free segment (original-case text). Returns { he, missing: [] }.
function segment(text) {
  const key = text.toLowerCase().trim();
  if (Object.prototype.hasOwnProperty.call(SEGMENTS, key)) return { he: SEGMENTS[key], missing: [] };
  // A segment written entirely in capitals is a brand or product name (KELLOGG'S, HOT POCKETS): keep it as written.
  if (/[A-Z]{3}/.test(text) && text === text.toUpperCase() && !/\d{3}/.test(text)) return { he: text.trim(), missing: [] };
  const origTokens = new Map();
  for (const m of text.match(TOK) || []) origTokens.set(m.toLowerCase(), m);
  // Two or more ALL-CAPS words in a row are a brand ("PIZZA HUT", "KRAFT MIRACLE WHIP"): kept whole, in Latin letters.
  const capsRuns = [];
  const work = text.replace(/\b[A-Z][A-Z'’&.-]+(?:\s+[A-Z][A-Z'’&.-]+)+\b/g, (m) => { capsRuns.push(m); return ` zzbrand${String.fromCharCode(96 + capsRuns.length)} `; });
  const { s, holes } = phraseReplace(work.toLowerCase().trim().replace(/\band\/or\b/g, 'or').replace(/\bmade (from|with)\b/g, 'made$1')
    .replace(/\bcream of ([a-z ]+?) soup\b/g, '$1 cream soup')); // "cream of X soup" -> "מרק שמנת X"
  const parts = s.split('\u0001');
  const items = []; // { kind: 'w'|'fn'|'num'|'ph', he }
  const missing = [];
  const word = (tok) => {
    const t = tok.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(WORDS, t)) return WORDS[t];
    const mb = /^zzbrand([a-z])$/.exec(t);
    if (mb && capsRuns[mb[1].charCodeAt(0) - 97]) return capsRuns[mb[1].charCodeAt(0) - 97];
    const o = origTokens.get(t) || tok;
    if (BRANDS.has(t) || (o.length >= 3 && o === o.toUpperCase() && /[A-Z]/.test(o))) return o;
    if (t.includes('-')) { // pan-fried -> parts
      const sub = t.split('-').map((x) => (Object.prototype.hasOwnProperty.call(WORDS, x) ? WORDS[x] : null));
      if (sub.every((x) => x !== null)) return (KEEP_ORDER.has(t.split('-')[0]) ? sub : sub.reverse()).join(' ');
    }
    if (/^\d+$/.test(t) === false && t.endsWith("'s") && Object.prototype.hasOwnProperty.call(WORDS, t.slice(0, -2))) return WORDS[t.slice(0, -2)];
    missing.push(t);
    return null;
  };
  parts.forEach((p, i) => {
    if (i % 2 === 1) { items.push({ kind: 'ph', he: holes[Number(p)] }); return; }
    for (const tok of p.match(TOK) || []) {
      if (tok === '(' || tok === ')') { items.push({ kind: 'par', he: tok }); continue; }
      if (tok === '/') { items.push({ kind: 'par', he: '/' }); continue; }
      if (tok === '&') { items.push({ kind: 'fn', he: 'ו', attach: true }); continue; }
      if (tok === '<' || tok === '>') { missing.push(tok); continue; } // "< 90%" would lose its meaning: left untranslated
      if (isNum(tok)) { items.push({ kind: 'num', he: tok }); continue; }
      const f = FN[tok.toLowerCase()];
      if (f) { items.push({ kind: 'fn', he: f.he, attach: !!f.attach }); continue; }
      const he = word(tok);
      if (he !== null) items.push({ kind: 'w', he: POST.has(tok.toLowerCase()) && !he.startsWith('>') ? `>${he}` : he });
    }
  });
  if (missing.length) return { he: null, missing };
  // chunks: split at function words and parentheses
  const out = [];
  let chunk = [];
  let pendingAttach = '';
  const flush = () => {
    if (!chunk.length) return;
    // bind numbers to the following content unit
    const units = [];
    for (let i = 0; i < chunk.length; i += 1) {
      if (chunk[i].kind === 'num' && chunk[i + 1] && chunk[i + 1].kind !== 'num') { units.push({ he: `${chunk[i].he} ${chunk[i + 1].he}`, post: false }); i += 1; } else units.push({ he: chunk[i].he, post: false });
    }
    const body = units.filter((u) => !u.he.startsWith('>') && !u.he.startsWith('<')).reverse();
    const post = units.filter((u) => u.he.startsWith('>')).map((u) => u.he.slice(1));
    const first = units.filter((u) => u.he.startsWith('<')).map((u) => u.he.slice(1)); // "all flavours" -> "כל טעמים"
    let txt = [...first, ...body.map((u) => u.he), ...post].join(' ').trim();
    if (pendingAttach) { txt = pendingAttach + (isHeb(txt) ? '' : '-') + txt; pendingAttach = ''; }
    if (txt) out.push(txt);
    chunk = [];
  };
  for (const it of items) {
    if (it.kind === 'fn') { flush(); if (it.attach) pendingAttach = it.he; else if (it.he) out.push(it.he); continue; }
    if (it.kind === 'par') { flush(); out.push(it.he); continue; }
    if (it.kind === 'ph') { chunk.push({ kind: 'w', he: it.he }); continue; }
    chunk.push(it);
  }
  flush();
  if (pendingAttach) return { he: null, missing: [`(dangling "${pendingAttach}")`] };
  const he = out.join(' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+/g, ' ').trim();
  return { he, missing: [] };
}

// Splits at commas and semicolons that are not inside parentheses ("Fruit cocktail (peach, pear)" stays whole).
function splitOutsideParens(text) {
  const out = []; let depth = 0; let cur = '';
  for (const ch of text) {
    if (ch === '(') depth += 1; else if (ch === ')') depth = Math.max(0, depth - 1);
    if ((ch === ',' || ch === ';') && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

// Returns { he: string|null, missing: string[] } for a whole English name.
function translateDetailed(name) {
  const segs = splitOutsideParens(String(name).replace(/\s+%/g, '%'));
  const out = []; const missing = [];
  for (const s of segs) {
    const r = segment(s);
    if (r.he === null) missing.push(...r.missing); else if (r.he) out.push(r.he);
  }
  if (missing.length || !out.length) return { he: null, missing };
  return { he: out.join(', '), missing: [] };
}
const translate = (name) => translateDetailed(name).he;

module.exports = { translate, translateDetailed, segment, WORDS, PHRASES, SEGMENTS };
