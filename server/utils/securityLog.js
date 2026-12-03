// Security event log and safe error logging (security round 3, task 12).
//
// securityEvent(req, type, extra) writes ONE JSON line to stdout (Render keeps the stdout log):
//   {"sec":1,"t":"2026-12-03T10:00:00.000Z","type":"login.fail","rid":"…","uid":"…","em":"3f2a…","ip":"203.0.113.0", …}
// Never a raw e-mail, password, token, reset code or request body:
//   em  = HMAC-SHA256 of the normalised e-mail, first 16 hex (the same address always gives the same
//         tag, so repeated attacks on one account can be followed, but the address cannot be read back)
//   ip  = the client IP cut to /24 (IPv4) or /48 (IPv6)
// extra may only carry short scalar fields (reason, route, status, count...); see clean() below.
//
// logError(label, err) replaces console.error('…', err): a Mongo duplicate-key or validation error, a
// Resend error and some HTTP client errors put the e-mail address, the query or a connection string in
// the message. Only the error's name, code and a scrubbed first line of the message are printed, plus
// the stack frames (file:line only).
//
// requestId() gives every request an id (X-Request-Id on the response, `rid` in the log). An incoming
// X-Request-Id is NOT trusted (it could be used to forge or confuse log lines).
const crypto = require('crypto');

let hmacKeyCache = null;
function hmacKey() {
  if (hmacKeyCache) return hmacKeyCache;
  // A dedicated key when set, else one derived from the JWT secret (so the tags change when it rotates).
  const base = process.env.LOG_HMAC_KEY || process.env.JWT_SECRET || 'areto-dev-log-key';
  hmacKeyCache = crypto.createHmac('sha256', 'areto-security-log-v1').update(base).digest();
  return hmacKeyCache;
}
function resetKeyCacheForTests() { hmacKeyCache = null; }

function normEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

// Short keyed tag of an e-mail (also used as the key of the login-attempt counters).
function emailTag(email, len = 16) {
  const e = normEmail(email);
  if (!e) return null;
  return crypto.createHmac('sha256', hmacKey()).update(e).digest('hex').slice(0, len);
}

function truncIp(ip) {
  if (typeof ip !== 'string' || !ip) return null;
  const v4 = ip.replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) return v4.split('.').slice(0, 3).join('.') + '.0';
  if (ip.includes(':')) {
    // Only the groups before any "::" are certain to be the leading ones.
    const head = ip.split('::')[0].split(':').filter(Boolean).slice(0, 3);
    return head.join(':') + '::/48';
  }
  return null;
}

const SAFE_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;
function clean(extra) {
  const out = {};
  if (!extra || typeof extra !== 'object') return out;
  for (const [k, v] of Object.entries(extra)) {
    if (!SAFE_KEY.test(k)) continue;
    if (k === 'email') { out.em = emailTag(v); continue; }
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = scrub(v).slice(0, 120);
  }
  return out;
}

let sink = (line) => process.stdout.write(line + '\n');
function setSinkForTests(fn) { sink = fn || ((line) => process.stdout.write(line + '\n')); }

function securityEvent(req, type, extra = {}) {
  try {
    const rec = {
      sec: 1,
      t: new Date().toISOString(),
      type: String(type).slice(0, 40),
      rid: (req && req.id) || null,
      uid: (req && req.userId) ? String(req.userId) : null,
      ip: truncIp(req && req.ip),
      ...clean(extra),
    };
    sink(JSON.stringify(rec));
  } catch { /* logging must never break a request */ }
}

// Strip what must never reach a log line: e-mail addresses, bearer tokens / JWTs, connection strings,
// long hex or base64 runs (hashes, keys), and anything that looks like key=value secrets.
function scrub(s) {
  return String(s)
    .replace(/mongodb(\+srv)?:\/\/[^\s"']+/gi, 'mongodb://[redacted]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[jwt]')
    .replace(/\bre_[A-Za-z0-9_]{8,}/g, '[key]')
    .replace(/\b(password|pass|pwd|secret|token|code|apikey|api_key)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1$2[redacted]')
    .replace(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g, '[hash]')
    .replace(/\b[a-f0-9]{40,}\b/gi, '[hex]');
}

function describeError(err) {
  if (err == null) return 'unknown error';
  if (typeof err !== 'object') return scrub(String(err)).slice(0, 300);
  const name = err.name || 'Error';
  const code = err.code !== undefined ? ` code=${scrub(String(err.code)).slice(0, 20)}` : '';
  const firstLine = typeof err.message === 'string' ? err.message.split('\n')[0] : '';
  // A Mongo duplicate-key / validation message quotes the offending value: keep only its shape.
  const msg = err.code === 11000 || name === 'MongoServerError' && /dup key/.test(firstLine)
    ? 'duplicate key'
    : name === 'ValidationError' || name === 'CastError'
      ? `invalid ${Object.keys(err.errors || {}).slice(0, 5).join(',') || err.path || 'value'}`
      : scrub(firstLine).slice(0, 200);
  const frames = typeof err.stack === 'string'
    ? err.stack.split('\n').slice(1, 6).map((l) => {
      const m = l.match(/\(?([^()\s]+\.js):(\d+):\d+\)?\s*$/);
      return m ? `${m[1].split(/[\\/]/).slice(-2).join('/')}:${m[2]}` : null;
    }).filter(Boolean)
    : [];
  return `${name}${code}: ${msg}${frames.length ? ' @ ' + frames.join(' < ') : ''}`;
}

function logError(label, err) {
  try {
    console.error(`${String(label).replace(/:?\s*$/, ':')} ${describeError(err)}`);
  } catch { /* never throw from a logger */ }
}

function requestId() {
  return (req, res, next) => {
    req.id = crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  };
}

// The route a log line may name: the matched Express pattern (/user/measurements/:id), never the raw
// URL, which can carry an id, an e-mail in a query, or junk an attacker wants in the log.
const KNOWN_PREFIXES = new Set(['auth', 'user', 'workout', 'nutrition', 'admin', 'progression', 'sleep', 'health']);
function routeOf(req) {
  if (req.route && req.route.path) return `${req.baseUrl || ''}${req.route.path}`.slice(0, 80);
  const seg = String(req.path || req.url || '').split('/')[1] || '';
  return KNOWN_PREFIXES.has(seg) ? `/${seg}/*` : 'other';
}

// Logs every 401 / 403 / 429 answer (after the response is finished, so the route is known).
function deniedResponses() {
  return (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode === 401 || res.statusCode === 403 || res.statusCode === 429) {
        securityEvent(req, `http.${res.statusCode}`, { method: req.method, route: routeOf(req), code: res.locals.secCode || '' });
      }
    });
    next();
  };
}

module.exports = {
  securityEvent, logError, describeError, scrub, emailTag, normEmail, truncIp, requestId, deniedResponses, routeOf,
  setSinkForTests, resetKeyCacheForTests,
};
