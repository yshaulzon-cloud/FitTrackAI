// Which legal text the modal shows (lib/legalChoice.mjs, task 2ט): Hebrew and English as the owner wrote them, a draft
// translation only behind a notice until the owner approves it. Run: cd client && node --test src/lib/legalChoice.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chooseLegal, isLegalLang, LEGAL_LANGS } from './legalChoice.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'legal');
const read = (l) => JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), 'utf8'));
const he = read('he');
const en = read('en');
const es = read('es');
const ar = read('ar');
const choose = (o) => chooseLegal({ he, en, ...o });

test('Hebrew and English: the owner’s own text, no notice, no toggle', () => {
  const h = choose({ doc: 'privacy', lang: 'he' });
  assert.equal(h.mode, 'he'); assert.equal(h.dir, 'rtl'); assert.equal(h.data.title, he.privacy.title); assert.equal(h.notice, null); assert.equal(h.toggle, null);
  const e = choose({ doc: 'terms', lang: 'en' });
  assert.equal(e.mode, 'en'); assert.equal(e.dir, 'ltr'); assert.equal(e.data.title, 'Terms of Service'); assert.equal(e.notice, null);
});

test('a translated language that is still a draft opens with the English text and a notice in its own language', () => {
  const c = choose({ doc: 'privacy', lang: 'es', translation: es });
  assert.equal(es.status, 'draft');
  assert.equal(c.mode, 'english-binding');
  assert.equal(c.data.title, 'Privacy Policy');
  assert.equal(c.dir, 'ltr');
  assert.equal(c.notice, es.ui.notice);
  assert.equal(c.toggle, 'showDraft');
  assert.equal(c.toggleLabel, es.ui.showDraft);
});

test('the draft translation is shown on request, marked as a draft, with a way back to the English text', () => {
  const c = choose({ doc: 'terms', lang: 'es', translation: es, showDraft: true });
  assert.equal(c.mode, 'draft');
  assert.equal(c.data.title, es.terms.title);
  assert.equal(c.notice, es.ui.banner);
  assert.equal(c.toggle, 'showEnglish');
  assert.equal(c.toggleLabel, es.ui.showEnglish);
  assert.equal(c.dir, 'ltr');
  // the summary box is headed in the language of the text that is shown
  assert.equal(c.tldrLabel, es.ui.tldrLabel);
  assert.equal(choose({ doc: 'terms', lang: 'es', translation: es }).tldrLabel, null);
  // Arabic and Urdu drafts are right-to-left; their English text is not
  const a = choose({ doc: 'privacy', lang: 'ar', translation: ar, showDraft: true });
  assert.equal(a.dir, 'rtl');
  assert.equal(choose({ doc: 'privacy', lang: 'ar', translation: ar }).dir, 'ltr');
});

test('an approved translation is shown as it is, without a notice', () => {
  const approved = { ...es, status: 'approved' };
  const c = choose({ doc: 'privacy', lang: 'es', translation: approved });
  assert.equal(c.mode, 'approved');
  assert.equal(c.data.title, es.privacy.title);
  assert.equal(c.notice, null);
  assert.equal(c.toggle, null);
});

test('no translation file yet, a chunk that failed to load, an English variant or an unknown language: English', () => {
  for (const lang of ['es', 'zh']) { const c = choose({ doc: 'privacy', lang, translation: null }); assert.equal(c.mode, 'en'); assert.equal(c.data.title, 'Privacy Policy'); assert.equal(c.notice, null); }
  for (const lang of ['en-GB', 'de', 'xx', undefined]) { const c = choose({ doc: 'terms', lang }); assert.equal(c.mode, 'en'); assert.equal(c.data.title, 'Terms of Service'); }
  // a translation object that lacks the document asked for
  assert.equal(choose({ doc: 'terms', lang: 'es', translation: { status: 'draft', ui: {}, privacy: es.privacy } }).mode, 'en');
});

test('the ten languages are exactly the ones the app has catalogs for', () => {
  assert.deepEqual([...LEGAL_LANGS].sort(), ['ar', 'bn', 'es', 'fr', 'hi', 'id', 'pt', 'ru', 'ur', 'zh']);
  assert.ok(isLegalLang('ur') && !isLegalLang('he') && !isLegalLang('en') && !isLegalLang('en-GB'));
});
