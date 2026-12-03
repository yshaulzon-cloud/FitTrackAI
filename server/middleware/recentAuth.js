// Step-up authentication for sensitive actions (security round 3, task 2): set a password, delete the
// account, wipe the data, export the data. A stolen token alone (XSS, an unlocked phone, a leaked
// localStorage) must not be enough to take the account over for good or to carry its health data off.
//
// The action passes when EITHER
//   (a) the body carries currentPassword and it is right (counted by the per-account sign-in guard, so a
//       stolen token cannot be used to guess the password without limit), OR
//   (b) the token proves a sign-in in the last `maxAgeSec` seconds (authTime): a user who has just signed
//       in again, with the password or with Google. This is also how the "forgot password → verify with
//       Google → choose a new password" recovery keeps working: its token is seconds old.
// Otherwise: 401 { code: 'REAUTH_REQUIRED' } (the app asks for the password or a Google sign-in and
// retries); a wrong currentPassword: 401 { code: 'WRONG_PASSWORD' }. Neither code signs the user out.
// Must run after `auth`. currentPassword is removed from req.body before the route sees it.
const User = require('../models/User');
const { nowSec } = require('../utils/tokens');
const { reserveAttempt, clearAttempts, sleep } = require('../utils/loginGuard');
const { securityEvent, logError } = require('../utils/securityLog');
const { DUMMY_HASH } = require('../utils/dummyHash');
const bcrypt = require('bcryptjs');

const REAUTH_MESSAGE = {
  he: 'לפעולה הזו צריך לאמת שוב את הזהות: הזן את הסיסמה או התחבר שוב עם Google',
  en: 'Please confirm it is you: enter your password or sign in again with Google',
};
const WRONG_MESSAGE = { he: 'הסיסמה שגויה', en: 'Wrong password' };

function requireRecentAuth(maxAgeSec = 300) {
  return async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const pw = body.currentPassword;
      if (pw !== undefined) {
        delete body.currentPassword;
        const guard = await reserveAttempt(req.user.email);
        if (guard.delayMs) await sleep(guard.delayMs);
        let ok = false;
        if (typeof pw === 'string' && pw.length > 0 && pw.length <= 1024 && !guard.blocked) {
          const user = await User.findById(req.userId).select('+password');
          ok = !!user && await user.comparePassword(pw);
        } else {
          await bcrypt.compare('x', DUMMY_HASH); // same time as a real check
        }
        if (!ok) {
          securityEvent(req, 'reauth.fail', { method: 'password', blocked: guard.blocked, count: guard.fails });
          res.locals.secCode = 'wrong-password';
          return res.status(401).json({ code: 'WRONG_PASSWORD', message: WRONG_MESSAGE.he, messageHe: WRONG_MESSAGE.he, messageEn: WRONG_MESSAGE.en });
        }
        await clearAttempts(req.user.email);
        req.authTime = nowSec();
        req.reauthMethod = 'password';
        securityEvent(req, 'reauth.ok', { method: 'password' });
        return next();
      }
      if (Number.isInteger(req.authTime) && nowSec() - req.authTime <= maxAgeSec) {
        req.reauthMethod = 'recent';
        return next();
      }
      res.locals.secCode = 'reauth-required';
      return res.status(401).json({ code: 'REAUTH_REQUIRED', message: REAUTH_MESSAGE.he, messageHe: REAUTH_MESSAGE.he, messageEn: REAUTH_MESSAGE.en, maxAgeSec });
    } catch (err) {
      logError('Recent-auth error:', err);
      return res.status(500).json({ message: 'שגיאת שרת', messageHe: 'שגיאת שרת', messageEn: 'Server error' });
    }
  };
}

module.exports = { requireRecentAuth, REAUTH_MESSAGE };
