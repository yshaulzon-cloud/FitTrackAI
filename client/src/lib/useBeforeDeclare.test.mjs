// Guard against a crash that nothing else catches until the page is opened in a browser: a `const` / `let` read in the
// same function BEFORE the line that declares it ("Cannot access 'tr' before initialization"). It happened in
// pages/Login.jsx: an effect with `tr` in its dependency list stood above `const { tr } = useLang()`, so the login page
// threw on every render. The dependency array (and a useState initializer argument) is evaluated while the component
// renders, so the read is a ReferenceError, not a stale value.
//
// Reads inside a nested function (an event handler, an effect body) are fine: they run after the declaration.
// Run: cd client && node --test src/lib/useBeforeDeclare.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, '..');

let parser = null;
let traverse = null;
try {
  parser = require('@babel/parser');
  traverse = require('@babel/traverse').default;
} catch { /* Babel ships with the Vite React plugin; without it this guard has nothing to run on */ }

function sourceFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sourceFiles(p, out);
    else if (/\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name)) out.push(p);
  }
  return out;
}

test('no const/let is read in the same function above its declaration (client/src)', { skip: !parser && 'Babel is not installed' }, () => {
  const problems = [];
  for (const file of sourceFiles(srcDir)) {
    const ast = parser.parse(fs.readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
    traverse(ast, {
      Scope(p) {
        for (const [name, b] of Object.entries(p.scope.bindings)) {
          if (b.kind !== 'const' && b.kind !== 'let') continue;
          for (const r of b.referencePaths) {
            if (r.node.start >= b.identifier.start) continue;
            // `export const X` counts its own declaration as a reference on the same line: not a read
            if (r.node.loc.start.line === b.identifier.loc.start.line) continue;
            // a read inside a nested function runs later, after the declaration
            if (r.scope.getFunctionParent() !== p.scope.getFunctionParent()) continue;
            problems.push(`${path.relative(srcDir, file)}:${r.node.loc.start.line} reads "${name}" before its declaration on line ${b.identifier.loc.start.line}`);
          }
        }
      },
    });
  }
  assert.deepEqual(problems, []);
});
