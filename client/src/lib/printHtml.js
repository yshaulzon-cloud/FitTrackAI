// "HTML page → paper / PDF", in one place. The daily/weekly menu uses it, and so will the readable
// data report: both hand a finished, self-contained HTML document to printHtml() and get the same
// behaviour on both platforms.
//
//   • phone app: the document goes to the native PrintPdf plugin (PrintPdfPlugin.java), which lays it
//     out in a real WebView and opens Android's print dialog — "Save as PDF" there makes the file.
//   • browser: it opens in a new tab with a "Save as PDF" button (window.print) and a "back" button.
//
// Failures are thrown as PrintError with a short code, so the caller can show a message in the
// user's language (printErrorMessage) instead of failing silently.

export class PrintError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'PrintError';
    this.code = code; // 'EMPTY' | 'POPUP_BLOCKED' | 'NATIVE_FAILED'
  }
}

// Text from the user's own data (meal names, notes, profile fields) goes into an HTML page: escape it
// so a quote or an angle bracket can never turn into markup (security audit S14).
export function escapeHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function isNativeShell(win = typeof window !== 'undefined' ? window : undefined) {
  try { return win?.Capacitor?.isNativePlatform?.() === true; } catch { return false; }
}

// The message to show when printHtml() throws, in the interface language.
export function printErrorMessage(err, isHe) {
  if (err?.code === 'POPUP_BLOCKED') {
    return isHe
      ? 'הדפדפן חסם את פתיחת הדף. אפשרו חלונות קופצים לאתר ונסו שוב.'
      : 'The browser blocked the page from opening. Allow pop-ups for this site and try again.';
  }
  return isHe
    ? 'לא הצלחנו להכין את ה-PDF. נסו שוב.'
    : 'Couldn’t prepare the PDF. Please try again.';
}

// The plugin is handed over INSIDE an object. A Capacitor plugin is a proxy on which every property is a
// function, `then` included, so returning it from an async function (or awaiting it) makes JavaScript treat
// it as a promise that never settles — the PDF buttons stayed on "preparing…" for ever.
let nativePlugin = null;
async function loadNativePrintPlugin() {
  if (!nativePlugin) {
    const { registerPlugin } = await import('@capacitor/core');
    nativePlugin = registerPlugin('PrintPdf');
  }
  return { plugin: nativePlugin };
}

// The native side answers as soon as Android's print dialog is up, and gives up by itself after 20 s
// (PrintPdfPlugin.LOAD_TIMEOUT_MS). Longer than this means the call got lost: free the button and say so.
const NATIVE_TIMEOUT_MS = 25000;

function withTimeout(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// html: a complete document (<!DOCTYPE html> … </html>). Two optional buttons inside it are wired in the
// browser build: [data-action="print"] → window.print(), [data-action="close"] → close the tab. (A page
// opened from here inherits the site's Content-Security-Policy, which blocks inline onclick= handlers,
// so the buttons are wired from this side instead.)
//
// Options (all optional, mostly for tests): native — force the platform; win — the window to open
// from; loadNative — resolves to { plugin } (never the plugin itself, see above); timeoutMs.
//
// IMPORTANT: in the browser path window.open() must run before any `await`, or the pop-up blocker
// no longer sees it as a response to the tap.
export async function printHtml(html, {
  jobName = 'Areto', native, win, loadNative = loadNativePrintPlugin, timeoutMs = NATIVE_TIMEOUT_MS,
} = {}) {
  if (!html) throw new PrintError('EMPTY');
  const host = win || (typeof window !== 'undefined' ? window : undefined);
  const onPhone = native !== undefined ? native : isNativeShell(host);

  if (onPhone) {
    const send = async () => {
      const { plugin } = await loadNative();
      await plugin.printHtml({ html, jobName });
    };
    try {
      await withTimeout(send(), timeoutMs);
    } catch (err) {
      throw new PrintError('NATIVE_FAILED', err?.message || String(err));
    }
    return 'native';
  }

  const tab = host?.open?.('', '_blank');
  if (!tab) throw new PrintError('POPUP_BLOCKED');
  tab.document.write(html);
  tab.document.close();
  tab.document.querySelector('[data-action="print"]')?.addEventListener('click', () => tab.print());
  tab.document.querySelector('[data-action="close"]')?.addEventListener('click', () => tab.close());
  return 'web';
}
