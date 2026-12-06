// Areto i18n QA (task 2י of the rating + 10 languages round): the eight screens of the app in every language and English
// variant, dark and light, at 360x740, with the automatic checks that a screenshot alone does not give:
// horizontal overflow, clipped text, the direction and language the page declares, and "tofu" (a character the page's fonts cannot
// draw, so the browser shows an empty box).
//
// Needs, all LOCAL (it refuses anything else):
//   1. the isolated API (in-memory MongoDB, no e-mail):  node server/scripts/local-isolated-server.mjs  (prints MONGO_URI ...)
//   2. the client dev server:                            cd client && npx vite   (http://localhost:5173)
//   3. MONGO_URI=<that uri> node i18n-qa.mjs [--only=es,ar,en-GB] [--themes=dark,light] [--out=docs/i18n-qa]
//      PW_CHANNEL=chrome (default) uses the installed Chrome, nothing is downloaded.
//
// Output: <out>/<variant>/<theme>/<NN-screen>.png, and <out>/results-<variant>.json (one per language, so several runs can share
// the folder). `node i18n-qa.mjs --report` reads those files and writes <out>/README.md.
//
// The eight screens: 01 onboarding, 02 today, 03 live workout, 04 nutrition (free text), 05 journey, 06 settings -> language and
// region, 07 privacy policy, 08 workout summary. Not covered here, because a desktop browser cannot show it: device fonts
// (Android), native right-to-left layout in the Capacitor shell, notifications.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const { chromium } = createRequire(import.meta.url)('playwright');
const serverRequire = createRequire(new URL('./server/package.json', import.meta.url));

const CLIENT = process.env.CLIENT || 'http://localhost:5173';
const API = process.env.API || 'http://localhost:3001';
for (const u of [CLIENT, API]) if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(u)) { console.error('refusing: not localhost ->', u); process.exit(2); }

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v === undefined ? true : v]; }));
const OUT = join(here, args.out || 'docs/i18n-qa');
const ALL = ['he', 'en-US', 'en-GB', 'en-AU', 'en', 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ur', 'id'];
const RTL = new Set(['he', 'ar', 'ur']);
const VARIANTS = args.only ? String(args.only).split(',') : ALL;
const THEMES = args.themes ? String(args.themes).split(',') : ['dark', 'light'];
const LOCALES = join(here, 'client/src/locales');

if (args.report) { writeReport(); process.exit(0); }

const MONGO = process.env.MONGO_URI;
if (!MONGO) { console.error('MONGO_URI is needed (the isolated server prints it)'); process.exit(2); }
const mongoose = serverRequire('mongoose');

// ── the catalog of a variant: the texts of the buttons the script has to click ───────────────────────────────────────
function catalog(variant) {
  const base = variant.split('-')[0];
  const main = JSON.parse(readFileSync(join(LOCALES, `${base}.json`), 'utf8'));
  const file = variant === 'en' ? 'en-001' : variant;
  const over = file !== base && existsSync(join(LOCALES, `${file}.json`)) ? JSON.parse(readFileSync(join(LOCALES, `${file}.json`), 'utf8')) : {};
  return { ...main, ...over };
}
const bare = (s) => String(s || '').replace(/^[›‹→←↓↑\s]+/, '').replace(/[.!?؟。]+$/, '').trim();

// ── API helpers ────────────────────────────────────────────────────────────────────────────────────────────────────────
let ipN = 1;
async function api(method, path, { token, body } = {}) {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.9.${(ipN >> 8) & 255}.${ipN++ & 255}`, ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* */ }
  return { status: r.status, json: j };
}
const PROFILE = { name: 'Test', age: 30, height: 172, weight: 74, gender: 'male', goal: 'cut', workoutsPerWeek: 4, experience: 'intermediate', equipment: ['dumbbells', 'barbell', 'machines'], timezone: 'Asia/Jerusalem', location: 'gym' };
async function newUser(tag) {
  const email = `i18n-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@areto.local`;
  const reg = await api('POST', '/auth/register', { body: { email, password: 'Preview123!' } });
  const token = reg.json?.token;
  if (!token) throw new Error('register failed: ' + reg.status);
  await api('POST', '/user/onboarding', { token, body: { ...PROFILE, name: 'Test' } });
  const prof = await api('GET', '/user/profile', { token });
  const u = prof.json?.user || prof.json || {};
  const id = String(u._id || u.id || reg.json?.user?.id);
  const Workout = serverRequire('./models/Workout');
  await Workout.create({ userId: id, date: new Date(Date.now() - 3 * 86400000), dayName: "יום א' - פלג גוף עליון", location: 'gym', durationMinutes: 45,
    exercises: [{ name: 'לחיצת חזה שטוח (Bench Press)', sets: 3, reps: '8-12', muscleGroup: 'חזה', mode: 'reps', setLog: [{ reps: 10, weight: 60, done: true }, { reps: 9, weight: 60, done: true }, { reps: 9, weight: 60, done: true }] },
      { name: 'חתירה במוט (Barbell Row)', sets: 3, reps: '8-12', muscleGroup: 'גב', mode: 'reps', setLog: [{ reps: 10, weight: 40, done: true }, { reps: 10, weight: 40, done: true }, { reps: 10, weight: 40, done: true }] }] });
  await api('POST', '/sleep/log', { token, body: { hours: 7.5, quality: 'ok' } });
  await api('POST', '/nutrition/log', { token, body: { description: '2 eggs and a slice of toast' } });
  return { email, token };
}

// ── browser helpers ────────────────────────────────────────────────────────────────────────────────────────────────────
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
let ctxN = 0;
async function open(variant, theme, token) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'en-US' });
  ctxN++; await ctx.setExtraHTTPHeaders({ 'X-Forwarded-For': `10.8.${(ctxN >> 8) & 255}.${ctxN & 255}` });
  await ctx.addInitScript(([t, l, th]) => { try { if (t) localStorage.setItem('token', t); localStorage.setItem('lang', l); localStorage.setItem('lang.final', '1'); localStorage.setItem('theme', th); localStorage.setItem('areto:home-intro-seen', '1'); localStorage.setItem('areto:intro-seen', '1'); } catch { /* */ } }, [token, variant, theme]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.__errs = [];
  page.on('pageerror', (e) => page.__errs.push('PAGEERROR ' + e.message.slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|fonts\.g|gsi\/client|accounts\.google/.test(m.text())) page.__errs.push(m.text().slice(0, 160)); });
  return page;
}
const settle = (page, ms = 1400) => page.waitForTimeout(ms);
async function goto(page, path) {
  await page.goto(CLIENT + path, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => document.querySelector('.mobile-nav, .ob-btn, button') && !/^\s*$/.test(document.body.innerText), null, { timeout: 120000 }).catch(() => {});
  await settle(page, 2600);
}
const tab = async (page, i) => { await page.locator('.mobile-nav button, .mobile-nav a').nth(i).click(); await settle(page, 1800); };
const clickText = async (page, text, scope = 'button, a, [role=button]') => { await page.locator(scope).filter({ hasText: text }).first().click(); await settle(page, 1200); };

// what a screenshot cannot say: overflow, clipped text, declared direction, tofu
async function inspect(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = { dir: document.documentElement.dir || getComputedStyle(document.body).direction, lang: document.documentElement.lang, scrollBy: Math.max(0, document.documentElement.scrollWidth - vw), offenders: [], clipped: [], tofu: [], font: getComputedStyle(document.body).fontFamily.slice(0, 80) };
    const seen = new Set();
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      let p = el.parentElement, scroller = false;
      while (p && p !== document.body) { if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) { scroller = true; break; } p = p.parentElement; }
      if (!scroller && cs.position !== 'fixed' && (r.right > vw + 1 || r.left < -1)) out.offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 28)} ${Math.round(r.left)}..${Math.round(r.right)}`);
      if (el.children.length === 0 && el.textContent.trim() && el.scrollWidth > el.clientWidth + 2 && /(hidden|clip)/.test(cs.overflowX) && !/ellipsis/.test(cs.textOverflow) && el.clientWidth > 0) out.clipped.push(`${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 22)}"`);
    }
    out.offenders = [...new Set(out.offenders)].slice(0, 5);
    out.clipped = [...new Set(out.clipped)].slice(0, 5);
    // tofu: every non-ASCII character on the page is drawn with the page font and compared with the box the browser draws for a
    // code point no font has (U+10FFFF); the same pixels mean the character is missing from every font
    const family = getComputedStyle(document.body).fontFamily;
    const cv = document.createElement('canvas'); cv.width = 40; cv.height = 40;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.font = `28px ${family}`; cx.textBaseline = 'top';
    const pixels = (ch) => { cx.clearRect(0, 0, 40, 40); cx.fillText(ch, 4, 4); return cx.getImageData(0, 0, 40, 40).data.join(','); };
    const box = pixels('\u{10FFFF}');
    const chars = new Set(); for (const ch of document.body.innerText) { if (ch.codePointAt(0) > 0x2FF && !/\s/.test(ch) && !/[​-‏‪-‮⁦-⁩️]/.test(ch)) chars.add(ch); }
    for (const ch of chars) { if (pixels(ch) === box) out.tofu.push(`U+${ch.codePointAt(0).toString(16).toUpperCase()}`); if (out.tofu.length >= 6) break; }
    return out;
  });
}

const results = {};
async function shoot(page, variant, theme, name, rec) {
  const dir = join(OUT, variant, theme); mkdirSync(dir, { recursive: true });
  const info = await inspect(page).catch((e) => ({ error: String(e).slice(0, 100) }));
  await page.screenshot({ path: join(dir, `${name}.png`) });
  rec[name] = { ...info, errors: page.__errs.splice(0).slice(0, 3) };
  const flag = info.scrollBy > 1 || info.offenders?.length || info.clipped?.length || info.tofu?.length || rec[name].errors.length;
  console.log(`  ${flag ? '!' : '.'} ${variant}/${theme}/${name}${flag ? ` :: ${JSON.stringify({ x: info.scrollBy, off: info.offenders, clip: info.clipped, tofu: info.tofu, err: rec[name].errors })}`.slice(0, 260) : ''}`);
}

async function run(variant, theme) {
  const cat = catalog(variant);
  const rec = {};
  const miss = (name, e) => { rec[name] = { failed: String(e.message || e).split('\n')[0].slice(0, 160) }; console.log(`  X ${variant}/${theme}/${name} :: ${rec[name].failed}`); };

  // 01 onboarding: first question, nobody signed in
  { const page = await open(variant, theme, null);
    try { await goto(page, '/onboarding'); await shoot(page, variant, theme, '01-onboarding', rec); } catch (e) { miss('01-onboarding', e); }
    await page.context().close(); }

  const user = await newUser(`${variant}-${theme}`);
  const page = await open(variant, theme, user.token);
  try {
    // 02 today
    try { await goto(page, '/dashboard'); await page.waitForSelector('.mobile-nav'); await settle(page, 1500); await shoot(page, variant, theme, '02-today', rec); } catch (e) { miss('02-today', e); }

    // 03 live workout, then 08 summary (one real session: one set done, then finished early)
    try {
      await tab(page, 1);
      await page.getByRole('button', { name: bare(cat['workoutPlan.startWorkout']) }).first().click();
      await page.waitForSelector('.ws-live__primary'); await settle(page, 1500);
      await shoot(page, variant, theme, '03-workout-live', rec);
      await page.locator('.ws-live__primary').first().click(); await settle(page, 900);
      // a set done opens the rest sheet, which covers the button bar: skip the rest, then "finish early" can be pressed
      const skip = page.locator('.ws-rest .ws-chip--accent');
      if (await skip.count()) { await skip.first().click(); await settle(page, 800); }
      await page.locator('.ws-live__early:not([disabled])').first().click(); await settle(page, 1500);
      await page.waitForSelector('.ws-done', { timeout: 30000 }); await settle(page, 2200);
      await shoot(page, variant, theme, '08-workout-summary', rec);
      await page.locator('.ws-done button').last().click().catch(() => {}); await settle(page, 1500);
    } catch (e) { miss('03-workout-live', e); if (!rec['08-workout-summary']) miss('08-workout-summary', e); await goto(page, '/dashboard').catch(() => {}); }

    // 04 nutrition: free text
    try {
      await tab(page, 2);
      const box = page.locator('.quick-add__search input').first();
      await box.fill('2 eggs, a slice of toast and a coffee without sugar'); await settle(page, 500);
      await box.press('Enter');
      await settle(page, 3000);
      await shoot(page, variant, theme, '04-nutrition', rec);
    } catch (e) { miss('04-nutrition', e); }

    // 05 journey
    try { await tab(page, 3); await settle(page, 1500); await shoot(page, variant, theme, '05-journey', rec); } catch (e) { miss('05-journey', e); }

    // 06 settings -> language and region, 07 privacy policy
    try {
      await page.locator('.mobile-topbar button').last().click().catch(async () => { await page.locator('[class*=mobile-topbar] button').last().click(); });
      await settle(page, 1500);
      await clickText(page, bare(cat['dashboard.languageRegion']), '.st2-nav-item');
      await shoot(page, variant, theme, '06-settings-language', rec);
    } catch (e) { miss('06-settings-language', e); }
    try {
      await goto(page, '/dashboard');
      await page.locator('.mobile-topbar button').last().click(); await settle(page, 1500);
      await clickText(page, bare(cat['dashboard.privacyData']), '.st2-nav-item');
      await clickText(page, bare(cat['dashboard.privacyPolicy']), '.st2-link-btn');
      await page.waitForSelector('[role=dialog]'); await settle(page, 900);
      await shoot(page, variant, theme, '07-privacy', rec);
    } catch (e) { miss('07-privacy', e); }
  } finally { await page.context().close(); }
  return rec;
}

// ── main ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
await mongoose.connect(MONGO);
mkdirSync(OUT, { recursive: true });
for (const variant of VARIANTS) {
  console.log(`\n== ${variant}`);
  const rec = { variant, dir: RTL.has(variant) ? 'rtl' : 'ltr', themes: {} };
  for (const theme of THEMES) rec.themes[theme] = await run(variant, theme);
  writeFileSync(join(OUT, `results-${variant}.json`), JSON.stringify(rec, null, 2));
}
await browser.close();
await mongoose.disconnect();
console.log('\ndone');

// ── the report: one table from the results-*.json files ─────────────────────────────────────────────────────────────────
function writeReport() {
  const files = readdirSync(OUT).filter((f) => /^results-.+\.json$/.test(f));
  const rows = []; const issues = [];
  for (const f of files) {
    const r = JSON.parse(readFileSync(join(OUT, f), 'utf8'));
    let shots = 0; let flagged = 0; let missed = 0; const dirs = new Set(); const langs = new Set();
    for (const [theme, screens] of Object.entries(r.themes)) for (const [name, s] of Object.entries(screens)) {
      if (s.failed) { missed++; issues.push(`- **${r.variant}/${theme}/${name}**: not reached (${s.failed})`); continue; }
      shots++; if (s.dir) dirs.add(s.dir); if (s.lang) langs.add(s.lang);
      const bad = [];
      if (s.scrollBy > 1) bad.push(`page scrolls sideways by ${s.scrollBy}px`);
      if (s.offenders?.length) bad.push(`outside the screen: ${s.offenders.join('; ')}`);
      if (s.clipped?.length) bad.push(`clipped text: ${s.clipped.join('; ')}`);
      if (s.tofu?.length) bad.push(`characters no font draws: ${s.tofu.join(' ')}`);
      if (s.errors?.length) bad.push(`console errors: ${s.errors.join(' | ')}`);
      if (bad.length) { flagged++; issues.push(`- **${r.variant}/${theme}/${name}**: ${bad.join(' / ')}`); }
    }
    rows.push({ variant: r.variant, shots, flagged, missed, dir: [...dirs].join(','), lang: [...langs].join(','), expected: r.dir });
  }
  rows.sort((a, b) => ALL.indexOf(a.variant) - ALL.indexOf(b.variant));
  const md = [
    '# i18n QA: the eight screens in every language (task 2י)', '',
    `Generated by \`node i18n-qa.mjs --report\` from \`results-*.json\` (${new Date().toISOString().slice(0, 10)}). Browser: desktop Chrome, 360x740, dark and light, against the isolated local API.`, '',
    '**Not verified on a device:** fonts on Android (this is the fonts of a Windows PC), native right-to-left layout in the Capacitor shell, notifications. A person who reads each language has not looked at these screens yet.', '',
    '| language | declared direction | page lang | screenshots | with a finding | not reached |', '|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.variant} | ${r.dir}${r.dir === r.expected ? '' : ` (expected ${r.expected})`} | ${r.lang} | ${r.shots} | ${r.flagged} | ${r.missed} |`), '',
    '## Findings', '', issues.length ? issues.join('\n') : 'None from the automatic checks.', '',
    '## What the automatic checks cannot see: text still in English (or Hebrew) in the ten new languages', '',
    'Seen in the screenshots of es, ar and the others: the known leftovers of the helper functions that still hold literal he/en pairs (the allowance table in `client/src/lib/i18nStructure.test.mjs` caps them). None of it overflows, so the checks above do not flag it:', '',
    '- **Today:** the greeting ("Good evening, Test"), the weekday letters of the week strip (S M T W T F S), the tip card texts and the XP hint.',
    '- **Workouts:** exercise names and the line under them ("4 sets · 5-8 reps · 90s rest"), the first-time weight hint, the day names of the plan and the summary (Hebrew: they come from the server), the "first workout of this type" note.',
    '- **Nutrition:** the day-type note ("Training day · Today\'s target is about 6% above usual") and the "Added: ..." message after logging.',
    '- **Onboarding:** the three intro slides ("A plan built for you"), the equipment chips (Gym, Dumbbells...), the "4 workouts a week" hint and the plan preview ("Upper / lower split"). The sign-up consent line was English too and is fixed in this round.',
    '- **Splash:** the tagline "Nutrition · Training · Results".', '',
    'Also still English in the new languages: the food names that come back from `GET /nutrition/search` (the client does not send `lang` yet) and the menu texts (the client does not show the per-language `text`). A server deploy has to come before a client that sends `lang`.', '',
  ].join('\n');
  writeFileSync(join(OUT, 'README.md'), md);
  console.log(`report: ${rows.length} languages, ${issues.length} finding(s) -> ${join(OUT, 'README.md')}`);
}
