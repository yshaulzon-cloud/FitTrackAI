// The ten translated legal drafts and store listings (task 2ט, docs/legal-i18n.md): same structure and same facts as the English
// source, in the language's script, never marked approved or reviewed by themselves.
// Run: cd client && node --test src/lib/legalDrafts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { LEGAL_LANGS } from './legalChoice.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const legalDir = path.join(here, '..', 'legal');
const storeDir = path.join(here, '..', '..', '..', 'docs', 'store-listing');
const read = (l) => JSON.parse(fs.readFileSync(path.join(legalDir, `${l}.json`), 'utf8'));
const en = read('en');

const SCRIPT = {
  es: /\p{Script=Latin}/u, fr: /\p{Script=Latin}/u, pt: /\p{Script=Latin}/u, id: /\p{Script=Latin}/u, ru: /\p{Script=Cyrillic}/u,
  ar: /\p{Script=Arabic}/u, ur: /\p{Script=Arabic}/u, zh: /\p{Script=Han}/u, hi: /\p{Script=Devanagari}/u, bn: /\p{Script=Bengali}/u,
};
const shape = (doc) => doc.sections.map((s) => [(s.p || []).length, (s.steps || []).length, (s.list || []).length].join('/'));
const texts = (doc) => [doc.title, doc.updated, ...(doc.tldr || []), ...(doc.intro ? [doc.intro] : []), ...doc.sections.flatMap((s) => [s.h, ...(s.p || []), ...(s.steps || []), ...(s.list || [])])];

test('the English source: 10 + 10 sections and a 5-section deletion page', () => {
  assert.equal(en.privacy.sections.length, 10);
  assert.equal(en.terms.sections.length, 10);
  assert.equal(en.deleteAccount.sections.length, 5);
});

for (const lang of LEGAL_LANGS) {
  test(`${lang}: same structure as the English text, the language's script, no Hebrew, still a draft`, () => {
    const t = read(lang);
    assert.equal(t.lang, lang);
    assert.ok(['draft', 'approved'].includes(t.status), `${lang}: status`);
    // "approved" is the owner's word only: it needs both reviews recorded in the file, and a draft claims neither
    if (t.status === 'draft') { assert.equal(t.translation.reviewed, false); assert.equal(t.translation.legalReview, false); }
    else { assert.equal(t.translation.reviewed, true); assert.equal(t.translation.legalReview, true); }
    for (const k of ['banner', 'notice', 'showDraft', 'showEnglish', 'tldrLabel', 'footer']) assert.ok(t.ui[k] && t.ui[k].length >= 3, `${lang}.ui.${k}`);
    for (const doc of ['privacy', 'terms', 'deleteAccount']) {
      assert.deepEqual(shape(t[doc]), shape(en[doc]), `${lang}.${doc}: sections differ from the English structure`);
      if (doc !== 'deleteAccount') assert.equal(t[doc].tldr.length, en[doc].tldr.length, `${lang}.${doc}: tldr`);
      for (const s of texts(t[doc])) {
        assert.ok(s && s.trim().length >= 2, `${lang}.${doc}: empty text`);
        assert.ok(!/[א-ת]/.test(s), `${lang}.${doc}: Hebrew in "${s.slice(0, 40)}"`);
      }
      assert.ok(SCRIPT[lang].test(texts(t[doc]).join(' ')), `${lang}.${doc}: not written in the language's script`);
    }
    for (const s of [t.ui.banner, t.ui.notice, t.ui.showDraft, t.ui.showEnglish, t.ui.tldrLabel]) assert.ok(SCRIPT[lang].test(s), `${lang}.ui: "${s}" not in the script`);
    // the notice says what it must: the English text is the binding one
    // both sides decomposed (NFD): the Devanagari "z" with a dot, é, й and the Arabic hamza can be written either way
    const english = new RegExp('English|Inglés|anglais|inglês|Inggris|английск|الإنجليز|英文|अंग्रेज|انگریزی|ইংরেজি'.normalize('NFD'), 'i');
    assert.ok(english.test(`${t.ui.banner} ${t.ui.notice}`.normalize('NFD')), `${lang}: the notice does not name English`);
  });

  test(`${lang}: the facts of the English policy and terms are all there`, () => {
    const t = read(lang);
    const priv = texts(t.privacy).join('\n');
    // a number may be written with the language's own digits (Bengali): 13 = ১৩, 30 = ৩০
    const num = (s) => (lang === 'bn' ? s.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : s);
    for (const name of ['MongoDB Atlas', 'Render', 'Wangus', 'Resend', 'Google Sign-In', 'Google Fonts', 'bcrypt', 'JWT', 'localStorage', 'bodysync11@gmail.com', num('13')]) assert.ok(priv.includes(name), `${lang}.privacy: "${name}" is missing`);
    const del = texts(t.deleteAccount).join('\n');
    for (const name of ['DELETE', 'bodysync11@gmail.com', num('30')]) assert.ok(del.includes(name), `${lang}.deleteAccount: "${name}" is missing`);
    const terms = texts(t.terms).join('\n');
    // plain text in the policy and the terms (they are rendered as text), only <strong> / <code> in the deletion steps
    assert.ok(!/[<>]/.test(priv + terms), `${lang}: markup in the policy or terms`);
    const tags = del.match(/<\/?[a-z]+>/gi) || [];
    assert.ok(tags.every((x) => /^<\/?(strong|code)>$/i.test(x)), `${lang}.deleteAccount: unexpected tags ${tags.join(' ')}`);
    assert.ok(/<code>DELETE<\/code>/.test(t.deleteAccount.sections[0].steps[3]), `${lang}: the DELETE confirmation step`);
  });

  test(`${lang}: the deletion steps name the buttons of the app in that language`, () => {
    const t = read(lang);
    const loc = JSON.parse(fs.readFileSync(path.join(here, '..', 'locales', `${lang}.json`), 'utf8'));
    const steps = t.deleteAccount.sections[0].steps.join(' ');
    const bare = (s) => s.replace(/[.?!؟。]+$/u, '');
    for (const key of ['dashboard.deleteAccount', 'dashboard.privacyData', 'dashboard.deleteForever']) assert.ok(steps.includes(bare(loc[key])), `${lang}: the app says "${loc[key]}" (${key}) and the steps do not`);
    assert.ok(steps.includes(bare(loc['t.settings'])), `${lang}: Settings`);
    const reset = t.deleteAccount.sections[2].p.join(' ');
    assert.ok(reset.includes(bare(loc['dashboard.resetAllData'])), `${lang}: "${loc['dashboard.resetAllData']}"`);
  });

  test(`${lang}: the store listing draft: title, short description up to 80, full description up to 4000`, () => {
    const md = fs.readFileSync(path.join(storeDir, `${lang}.md`), 'utf8');
    const blocks = [...md.matchAll(/```\r?\n([\s\S]*?)\r?\n```/g)].map((m) => m[1]);
    assert.equal(blocks.length, 3, `${lang}: expected title, short and full description blocks`);
    const [title, short, full] = blocks;
    assert.ok(title.length >= 2 && title.length <= 30, `${lang}: title ${title.length}`);
    assert.ok(short.length >= 20 && short.length <= 80, `${lang}: short description is ${short.length} chars`);
    // Chinese packs the same text into far fewer characters
    assert.ok(full.length >= (lang === 'zh' ? 250 : 400) && full.length <= 4000, `${lang}: full description is ${full.length} chars`);
    for (const s of blocks) { assert.ok(!/[א-ת]/.test(s), `${lang}: Hebrew in the listing`); }
    assert.ok(SCRIPT[lang].test(short) && SCRIPT[lang].test(full), `${lang}: script`);
    assert.ok(title.includes('Areto') && full.includes('Areto'));
    assert.ok(/draft|טיוטה/i.test(md.split('\n').slice(0, 8).join('\n')), `${lang}: the file must say it is a draft`);
    // the English listing says the same things: no AI, no ads claims are made
    assert.ok(!/\bAI\b|inteligencia artificial|intelligence artificielle|inteligência artificial|kecerdasan buatan|искусственн|الذكاء الاصطناعي|人工智能|कृत्रिम बुद्धिमत्ता|مصنوعی ذہانت|কৃত্রিম বুদ্ধিমত্তা/i.test(full), `${lang}: the listing mentions AI, the app has none`);
  });
}
