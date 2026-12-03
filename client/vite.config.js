import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// The version shown at the bottom of Settings is the Android versionName, so it cannot go stale.
function appVersion() {
  const gradle = readFileSync(new URL('./android/app/build.gradle', import.meta.url), 'utf8');
  const m = gradle.match(/versionName\s+"([^"]+)"/);
  if (!m) throw new Error('versionName not found in android/app/build.gradle');
  return m[1];
}

// Content-Security-Policy for the WEB build only (security round 3, task 14): `npm run build:web`
// (scripts/build-web.mjs) sets ARETO_WEB_CSP=1. The plain `npm run build`, which also feeds the
// Android app through `npm run cap:sync`, gets no CSP, on purpose: on an Android WebView without
// DOCUMENT_START_SCRIPT, Capacitor injects its bridge as an INLINE <script> into index.html
// (JSInjector), which this policy would block, and the app would not start. That cannot be tested
// here without devices; see docs/security-audit-r3.md. The dev server needs inline scripts (React
// refresh), so the policy is never added there either.
//
// Every host is one the app really uses: the API (from VITE_API_URL), Google Sign-In
// (accounts.google.com/gsi, per Google's CSP guide), Google Fonts. Not Open Food Facts:
// lib/barcode.js is not imported by any screen today; wiring it up means adding
// https://world.openfoodfacts.org to connect-src AND naming it in privacy.html / LegalModal.jsx
// first. frame-ancestors cannot be set in a <meta>: it belongs in the host's headers (Plesk).
function webCsp(apiUrl) {
  let api = '';
  try { api = apiUrl ? new URL(apiUrl).origin : ''; } catch { api = ''; }
  const policy = {
    'default-src': ["'self'"],
    'script-src': ["'self'", 'https://accounts.google.com/gsi/client'],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com/gsi/style'],
    'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
    'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
    'media-src': ["'self'", 'blob:'],
    'connect-src': ["'self'", api, 'https://accounts.google.com/gsi/'].filter(Boolean),
    'frame-src': ['https://accounts.google.com/gsi/'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(policy).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ');
}

function webCspPlugin(apiUrl) {
  return {
    name: 'areto-web-csp',
    apply: 'build',
    transformIndexHtml(html) {
      if (process.env.ARETO_WEB_CSP !== '1') return html;
      const meta = `<meta http-equiv="Content-Security-Policy" content="${webCsp(apiUrl)}" />`;
      // Right after <meta charset> (which must stay first), before every script, style and link.
      return html.replace(/(<meta charset="[^"]*"\s*\/?>)/i, `$1\n    ${meta}`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    define: { __APP_VERSION__: JSON.stringify(appVersion()) },
    plugins: [react(), webCspPlugin(process.env.VITE_API_URL || env.VITE_API_URL)],
    server: {
      port: 5173,
      proxy: {
        '/auth': 'http://localhost:3001',
        '/user': 'http://localhost:3001',
        '/workout': 'http://localhost:3001',
        '/nutrition': 'http://localhost:3001',
      },
    },
    build: {
      // No source maps in the shipped bundle (Vite's default, stated so it stays that way).
      sourcemap: false,
      rollupOptions: {
        // Production ships ONLY the app. preview.html (the dev preview harness)
        // is served by the dev server but deliberately excluded here, so no
        // harness code can reach the APK/site. The A8 isolation test asserts
        // the built bundle contains no harness sentinel.
        input: 'index.html',
      },
    },
  };
});
