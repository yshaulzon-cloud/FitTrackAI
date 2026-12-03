// The one place that signs and verifies the app's JWTs (security round 3, tasks 2, 3 and 7).
//
// A token carries:
//   userId    24-hex id of the user
//   tv        the user's tokenVersion when it was issued; POST /auth/logout-all (and every password
//             change) raises the version, which kills every older token at once
//   authTime  when the user REALLY proved who they are (password or Google), in seconds. A token
//             re-issued without a fresh proof keeps the old authTime. requireRecentAuth reads it.
//   iss / aud fixed issuer / audience; jti a random id (for the security log, and a future deny-list)
// Algorithm pinned to HS256 on both sides.
//
// Tokens issued before this round have no iss / aud / tv / authTime. They keep working until they expire
// (at most 7 days), so nobody is signed out by the deploy: tv counts as 0 and authTime as iat (until now
// a token was only ever issued at sign-in, except by /user/set-password). After 2 weeks in production the
// legacy branch can go (see docs/security-audit-r3.md).
//
// Secret rotation: JWT_SECRET signs and verifies; JWT_SECRET_PREVIOUS (optional) only verifies, so a
// secret can be replaced without signing everybody out. Remove it once the old tokens have expired.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ISSUER = 'areto-api';
const AUDIENCE = 'areto-app';
const ALG = 'HS256';
const USER_ID_RE = /^[a-f\d]{24}$/i;

const nowSec = () => Math.floor(Date.now() / 1000);

function secrets() {
  const list = [process.env.JWT_SECRET, process.env.JWT_SECRET_PREVIOUS].filter((s) => typeof s === 'string' && s !== '');
  return [...new Set(list)];
}

// user: a User document (or { _id, tokenVersion }). authTime: seconds; default = now (a fresh sign-in).
function signToken(user, { authTime } = {}) {
  const userId = String(user._id || user.id || user);
  const payload = {
    userId,
    tv: Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0,
    authTime: Number.isInteger(authTime) ? authTime : nowSec(),
  };
  return jwt.sign(payload, process.env.JWT_SECRET, {
    algorithm: ALG,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    issuer: ISSUER,
    audience: AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
}

function claimsError(msg) {
  const e = new jwt.JsonWebTokenError(msg);
  return e;
}

// → the decoded payload, normalised ({ userId, tv, authTime, iat, exp, jti, legacy }), or throws
// (TokenExpiredError / JsonWebTokenError), like jwt.verify.
function verifyToken(token) {
  const keys = secrets();
  if (!keys.length) throw claimsError('no secret configured');
  let decoded;
  let lastErr;
  for (const key of keys) {
    try {
      decoded = jwt.verify(token, key, { algorithms: [ALG] });
      break;
    } catch (err) {
      lastErr = err;
      // Expired / not-yet-valid: the signature WAS valid, another key will not help.
      if (err.name !== 'JsonWebTokenError' || err.message !== 'invalid signature') throw err;
    }
  }
  if (!decoded) throw lastErr;
  if (!decoded || typeof decoded !== 'object') throw claimsError('bad payload');

  const hasClaims = decoded.iss !== undefined || decoded.aud !== undefined;
  if (hasClaims && (decoded.iss !== ISSUER || decoded.aud !== AUDIENCE)) throw claimsError('wrong issuer or audience');
  if (typeof decoded.userId !== 'string' || !USER_ID_RE.test(decoded.userId)) throw claimsError('bad userId');
  if (!Number.isInteger(decoded.iat)) throw claimsError('no iat');
  if (!Number.isInteger(decoded.exp)) throw claimsError('no exp'); // every token we ever issued expires
  if (decoded.tv !== undefined && !Number.isInteger(decoded.tv)) throw claimsError('bad tv');
  if (decoded.authTime !== undefined && !Number.isInteger(decoded.authTime)) throw claimsError('bad authTime');

  return {
    userId: decoded.userId,
    tv: decoded.tv === undefined ? 0 : decoded.tv,
    authTime: decoded.authTime === undefined ? decoded.iat : decoded.authTime,
    iat: decoded.iat,
    exp: decoded.exp,
    jti: typeof decoded.jti === 'string' ? decoded.jti : null,
    legacy: !hasClaims,
  };
}

module.exports = { signToken, verifyToken, ISSUER, AUDIENCE, nowSec };
