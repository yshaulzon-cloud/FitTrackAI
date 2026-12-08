import test from 'node:test';
import assert from 'node:assert/strict';
import { printHtml, PrintError, escapeHtml, printErrorMessage, isNativeShell } from './printHtml.js';
import { HE, EN } from './testTr.mjs';

function fakeTab() {
  const handlers = {};
  const calls = { written: '', closedDoc: false, printed: 0, closed: 0 };
  const button = (name) => ({ addEventListener: (type, fn) => { handlers[`${name}:${type}`] = fn; } });
  const tab = {
    document: {
      write: (h) => { calls.written += h; },
      close: () => { calls.closedDoc = true; },
      querySelector: (sel) => {
        const m = sel.match(/data-action="(\w+)"/);
        return m ? button(m[1]) : null;
      },
    },
    print: () => { calls.printed++; },
    close: () => { calls.closed++; },
  };
  return { tab, calls, handlers };
}

test('web: opens a tab, writes the document and wires the print / close buttons', async () => {
  const f = fakeTab();
  const opened = [];
  const win = { open: (...a) => { opened.push(a); return f.tab; } };
  const out = await printHtml('<html>menu</html>', { native: false, win });
  assert.equal(out, 'web');
  assert.deepEqual(opened, [['', '_blank']]);
  assert.equal(f.calls.written, '<html>menu</html>');
  assert.equal(f.calls.closedDoc, true);
  f.handlers['print:click']();
  f.handlers['close:click']();
  assert.equal(f.calls.printed, 1);
  assert.equal(f.calls.closed, 1);
});

test('web: window.open runs before anything is awaited (pop-up blockers need that)', async () => {
  let openedSync = false;
  const win = { open: () => { openedSync = true; return fakeTab().tab; } };
  const p = printHtml('<html></html>', { native: false, win });
  assert.equal(openedSync, true); // no await has happened yet
  await p;
});

test('web: a blocked pop-up is reported, not swallowed', async () => {
  await assert.rejects(
    printHtml('<html></html>', { native: false, win: { open: () => null } }),
    (e) => e instanceof PrintError && e.code === 'POPUP_BLOCKED',
  );
});

test('an empty document is refused', async () => {
  await assert.rejects(printHtml('', { native: false, win: { open: () => fakeTab().tab } }), (e) => e.code === 'EMPTY');
  await assert.rejects(printHtml(null, { native: true }), (e) => e.code === 'EMPTY');
});

test('native: hands the html and the job name to the plugin', async () => {
  const seen = [];
  const plugin = { printHtml: async (o) => { seen.push(o); return { value: true }; } };
  const out = await printHtml('<html>x</html>', { native: true, jobName: 'my-menu', loadNative: async () => ({ plugin }) });
  assert.equal(out, 'native');
  assert.deepEqual(seen, [{ html: '<html>x</html>', jobName: 'my-menu' }]);
});

test('native: a plugin rejection becomes NATIVE_FAILED with its message', async () => {
  const plugin = { printHtml: async () => { throw new Error('Print service unavailable'); } };
  await assert.rejects(
    printHtml('<html></html>', { native: true, loadNative: async () => ({ plugin }) }),
    (e) => e.code === 'NATIVE_FAILED' && /Print service unavailable/.test(e.message),
  );
});

test('native: a call that never answers is given up on, so the button comes back', async () => {
  const plugin = { printHtml: () => new Promise(() => {}) };
  await assert.rejects(
    printHtml('<html></html>', { native: true, timeoutMs: 20, loadNative: async () => ({ plugin }) }),
    (e) => e.code === 'NATIVE_FAILED' && /timed out/.test(e.message),
  );
});

test('native: a plugin that cannot even be loaded is also NATIVE_FAILED', async () => {
  await assert.rejects(
    printHtml('<html></html>', { native: true, loadNative: async () => { throw new Error('no plugin'); } }),
    (e) => e.code === 'NATIVE_FAILED',
  );
});

test('the platform is detected from Capacitor, and a missing window is not native', () => {
  assert.equal(isNativeShell({ Capacitor: { isNativePlatform: () => true } }), true);
  assert.equal(isNativeShell({ Capacitor: { isNativePlatform: () => false } }), false);
  assert.equal(isNativeShell({}), false);
  assert.equal(isNativeShell(undefined), false);
});

test('error messages exist in both languages and differ for a blocked pop-up', () => {
  const he = printErrorMessage(new PrintError('NATIVE_FAILED'), HE.tr);
  const en = printErrorMessage(new PrintError('NATIVE_FAILED'), EN.tr);
  assert.match(he, /PDF/);
  assert.match(en, /PDF/);
  assert.notEqual(he, en);
  assert.notEqual(printErrorMessage(new PrintError('POPUP_BLOCKED'), EN.tr), en);
  assert.match(printErrorMessage(new PrintError('POPUP_BLOCKED'), HE.tr), /חלונות קופצים/);
});

test('escapeHtml neutralises markup, quotes and ampersands, and tolerates null', () => {
  assert.equal(escapeHtml('<b a="1">Tom & \'Jerry\'</b>'), '&lt;b a=&quot;1&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/b&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(0), '0');
});
