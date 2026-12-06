// Static HTML drafts of the translated legal texts (task 2ט, docs/legal-i18n.md).
//
//   node scripts/build-legal-drafts.mjs          write ../docs/legal-drafts/<lang>/{privacy,terms,delete-account}.html
//   node scripts/build-legal-drafts.mjs --check  write nothing, exit 1 when a file is missing or out of date
//
// Source: src/legal/<lang>.json (the same file the app's modal reads). The pages are DRAFTS for the owner and a human
// reviewer to read: they live under docs/, never under client/public (that folder goes to the web host with `dist`), they
// carry the "draft pending legal and human review" banner while the file's status is "draft", and nothing here is
// published by any script. System fonts only: no Google Fonts request.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const legalDir = resolve(here, '../src/legal');
const outDir = resolve(here, '../../docs/legal-drafts');
const check = process.argv.includes('--check');

const LANGS = ['zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id'];
const RTL = new Set(['ar', 'ur']);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// text that may carry <strong> and <code> (the deletion steps): everything else is escaped
const rich = (s) => String(s).split(/(<\/?(?:strong|code)>)/).map((part, i) => (i % 2 ? part : esc(part))).join('');

const CSS = `
  :root { --bg:#0a0e1a; --surface:#121826; --border:#243044; --t1:#f1f5f9; --t2:#cbd5e1; --t3:#94a3b8; --accent:#2dd4bf; --danger:#ef4444; --warn:#f59e0b; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--t2); font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Noto Sans Arabic', 'Noto Sans Devanagari', 'Noto Sans Bengali', 'Noto Sans SC', sans-serif; line-height:1.7; font-size:16px; }
  .wrap { max-width:760px; margin:0 auto; padding:40px 22px 80px; }
  .brand { font-size:28px; font-weight:800; letter-spacing:-0.02em; color:var(--t1); }
  h1 { font-size:24px; margin:18px 0 4px; color:var(--t1); }
  .updated { font-size:13px; color:var(--t3); }
  .draft { margin:20px 0; padding:14px 16px; border-radius:10px; background:rgba(245,158,11,.10); border:1px solid rgba(245,158,11,.35); color:var(--t1); font-size:14px; }
  .box { padding:16px 18px; margin:22px 0; border-radius:12px; background:rgba(45,212,191,.08); border:1px solid rgba(45,212,191,.22); color:var(--t1); }
  .box b { display:block; font-size:12px; letter-spacing:.14em; text-transform:uppercase; color:var(--accent); margin-bottom:8px; }
  .box ul { margin:0; padding-inline-start:20px; }
  h2 { font-size:18px; color:var(--t1); margin:30px 0 8px; }
  p { margin:0 0 10px; }
  ul, ol { padding-inline-start:22px; margin:6px 0 0; }
  li { margin-bottom:6px; }
  ol li { color:var(--t1); margin-bottom:10px; }
  code { background:rgba(239,68,68,.12); color:var(--danger); padding:2px 8px; border-radius:6px; font-weight:700; letter-spacing:.05em; }
  footer { margin-top:48px; padding-top:20px; border-top:1px solid var(--border); font-size:13px; color:var(--t3); }
`;

function page(t, kind) {
  const lang = t.lang;
  const dir = RTL.has(lang) ? 'rtl' : 'ltr';
  const doc = t[kind];
  const draft = t.status !== 'approved';
  const tldr = doc.tldr && doc.tldr.length
    ? `<aside class="box"><b>${esc(t.ui.tldrLabel)}</b><ul>${doc.tldr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></aside>` : '';
  const intro = doc.intro ? `<div class="box">${rich(doc.intro)}</div>` : '';
  const body = doc.sections.map((s) => {
    const parts = [`<h2>${rich(s.h)}</h2>`];
    for (const p of s.p || []) parts.push(`<p>${rich(p)}</p>`);
    if (s.steps) parts.push(`<ol>${s.steps.map((x) => `<li>${rich(x)}</li>`).join('')}</ol>`);
    if (s.list) parts.push(`<ul>${s.list.map((x) => `<li>${rich(x)}</li>`).join('')}</ul>`);
    return `<section>${parts.join('')}</section>`;
  }).join('\n');
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex, nofollow" />
<title>Areto · ${esc(doc.title)}${draft ? ' (draft)' : ''}</title>
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<div class="brand">Areto</div>
<h1>${esc(doc.title)}</h1>
<div class="updated">${esc(doc.updated)}</div>
${draft ? `<div class="draft" role="note">${esc(t.ui.banner)}<br /><small dir="ltr" style="display:block;margin-top:6px;color:var(--t3)">Draft translation pending legal and human review. The English text is the binding one. Not published.</small></div>` : ''}
${tldr}${intro}
${body}
<footer>${esc(t.ui.footer)}</footer>
</div>
</body>
</html>
`;
}

const FILES = { privacy: 'privacy.html', terms: 'terms.html', deleteAccount: 'delete-account.html' };
let stale = 0;
let written = 0;
for (const lang of LANGS) {
  const t = JSON.parse(readFileSync(join(legalDir, `${lang}.json`), 'utf8'));
  for (const [kind, file] of Object.entries(FILES)) {
    const target = join(outDir, lang, file);
    const html = page(t, kind);
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
    if (current === html) continue;
    if (check) { stale++; console.error(`out of date: docs/legal-drafts/${lang}/${file}`); continue; }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html);
    written++;
  }
}
if (check) {
  if (stale) { console.error(`${stale} file(s) out of date: run node scripts/build-legal-drafts.mjs`); process.exit(1); }
  console.log('legal drafts: up to date');
} else {
  console.log(`legal drafts: ${written} file(s) written to docs/legal-drafts/ (${LANGS.length} languages x 3 pages)`);
}
