// Shared request validation (security round 3, task 8).
//
// strictBody(allowed): a route that writes to the database accepts only the top-level body fields it
// knows. Anything else is answered 400 UNKNOWN_FIELD instead of being silently ignored, so a client bug
// or a probe for mass-assignment (isAdmin, userId, email…) is visible, not swallowed.
// Nested objects (a workout's exercises, a meal's nutrition) are deliberately NOT strict: the released
// Android app 1.3.x sends the whole plan exercise object (with display-only fields) in /workout/complete,
// and refusing it would break saving workouts on phones that cannot be updated at once. Their unknown
// keys are dropped by the Mongoose schema (strict) or by the route's own picking, never stored.
//
// fail(res, errors): the first express-validator error as a 400 with both languages.
// isTimeZone(v): an IANA zone the runtime knows.
const { validationResult } = require('express-validator');

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

function badRequest(res, code, he, en, extra = {}) {
  return res.status(400).json({ code, message: he, messageHe: he, messageEn: en, ...extra });
}

function strictBody(allowed) {
  const set = new Set(allowed);
  return (req, res, next) => {
    const b = req.body;
    if (b === undefined || (isPlainObject(b) && Object.keys(b).length === 0)) { req.body = {}; return next(); }
    if (!isPlainObject(b)) return badRequest(res, 'INVALID_BODY', 'גוף הבקשה אינו תקין', 'The request body is not valid');
    const unknown = Object.keys(b).filter((k) => !set.has(k));
    if (unknown.length) {
      // The field name is the client's own text: echo it only when it looks like a field name.
      const field = /^[A-Za-z_][A-Za-z0-9_.]{0,40}$/.test(unknown[0]) ? unknown[0] : null;
      return badRequest(res, 'UNKNOWN_FIELD', 'הבקשה כוללת שדה לא מוכר', 'The request has an unknown field', { field });
    }
    next();
  };
}

// Run after the express-validator chain: → true when it already answered 400.
function fail(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return false;
  const first = errors.array()[0];
  const he = typeof first.msg === 'string' && first.msg !== 'Invalid value' ? first.msg : 'ערך לא תקין';
  const en = `Invalid value${first.path ? `: ${first.path}` : ''}`;
  badRequest(res, 'INVALID_VALUE', he, en, { field: first.path || null });
  return true;
}

// IANA time zones. Intl.supportedValuesOf lists only the canonical names, while a phone may report an
// alias ("Asia/Calcutta", "Europe/Kiev", "UTC"): those are valid too when Intl accepts them. A bare
// offset ("+03:00") or a made-up "Mars/Base" is refused. Shape check first, so nothing odd reaches Intl.
const ZONE_SHAPE = /^(?:[A-Za-z][A-Za-z0-9_+-]{0,30})(?:\/[A-Za-z0-9_+-]{1,30}){0,3}$/;
let canonical = null;
function isTimeZone(v) {
  if (typeof v !== 'string' || v.length > 64 || !ZONE_SHAPE.test(v)) return false;
  if (!canonical) {
    try { canonical = new Set(Intl.supportedValuesOf('timeZone')); } catch { canonical = new Set(); }
  }
  if (canonical.has(v)) return true;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}

module.exports = { strictBody, fail, badRequest, isTimeZone, isPlainObject };
