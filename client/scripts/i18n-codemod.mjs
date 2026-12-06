#!/usr/bin/env node
// i18n codemod: turns every `isHe ? 'עברית' : 'English'` pair (plain strings and template literals with ${…}) inside a React
// component into a catalog lookup, and moves both texts into src/locales/he.json + en.json.
//
//   node scripts/i18n-codemod.mjs            dry run: prints what would change, writes nothing
//   node scripts/i18n-codemod.mjs --write    rewrites the source files and the two catalogs
//   node scripts/i18n-codemod.mjs --report   also lists every `isHe ?` it left alone, with the reason
//
//   before:  <span>{isHe ? `נשארו ${n} ימים` : `${n} days left`}</span>
//   after:   <span>{tr('dashboard.nDaysLeft', { n })}</span>      he.json: "נשארו {n} ימים"   en.json: "{n} days left"
//
// What it does NOT touch (reported, for a person to do): an `isHe ?` in a module-level helper that is not a component (it has
// no `tr` in scope), a branch that is not a plain string / template (JSX, a variable, a nested ternary), and text that already
// contains a literal `{word}` brace pair. Safe to run again: pairs already in the catalogs are reused, converted code has no
// `isHe ?` left to match. It needs @babel/parser, which Vite's React plugin already installs; it never installs anything.
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(CLIENT, 'src');
const LOCALES = path.join(SRC, 'locales');
const require = createRequire(path.join(CLIENT, 'package.json'));
let parser; let traverse;
try {
  parser = require('@babel/parser');
  traverse = require('@babel/traverse').default;
} catch {
  console.error('@babel/parser and @babel/traverse are needed (they come with @vitejs/plugin-react). Run npm install in client/ on a normal drive.');
  process.exit(1);
}

const WRITE = process.argv.includes('--write');
const REPORT = process.argv.includes('--report');
const SKIP = [/\.test\.mjs$/, /context[\\/]LanguageContext\.jsx$/, /lib[\\/]locale(Data)?\.mjs$/, /lib[\\/]i18n(Catalogs)?\.(mjs|js)$/, /lib[\\/]units\.mjs$/];
const MAX_EXPR = 120; // a ${…} longer than this stays as it is (readability of the converted call)
const PLACEHOLDER = /\{[A-Za-z0-9_]+\}/;

// ── files and catalogs ────────────────────────────────────────────────────────────────────────────────────────
function listSources() {
  const out = [];
  (function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) { if (name !== 'locales') walk(p); continue; }
      if (/\.(jsx?|mjs)$/.test(name) && !SKIP.some((re) => re.test(p))) out.push(p);
    }
  })(SRC);
  return out.sort();
}
const readJson = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {});
const heCat = readJson(path.join(LOCALES, 'he.json'));
const enCat = readJson(path.join(LOCALES, 'en.json'));
const keyByPair = new Map(); // JSON([he, en]) → key, so the same two texts always share one key
for (const k of Object.keys(enCat)) if (typeof enCat[k] === 'string' && typeof heCat[k] === 'string') keyByPair.set(JSON.stringify([heCat[k], enCat[k]]), k);

// ── key names ───────────────────────────────────────────────────────────────────────────────────────────────
const moduleKey = (file) => {
  const base = path.basename(file).replace(/\.(jsx?|mjs)$/, '');
  return base.charAt(0).toLowerCase() + base.slice(1);
};
function slug(en, he) {
  const words = (en.replace(/\{[A-Za-z0-9_]+\}/g, ' ').match(/[A-Za-z][A-Za-z0-9]*/g) || []).slice(0, 5);
  if (!words.length) return `text${crypto.createHash('sha1').update(he + en).digest('hex').slice(0, 6)}`;
  const s = words.map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join('');
  return s.slice(0, 40);
}
function keyFor(he, en, prefix) {
  const pair = JSON.stringify([he, en]);
  if (keyByPair.has(pair)) return keyByPair.get(pair);
  const base = `${prefix}.${slug(en, he)}`;
  let key = base; let n = 2;
  while (key in enCat || key in heCat) key = `${base}${n++}`;
  heCat[key] = he; enCat[key] = en;
  keyByPair.set(pair, key);
  return key;
}

// ── analysis helpers ──────────────────────────────────────────────────────────────────────────────────────────
const isHeTest = (t) => t.type === 'Identifier' && t.name === 'isHe';
const isHeConditional = (n) => n.type === 'ConditionalExpression' && isHeTest(n.test);

function outermostFunction(p) {
  let fp = p.getFunctionParent();
  while (fp && fp.getFunctionParent()) fp = fp.getFunctionParent();
  return fp;
}
function functionName(fp) {
  const n = fp.node;
  if (n.id && n.id.name) return n.id.name;
  let up = fp.parentPath;
  while (up && up.node.type === 'CallExpression') up = up.parentPath; // memo(function …) / forwardRef(…)
  if (up && up.node.type === 'VariableDeclarator' && up.node.id.type === 'Identifier') return up.node.id.name;
  if (up && up.node.type === 'ExportDefaultDeclaration') return 'default';
  return null;
}
const isComponentName = (name) => !!name && (/^[A-Z]/.test(name) || /^use[A-Z]/.test(name));

// The vars of a template pair: one name per distinct ${expression} source, shared by the Hebrew and the English side.
function makeVars() {
  const byExpr = new Map(); const used = new Set(); let counter = 0;
  return {
    nameFor(node, srcText) {
      if (byExpr.has(srcText)) return byExpr.get(srcText);
      let name;
      if (node.type === 'Identifier') name = node.name;
      else if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') name = node.property.name;
      else name = `v${++counter}`;
      let unique = name; let i = 2;
      while (used.has(unique)) unique = `${name}${i++}`;
      used.add(unique); byExpr.set(srcText, unique);
      return unique;
    },
    entries: () => [...byExpr.entries()],
  };
}

// → { text, ok } for one branch: a string, or a template with ${…} turned into {name}
function branchText(node, src, vars) {
  if (node.type === 'StringLiteral') return { text: node.value };
  if (node.type !== 'TemplateLiteral') return null;
  let text = '';
  for (let i = 0; i < node.quasis.length; i++) {
    text += node.quasis[i].value.cooked;
    if (i < node.expressions.length) {
      const e = node.expressions[i];
      const s = src.slice(e.start, e.end);
      if (s.length > MAX_EXPR || /[\r\n]/.test(s)) return null;
      text += `{${vars.nameFor(e, s)}}`;
    }
  }
  return { text };
}

// ── one pass over one file ───────────────────────────────────────────────────────────────────────────────────
function planFile(file, src, stats) {
  let ast;
  try { ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] }); } catch (e) { stats.parseFail.push(`${file}: ${e.message}`); return null; }
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const edits = []; // { start, end, text }
  const needTr = new Map(); // function node → path
  const left = [];
  const rel = path.relative(SRC, file).replace(/\\/g, '/');

  traverse(ast, {
    ConditionalExpression(p) {
      const n = p.node;
      if (!isHeTest(n.test)) return;
      const where = `${rel}:${n.loc.start.line}`;
      const snippet = src.slice(n.start, Math.min(n.end, n.start + 90)).replace(/\s+/g, ' ');
      // innermost first: a pair with another isHe-conditional inside waits for the next pass
      let nested = false;
      p.traverse({ ConditionalExpression(q) { if (isHeConditional(q.node)) nested = true; } });
      if (nested) { left.push({ where, why: 'waits', snippet }); return; }
      const vars = makeVars();
      const he = branchText(n.consequent, src, vars);
      const en = branchText(n.alternate, src, vars);
      if (!he || !en) { left.push({ where, why: 'not a plain string or template', snippet }); return; }
      const fp = outermostFunction(p);
      if (!fp) { left.push({ where, why: 'module level', snippet }); return; }
      if (!isComponentName(functionName(fp))) { left.push({ where, why: 'helper that is not a component', snippet }); return; }
      if (fp.node.body.type !== 'BlockStatement') { left.push({ where, why: 'component with an expression body', snippet }); return; }
      // a literal {word} that was in the source text (not made by us) would be read as a placeholder
      const literalBraces = (n2) => (n2.type === 'StringLiteral' ? PLACEHOLDER.test(n2.value) : n2.quasis.some((q) => PLACEHOLDER.test(q.value.cooked)));
      if (literalBraces(n.consequent) || literalBraces(n.alternate)) { left.push({ where, why: 'text contains a literal {word}', snippet }); return; }
      const prefix = stats.commonPairs.has(JSON.stringify([he.text, en.text])) ? 'common' : moduleKey(file);
      const key = keyFor(he.text, en.text, prefix);
      const entries = vars.entries();
      let call = `tr('${key}')`;
      if (entries.length) {
        const props = entries.map(([s, name]) => (s === name ? name : `${name}: ${s}`)).join(', ');
        call = `tr('${key}', { ${props} })`;
      }
      edits.push({ start: n.start, end: n.end, text: call });
      needTr.set(fp.node, fp);
    },
  });

  // `tr` in scope of every component that got a conversion
  for (const fp of needTr.values()) {
    const body = fp.node.body.body;
    let done = false;
    for (const st of body) {
      if (done) break;
      if (st.type !== 'VariableDeclaration') continue;
      for (const d of st.declarations) {
        if (done) break;
        if (d.init && d.init.type === 'CallExpression' && d.init.callee.type === 'Identifier' && d.init.callee.name === 'useLang' && d.id.type === 'ObjectPattern') {
          const has = d.id.properties.some((pr) => pr.type === 'ObjectProperty' && pr.key.name === 'tr');
          if (!has) {
            const last = d.id.properties[d.id.properties.length - 1];
            edits.push(last ? { start: last.end, end: last.end, text: ', tr' } : { start: d.id.start + 1, end: d.id.start + 1, text: ' tr ' });
          }
          done = true;
        }
      }
    }
    if (!done) {
      const first = body[0];
      const at = first ? first.start : fp.node.body.start + 1;
      const lineStart = src.lastIndexOf('\n', at) + 1;
      const indent = /^[ \t]*/.exec(src.slice(lineStart, at))[0] || '  ';
      edits.push(first
        ? { start: at, end: at, text: `const { tr } = useLang();${eol}${indent}` }
        : { start: at, end: at, text: `${eol}${indent}const { tr } = useLang();${eol}` });
    }
  }

  // the import
  if (needTr.size) {
    let hasImport = false; let lastImportEnd = 0;
    for (const st of ast.program.body) {
      if (st.type !== 'ImportDeclaration') continue;
      lastImportEnd = st.end;
      if (st.specifiers.some((s) => s.imported && s.imported.name === 'useLang')) hasImport = true;
    }
    if (!hasImport) {
      let from = path.relative(path.dirname(file), path.join(SRC, 'context', 'LanguageContext')).replace(/\\/g, '/');
      if (!from.startsWith('.')) from = `./${from}`;
      edits.push({ start: lastImportEnd, end: lastImportEnd, text: `${eol}import { useLang } from '${from}';` });
    }
  }
  return { edits, left, converted: edits.filter((e) => e.text.startsWith('tr(')).length };
}

function applyEdits(src, edits) {
  const sorted = [...edits].sort((a, b) => b.start - a.start || b.end - a.end);
  let out = src;
  for (const e of sorted) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

// A hook callback that now calls tr() must list it in its dependencies when it lists isHe or lang (the text changes with the language).
function fixHookDeps(file, src) {
  let ast;
  try { ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] }); } catch { return src; }
  const edits = [];
  const HOOKS = new Set(['useMemo', 'useCallback', 'useEffect', 'useLayoutEffect']);
  traverse(ast, {
    CallExpression(p) {
      const c = p.node;
      if (c.callee.type !== 'Identifier' || !HOOKS.has(c.callee.name) || c.arguments.length < 2) return;
      const [fn, deps] = c.arguments;
      if (!/Function/.test(fn.type) || deps.type !== 'ArrayExpression') return;
      let usesTr = false;
      p.get('arguments.0').traverse({ CallExpression(q) { if (q.node.callee.type === 'Identifier' && q.node.callee.name === 'tr') usesTr = true; } });
      if (!usesTr) return;
      if (deps.elements.some((e) => e && e.type === 'Identifier' && e.name === 'tr')) return;
      const last = deps.elements[deps.elements.length - 1];
      edits.push(last ? { start: last.end, end: last.end, text: ', tr' } : { start: deps.start + 1, end: deps.start + 1, text: 'tr' });
    },
  });
  return edits.length ? applyEdits(src, edits) : src;
}

// ── run ───────────────────────────────────────────────────────────────────────────────────────────────────────
const files = listSources();
const sources = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const stats = { parseFail: [], commonPairs: new Set() };

// pairs that occur in two or more files get the shared "common." prefix
{
  const seen = new Map();
  for (const f of files) {
    let ast; try { ast = parser.parse(sources.get(f), { sourceType: 'module', plugins: ['jsx'] }); } catch { continue; }
    const src = sources.get(f);
    traverse(ast, {
      ConditionalExpression(p) {
        if (!isHeTest(p.node.test)) return;
        const vars = makeVars();
        const he = branchText(p.node.consequent, src, vars); const en = branchText(p.node.alternate, src, vars);
        if (!he || !en) return;
        const k = JSON.stringify([he.text, en.text]);
        if (!seen.has(k)) seen.set(k, new Set());
        seen.get(k).add(f);
      },
    });
  }
  for (const [k, set] of seen) if (set.size >= 2) stats.commonPairs.add(k);
}

const perFile = new Map(); let lastLeft = [];
for (let pass = 1; pass <= 8; pass++) {
  let changed = 0; lastLeft = [];
  for (const f of files) {
    const plan = planFile(f, sources.get(f), stats);
    if (!plan) continue;
    lastLeft.push(...plan.left.filter((l) => l.why !== 'waits'));
    if (!plan.edits.length) continue;
    sources.set(f, applyEdits(sources.get(f), plan.edits));
    perFile.set(f, (perFile.get(f) || 0) + plan.converted);
    changed += plan.converted;
  }
  console.log(`pass ${pass}: ${changed} conversions`);
  if (!changed) break;
}
for (const f of files) {
  const fixed = fixHookDeps(f, sources.get(f));
  if (fixed !== sources.get(f)) { sources.set(f, fixed); console.log(`hook dependencies: ${path.relative(SRC, f)}`); }
}

const total = [...perFile.values()].reduce((a, b) => a + b, 0);
console.log(`\nconverted ${total} pairs in ${perFile.size} files; catalog now has ${Object.keys(enCat).length} keys`);
for (const [f, n] of [...perFile.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${path.relative(SRC, f).replace(/\\/g, '/')}`);
const byWhy = {};
for (const l of lastLeft) byWhy[l.why] = (byWhy[l.why] || 0) + 1;
console.log('\nleft for a person:', byWhy);
if (REPORT) for (const l of lastLeft) console.log(`  ${l.where}  [${l.why}]  ${l.snippet}`);
if (stats.parseFail.length) console.log('\nparse failures:', stats.parseFail);

if (WRITE) {
  for (const [f, text] of sources) fs.writeFileSync(f, text);
  const sortObj = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
  fs.mkdirSync(LOCALES, { recursive: true });
  fs.writeFileSync(path.join(LOCALES, 'he.json'), `${JSON.stringify(sortObj(heCat), null, 2)}\n`);
  fs.writeFileSync(path.join(LOCALES, 'en.json'), `${JSON.stringify(sortObj(enCat), null, 2)}\n`);
  console.log('\nwritten.');
} else {
  console.log('\n(dry run: nothing written. Add --write.)');
}
