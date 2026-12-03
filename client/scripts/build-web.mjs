// `npm run build:web`: the build that is uploaded to the web host (app.digtal-c.co.il, Plesk).
// Same as `npm run build`, plus a Content-Security-Policy <meta> in index.html (vite.config.js,
// security round 3, task 14). Do NOT sync this build to Android: use `npm run build` there
// (the reason is in vite.config.js).
import { build } from 'vite';

process.env.ARETO_WEB_CSP = '1';
await build();
