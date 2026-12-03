// request id → helmet → CORS → global rate limiter, kept out of server.js so the real stack can be tested.
//
// ORDER MATTERS: CORS comes BEFORE the limiter. The limiter used to be first, so its 429 carried no
// Access-Control-Allow-Origin header: the browser reported a "CORS error" and the app looked broken
// instead of saying "try again in a minute" (QA finding Q4).
//
// The limiter counts per signed-in USER when the request carries a valid token, and per IP otherwise.
// Per IP alone, several users behind one mobile-carrier NAT (or one office) shared 120 requests a
// minute. A token only counts after it verifies (utils/tokens.js: HS256, iss/aud, 24-hex userId), so a
// forged or random token cannot be used to pick a fresh bucket and dodge the limit: it falls back to
// the IP bucket.
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;
const { verifyToken } = require('./tokens');
const { requestId, deniedResponses } = require('./securityLog');

function limiterKey(req) {
  const h = req.headers && req.headers.authorization;
  if (typeof h === 'string' && h.startsWith('Bearer ')) {
    try {
      return `user:${verifyToken(h.slice(7)).userId}`;
    } catch { /* not a valid token: count it against the IP */ }
  }
  return `ip:${ipKeyGenerator(req.ip || '')}`;
}

// The origins the Capacitor shell sends. The Android app (Capacitor 8, androidScheme default "https",
// hostname "localhost") is https://localhost; there is no iOS app. In production only that one, matched
// EXACTLY: http://localhost (any local web page) and *.localhost are refused (security round 3, task 13).
// Outside production the older list stays, for the emulator and local tools.
const NATIVE_ORIGINS_PRODUCTION = ['https://localhost'];
const NATIVE_ORIGINS_DEV = ['capacitor://localhost', 'https://localhost', 'http://localhost'];

function corsMiddleware(allowlistEnv = process.env.CORS_ORIGIN, { production = process.env.NODE_ENV === 'production' } = {}) {
  const corsAllowlist = (allowlistEnv || '').split(',').map((o) => o.trim()).filter(Boolean);
  const native = production ? NATIVE_ORIGINS_PRODUCTION : NATIVE_ORIGINS_DEV;
  const allowHosts = corsAllowlist.map((o) => { try { return new URL(o); } catch { return null; } }).filter(Boolean);
  return cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);              // curl / server-to-server / same-origin
      // An empty list allows everything only outside production (utils/env.js refuses to start a
      // production server without CORS_ORIGIN, so this branch cannot open production up).
      if (corsAllowlist.length === 0) return production ? callback(new Error(`CORS blocked: ${origin}`)) : callback(null, true);
      if (native.includes(origin) || corsAllowlist.includes(origin)) return callback(null, true);
      // Subdomains of an allowlisted web host: matched on the PARSED hostname with a leading-dot suffix
      // (so "example.com" does not match "evilexample.com"), same port, and in production https only.
      let o;
      try { o = new URL(origin); } catch { return callback(new Error(`CORS blocked: ${origin}`)); }
      if (production && o.protocol !== 'https:') return callback(new Error(`CORS blocked: ${origin}`));
      const ok = allowHosts.some((a) => a.hostname !== 'localhost' && o.port === a.port
        && (o.hostname === a.hostname || o.hostname.endsWith('.' + a.hostname)));
      if (ok) return callback(null, true);
      return callback(new Error(`CORS blocked: ${origin}`));
    },
    // The app authenticates with a Bearer header, never with cookies: no credentialed CORS.
    credentials: false,
    exposedHeaders: ['X-Request-Id', 'RateLimit-Reset', 'Retry-After'],
    maxAge: 600,
  });
}

function globalLimiter(max = 120) {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    keyGenerator: limiterKey,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests', messageHe: 'יותר מדי בקשות, נסה שוב עוד דקה', messageEn: 'Too many requests, try again in a minute' },
  });
}

// The API answers JSON only: a CSP that allows nothing and no framing. When the same process also
// serves the built client (local all-in-one only; production has no client/dist), the app's own CSP.
const API_CSP = { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } };
const CLIENT_CSP = {
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", 'https://accounts.google.com', 'https://apis.google.com'],
    frameSrc: ["'self'", 'https://accounts.google.com'],
    connectSrc: ["'self'", 'https://accounts.google.com', 'https://oauth2.googleapis.com', 'https://www.googleapis.com'],
    imgSrc: ["'self'", 'data:', 'https://lh3.googleusercontent.com'],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
  },
};

// GLOBAL_RATE_LIMIT_MAX exists only so the local test servers can raise the limit; it is unset in production.
function applyBaseMiddleware(app, { limitMax = Number(process.env.GLOBAL_RATE_LIMIT_MAX) || 120, corsOrigin, production, servesClient = false } = {}) {
  app.use(requestId());
  app.use(deniedResponses());
  app.use(helmet({
    contentSecurityPolicy: servesClient ? CLIENT_CSP : API_CSP,
    // helmet's default Cross-Origin-Resource-Policy is "same-origin", stricter than the "same-site" the
    // round-3 brief suggests, and it does not affect CORS fetches: kept.
  }));
  app.use(corsMiddleware(corsOrigin, production === undefined ? undefined : { production }));
  app.use(globalLimiter(limitMax));
}

module.exports = { applyBaseMiddleware, limiterKey, corsMiddleware, globalLimiter, NATIVE_ORIGINS_PRODUCTION };
