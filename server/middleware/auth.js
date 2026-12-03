const User = require('../models/User');
const { verifyToken } = require('../utils/tokens');
const { logError } = require('../utils/securityLog');

// Every 401 from here carries code SESSION_INVALID: the client signs the user out on it (and only on it,
// so a 401 that means "wrong password" in a dialog never signs anyone out).
function deny(res, he, en, reason) {
  res.locals.secCode = reason;
  return res.status(401).json({ code: 'SESSION_INVALID', message: he, messageHe: he, messageEn: en });
}

const auth = async (req, res, next) => {
  // Authenticated answers carry personal data: never stored by a browser, proxy or WebView cache.
  res.setHeader('Cache-Control', 'no-store');

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return deny(res, 'נדרשת התחברות', 'Please sign in', 'no-token');
  }

  // Signature (HS256 only, current or previous secret), expiry, iss/aud, a 24-hex userId: utils/tokens.js.
  let claims;
  try {
    claims = verifyToken(authHeader.slice(7));
  } catch (error) {
    if (error && error.name === 'TokenExpiredError') {
      return deny(res, 'הסשן פג תוקף, יש להתחבר מחדש', 'Your session expired, please sign in again', 'expired');
    }
    return deny(res, 'אימות נכשל', 'Authentication failed', 'bad-token');
  }

  let user;
  try {
    user = await User.findById(claims.userId).select('+passwordChangedAt +tokenVersion');
  } catch (err) {
    // A database outage is not a bad session: 503, so the app keeps the user signed in and retries.
    logError('Auth lookup error:', err);
    return res.status(503).json({ message: 'השירות אינו זמין כרגע, נסה שוב בעוד רגע', messageHe: 'השירות אינו זמין כרגע, נסה שוב בעוד רגע', messageEn: 'The service is unavailable, try again in a moment' });
  }
  if (!user) return deny(res, 'משתמש לא נמצא', 'User not found', 'no-user');

  // Reject tokens issued before the last password change (SEC-022)…
  if (user.passwordChangedAt && claims.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    return deny(res, 'הסיסמה שונתה, יש להתחבר מחדש', 'Your password was changed, please sign in again', 'password-changed');
  }
  // …and tokens of an older version ("sign out of all devices", password change).
  if (claims.tv !== (user.tokenVersion || 0)) {
    return deny(res, 'החיבור נותק, יש להתחבר מחדש', 'You were signed out, please sign in again', 'revoked');
  }

  req.user = user;
  req.userId = claims.userId;
  req.authTime = claims.authTime;
  req.tokenId = claims.jti;
  next();
};

module.exports = auth;
