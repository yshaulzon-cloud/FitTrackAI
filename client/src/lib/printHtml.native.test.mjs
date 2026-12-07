// The phone path with the REAL @capacitor/core plugin proxy (not a hand-made fake). Its own file because
// @capacitor/core reads the Android bridge from the global object once, when it is first imported.
//
// Regression (Dec 2026): the loader returned the proxy from an async function. JavaScript saw it as a
// "thenable" (every property of the proxy is a function, `then` too), called PrintPdf.then(), and the
// await never ended: "Download PDF" stayed on "preparing…" forever, for the data report and the menu.
import test from 'node:test';
import assert from 'node:assert/strict';

const nativeCalls = [];
globalThis.androidBridge = {};
globalThis.Capacitor = {
  PluginHeaders: [{ name: 'PrintPdf', methods: [{ name: 'printHtml', rtype: 'promise' }] }],
  nativePromise: async (plugin, method, options) => {
    nativeCalls.push({ plugin, method, options });
    return { value: true };
  },
};

const { printHtml } = await import('./printHtml.js');

const STUCK = 'still pending';
const orStuck = (p, ms = 2000) => {
  let timer;
  return Promise.race([p, new Promise((r) => { timer = setTimeout(() => r(STUCK), ms); })])
    .finally(() => clearTimeout(timer));
};

test('phone app: the default loader reaches the native PrintPdf plugin and settles', async () => {
  const out = await orStuck(printHtml('<html>x</html>', { native: true, jobName: 'report' }));
  assert.equal(out, 'native');
  assert.deepEqual(nativeCalls, [{ plugin: 'PrintPdf', method: 'printHtml', options: { html: '<html>x</html>', jobName: 'report' } }]);
});

test('phone app: a second print (cached plugin) settles too', async () => {
  const out = await orStuck(printHtml('<html>y</html>', { native: true }));
  assert.equal(out, 'native');
  assert.equal(nativeCalls.length, 2);
});
