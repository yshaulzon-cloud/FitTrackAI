const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { signToken } = require('../utils/tokens');
const { passwordProblem } = require('../utils/passwordPolicy');
const { reserveAttempt, clearAttempts, bumpCounter, sleep } = require('../utils/loginGuard');
const { securityEvent, logError } = require('../utils/securityLog');
const { strictBody, fail, badRequest } = require('../utils/validate');
const { DUMMY_HASH } = require('../utils/dummyHash');
const { creditInviter } = require('../utils/adFree');

const router = express.Router();

// Answers here carry tokens or account state: never cached.
router.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

// Google OAuth verifier — uses the Web Client ID as audience.
// Set GOOGLE_CLIENT_ID in Render environment.
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const msg = (he, en, extra = {}) => ({ message: he, messageHe: he, messageEn: en, ...extra });

// A new account that arrived with a friend's invite code (`ref`). Signing up works whatever happens here.
async function countInvite(req, user) {
  try {
    if (await creditInviter(user, req.body.ref)) securityEvent(req, 'referral.counted');
  } catch (error) {
    logError('Referral error:', error);
  }
}

// Rate limiters (per IP, in memory: they reset when the server restarts). The per-ACCOUNT limits that
// survive restarts and IP changes are in utils/loginGuard.js (MongoDB).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: msg('יותר מדי ניסיונות, נסה שוב בעוד 15 דקות', 'Too many attempts, try again in 15 minutes'),
  standardHeaders: true,
  legacyHeaders: false,
});

// Limits EMAIL SENDING (forgot-password): strict, since each request fires
// an actual email. 5 sends per 15 min per IP is plenty for a real user.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: msg('יותר מדי ניסיונות איפוס, נסה שוב בעוד 15 דקות', 'Too many reset requests — try again in 15 minutes'),
  standardHeaders: true,
  legacyHeaders: false,
});

// Limits CODE SUBMISSION (reset-password): looser. Brute-force protection
// here is the per-code 5-attempt lockout; sharing the strict email limiter
// meant a legitimate user (1 send + a resend + 2 typos + the correct code)
// got IP-blocked for 15 minutes mid-flow.
const resetSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: msg('יותר מדי ניסיונות, נסה שוב בעוד 15 דקות', 'Too many attempts — try again in 15 minutes'),
  standardHeaders: true,
  legacyHeaders: false,
});

// Reset codes sent to one address, whatever the IP: at most this many per hour.
const RESET_SENDS_PER_HOUR = 5;
const MAX_CODE_ATTEMPTS = 5;

// Reset codes are stored as sha256 hashes — a DB dump can't be replayed, and
// comparing fixed-length digests makes timingSafeEqual safe for ANY user
// input (raw padEnd comparison threw a 500 on multibyte input, e.g. Hebrew
// letters, because the byte lengths differed).
function hashResetCode(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

// What the client gets back about the signed-in user (unchanged shape).
function userPayload(user, extra = {}) {
  return {
    id: user._id,
    email: user.email,
    onboardingComplete: user.onboardingComplete,
    isAdmin: user.isAdmin || false,
    ...extra,
  };
}

const emailRule = () => body('email').isString().isLength({ max: 254 }).bail().isEmail().withMessage('כתובת אימייל לא תקינה');
const policyFail = (res, p) => res.status(400).json(p);

// ── Reset-code email delivery ────────────────────────────────────────────
// The only transport is Resend's HTTP API (https, port 443). Render's free
// tier can't open an outbound SMTP connection (it times out), which is why the
// old nodemailer/SMTP fallback was dropped.
//
// Required env in production:
//   RESEND_API_KEY  — from resend.com → API Keys
//   EMAIL_FROM      — a sender on your Resend-verified domain,
//                     e.g. "Areto <no-reply@digtal-c.co.il>"
const RESET_EMAIL_HTML = (code) => `
  <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 400px; margin: 0 auto; padding: 20px;">
    <h2 style="color: #2dd4bf; text-align: center;">Areto</h2>
    <p style="text-align: center; color: #333;">קוד האיפוס שלך:</p>
    <div style="text-align: center; margin: 20px 0;">
      <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #00cec9; background: #f0f0f0; padding: 12px 24px; border-radius: 8px;">
        ${code}
      </span>
    </div>
    <p style="text-align: center; color: #888; font-size: 13px;">הקוד תקף ל-10 דקות</p>
  </div>`;

async function sendResetEmail(to, code) {
  // EMAIL_FROM may be a bare address or "Name <addr@domain>"; Resend accepts
  // both. Fall back to a sensible default on the verified domain.
  const from = process.env.EMAIL_FROM || 'Areto <no-reply@digtal-c.co.il>';

  if (process.env.RESEND_API_KEY) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject: 'Areto - קוד איפוס סיסמה',
          html: RESET_EMAIL_HTML(code),
        }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        const detail = await resp.text().catch(() => '');
        throw new Error(`Resend ${resp.status}: ${detail.slice(0, 300)}`);
      }
      return;
    } finally {
      clearTimeout(timer);
    }
  }

  // No mail provider configured. There is deliberately no SMTP fallback any
  // more (nodemailer was removed: it was a dev-only path and carried a
  // high-severity advisory). Locally, set RESET_CODE_LOG=1 to print the code to
  // the console instead; it is never logged otherwise.
  if (process.env.RESET_CODE_LOG === '1' && process.env.NODE_ENV !== 'production') {
    // Development only (never in production): the code, but not the address.
    console.log(`[dev] reset code: ${code}`);
    return;
  }
  throw new Error('Email delivery is not configured (set RESEND_API_KEY)');
}

// POST /auth/register
router.post(
  '/register',
  authLimiter,
  strictBody(['email', 'password', 'ref']),
  [emailRule(), body('password').isString().withMessage('יש להזין סיסמה')],
  async (req, res) => {
    try {
      if (fail(req, res)) return;
      const { email, password } = req.body;
      const policy = passwordProblem(password, email);
      if (policy) return policyFail(res, policy);

      // Account enumeration mitigation: do NOT disclose whether the email
      // is already registered. A user who already has an account can
      // recover it via the "forgot password" flow.
      const generic = msg(
        'לא ניתן להשלים את ההרשמה. אם כבר יש לך חשבון — נסה להיכנס או לאפס סיסמה.',
        'We could not complete the sign-up. If you already have an account, sign in or reset your password.'
      );

      const existingUser = await User.findOne({ email });
      if (existingUser) {
        securityEvent(req, 'register.exists', { email });
        return res.status(400).json(generic);
      }

      let user;
      try {
        user = await User.create({ email, password });
      } catch (err) {
        // Two sign-ups for the same address at the same moment: the unique index refuses the second.
        if (err && err.code === 11000) return res.status(400).json(generic);
        throw err;
      }
      req.userId = String(user._id);
      securityEvent(req, 'register.ok', { email });
      await countInvite(req, user);
      res.status(201).json({ token: signToken(user), user: userPayload(user) });
    } catch (error) {
      logError('Register error:', error);
      res.status(500).json(msg('שגיאה בהרשמה, נסה שנית', 'Sign-up failed, please try again'));
    }
  }
);

// POST /auth/google — Google Sign-In (mobile + web)
// Mobile (Android via @codetrix-studio/capacitor-google-auth) sends `idToken`.
// Web (Google Identity Services popup flow) sends `accessToken`.
// We verify whichever was sent against our Web Client ID, then log the user
// in or create a new account using the verified email.
// existingOnly: true (the "confirm it is you" dialog) never creates an account: an address with no
// account answers 401 NO_ACCOUNT instead.
router.post(
  '/google',
  authLimiter,
  strictBody(['idToken', 'accessToken', 'existingOnly', 'ref']),
  [
    body('idToken').optional().isString().isLength({ min: 1, max: 4096 }),
    body('accessToken').optional().isString().isLength({ min: 1, max: 4096 }),
    body('existingOnly').optional().isBoolean({ strict: true }),
  ],
  async (req, res) => {
    try {
      if (fail(req, res)) return;
      if (!process.env.GOOGLE_CLIENT_ID) {
        return res.status(503).json(msg('Google Sign-In לא מוגדר בשרת', 'Google Sign-In is not configured on the server'));
      }

      const { idToken, accessToken } = req.body;
      if (!idToken && !accessToken) {
        return badRequest(res, 'INVALID_VALUE', 'idToken או accessToken חסר', 'idToken or accessToken is missing');
      }

      let email;
      let name = null;
      const unverified = () => res.status(401).json(msg('האימייל של Google לא מאומת', 'The Google e-mail is not verified'));

      if (idToken) {
        const ticket = await googleClient.verifyIdToken({
          idToken,
          audience: process.env.GOOGLE_CLIENT_ID,
        });
        const payload = ticket.getPayload();
        if (!payload?.email_verified || !payload.email) return unverified();
        email = payload.email.toLowerCase();
        name = payload.given_name || payload.name || null;
      } else {
        // Verify the access token via Google's tokeninfo endpoint. This
        // returns the audience the token was issued to and the user's email.
        const tokenInfoRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
        );
        if (!tokenInfoRes.ok) {
          return res.status(401).json(msg('אימות Google נכשל', 'Google sign-in failed'));
        }
        const info = await tokenInfoRes.json();
        if (info.aud !== process.env.GOOGLE_CLIENT_ID) {
          return res.status(401).json(msg('אימות Google נכשל', 'Google sign-in failed'));
        }
        if (info.email_verified !== 'true' && info.email_verified !== true) return unverified();
        if (!info.email) {
          // tokeninfo doesn't always include email; fall back to userinfo
          const userInfoRes = await fetch(
            'https://www.googleapis.com/oauth2/v3/userinfo',
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );
          if (!userInfoRes.ok) {
            return res.status(401).json(msg('לא ניתן לקבל פרטי משתמש מ-Google', 'Could not read the Google account'));
          }
          const userInfo = await userInfoRes.json();
          if (!userInfo.email_verified || !userInfo.email) return unverified();
          email = userInfo.email.toLowerCase();
          name = userInfo.given_name || userInfo.name || null;
        } else {
          email = info.email.toLowerCase();
          // tokeninfo doesn't always include name fields — fetch userinfo for the name
          try {
            const userInfoRes = await fetch(
              'https://www.googleapis.com/oauth2/v3/userinfo',
              { headers: { Authorization: `Bearer ${accessToken}` } }
            );
            if (userInfoRes.ok) {
              const userInfo = await userInfoRes.json();
              name = userInfo.given_name || userInfo.name || null;
            }
          } catch { /* name is optional */ }
        }
      }
      if (typeof name === 'string') name = name.trim().slice(0, 50) || null;

      let user = await User.findOne({ email }).select('+tokenVersion');
      if (!user && req.body.existingOnly === true) {
        securityEvent(req, 'google.no-account', { email });
        return res.status(401).json(msg('לחשבון Google הזה אין חשבון באפליקציה', 'This Google account has no account in the app', { code: 'NO_ACCOUNT' }));
      }
      if (!user) {
        // First-time Google sign-in → create account with a random password
        // (the user authenticates only via Google; password is unreachable).
        user = await User.create({
          email,
          password: crypto.randomBytes(32).toString('hex'),
          name,
        });
        securityEvent(req, 'register.google', { email });
        await countInvite(req, user);
      } else if (name && !user.name) {
        user.name = name;
        await user.save();
      }
      // NOTE (task 4, accepted risk, owner's decision 2026-12-03): an existing account is joined by e-mail
      // alone; a password set earlier by whoever registered the address stays valid. See S17 in
      // docs/security-audit-r3.md.

      req.userId = String(user._id);
      securityEvent(req, 'login.ok', { method: 'google', email });
      res.json({
        token: signToken(user),
        user: userPayload(user, { name: user.name || null }),
      });
    } catch (error) {
      logError('Google auth error:', error);
      res.status(401).json(msg('אימות Google נכשל', 'Google sign-in failed'));
    }
  }
);

// POST /auth/login
// Same answer, and about the same time, for an unknown address, a wrong password and a locked account.
router.post(
  '/login',
  authLimiter,
  strictBody(['email', 'password']),
  [
    emailRule(),
    // No length rule here beyond a sanity cap: a password set before the current rules keeps working.
    body('password').isString().withMessage('יש להזין סיסמה').bail().isLength({ min: 1, max: 1024 }).withMessage('יש להזין סיסמה'),
  ],
  async (req, res) => {
    try {
      if (fail(req, res)) return;
      const { email, password } = req.body;
      const wrong = () => res.status(401).json(msg('אימייל או סיסמה שגויים', 'Wrong email or password'));

      const guard = await reserveAttempt(email);
      if (guard.delayMs) await sleep(guard.delayMs);

      const user = guard.blocked ? null : await User.findOne({ email }).select('+password +tokenVersion');
      // Unknown address or locked account: compare against a dummy hash so the answer takes as long as
      // a real wrong password (it never matches).
      const isMatch = user ? await user.comparePassword(password) : await bcrypt.compare(password, DUMMY_HASH).then(() => false);

      if (!isMatch) {
        securityEvent(req, guard.blocked ? 'login.blocked' : 'login.fail', { email, count: guard.fails });
        if (guard.lockedNow) securityEvent(req, 'login.lock', { email, count: guard.fails });
        res.locals.secCode = guard.blocked ? 'locked' : 'wrong-credentials';
        return wrong();
      }

      await clearAttempts(email);
      req.userId = String(user._id);
      securityEvent(req, 'login.ok', { method: 'password', email });
      res.json({
        token: signToken(user),
        user: userPayload(user, { profile: user.profile }),
      });
    } catch (error) {
      logError('Login error:', error);
      res.status(500).json(msg('שגיאה בהתחברות, נסה שנית', 'Sign-in failed, please try again'));
    }
  }
);

// POST /auth/logout-all — "sign out of all devices": every token issued so far stops working, this
// device's too (the client signs out after it).
router.post('/logout-all', auth, strictBody([]), async (req, res) => {
  try {
    const user = await User.findById(req.userId).select('+tokenVersion');
    if (!user) return res.status(404).json(msg('משתמש לא נמצא', 'User not found'));
    user.revokeTokens();
    await user.save();
    securityEvent(req, 'logout.all');
    res.json(msg('נותקת מכל המכשירים', 'You were signed out of all devices', { ok: true }));
  } catch (error) {
    logError('Logout-all error:', error);
    res.status(500).json(msg('שגיאה בניתוק', 'Sign-out failed'));
  }
});

// POST /auth/forgot-password - send reset code to email
router.post(
  '/forgot-password',
  resetLimiter,
  strictBody(['email']),
  [emailRule()],
  async (req, res) => {
    const generic = msg('אם האימייל קיים במערכת, נשלח קוד איפוס', 'If the email exists, a reset code was sent');
    try {
      if (fail(req, res)) return;
      const { email } = req.body;
      securityEvent(req, 'reset.request', { email });

      // Per address, whatever the IP: a flood of codes to one inbox (and a fresh 5-guess budget with
      // each new code) stops after RESET_SENDS_PER_HOUR. Counted for unknown addresses too.
      const sends = await bumpCounter(email, { purpose: 'reset', windowMs: 60 * 60 * 1000 });
      if (sends > RESET_SENDS_PER_HOUR) {
        securityEvent(req, 'reset.throttled', { email, count: sends });
        return res.json(generic);
      }

      const user = await User.findOne({ email });
      if (!user) return res.json(generic); // Don't reveal if user exists

      // Cryptographically secure 6-digit code. crypto.randomInt uses the
      // OS CSPRNG (vs Math.random which is V8's predictable Mulberry32).
      const code = crypto.randomInt(100000, 1000000).toString();
      user.resetCode = hashResetCode(code);
      user.resetCodeExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
      // Fresh code = fresh attempt budget. Without this, failed guesses at an
      // old code carried over and a brand-new code could arrive pre-burned.
      user.resetCodeAttempts = 0;
      await user.save();

      // The e-mail goes out in the background: awaiting Resend (hundreds of ms) only for registered
      // addresses made the answer time tell which addresses have an account. A provider failure is
      // logged; the answer is the same generic one either way (S13).
      sendResetEmail(email, code).catch((sendErr) => logError('Reset email delivery failed:', sendErr));

      res.json(generic);
    } catch (error) {
      logError('Forgot password error:', error);
      res.status(500).json(msg('שגיאה בשליחת הקוד', 'Failed to send the code'));
    }
  }
);

// POST /auth/reset-password - verify code and set new password
router.post(
  '/reset-password',
  resetSubmitLimiter,
  strictBody(['email', 'code', 'newPassword']),
  [
    emailRule(),
    // Strict digits-only: isLength alone let 6 *characters* through, and a
    // multibyte string (e.g. Hebrew letters) crashed the old buffer compare.
    body('code').isString().bail().matches(/^\d{6}$/).withMessage('קוד לא תקין'),
    body('newPassword').isString().withMessage('יש להזין סיסמה'),
  ],
  async (req, res) => {
    const wrongCode = () => res.status(400).json(msg('קוד שגוי', 'Wrong code'));
    try {
      if (fail(req, res)) return;
      const { email, code, newPassword } = req.body;
      const policy = passwordProblem(newPassword, email);
      if (policy) return policyFail(res, policy);

      // Spend one attempt ATOMICALLY before comparing: the old read-check-save let parallel guesses
      // (from many IPs) all see "0 attempts used" and try far more than 5 codes.
      const user = await User.findOneAndUpdate(
        { email, resetCode: { $type: 'string' }, resetCodeAttempts: { $lt: MAX_CODE_ATTEMPTS } },
        { $inc: { resetCodeAttempts: 1 } },
        { new: true }
      ).select('+password +tokenVersion +resetCode +resetCodeExpires +resetCodeAttempts');

      if (!user) {
        securityEvent(req, 'reset.fail', { email, reason: 'no-code' });
        return wrongCode();
      }

      const clearCode = async () => {
        user.resetCode = null;
        user.resetCodeExpires = null;
        user.resetCodeAttempts = 0;
        await user.save();
      };

      // Codes issued before the hashing migration (or anything malformed)
      // can't be compared — invalidate instead of risking a buffer-length
      // crash, and tell the user to request a fresh one.
      if (user.resetCode.length !== 64) {
        await clearCode();
        return res.status(400).json(msg('הקוד אינו בתוקף, בקש קוד חדש', 'This code is no longer valid — request a new one'));
      }

      // Check expiry before verifying the code (SEC-026)
      if (!user.resetCodeExpires || user.resetCodeExpires < new Date()) {
        await clearCode();
        securityEvent(req, 'reset.fail', { email, reason: 'expired' });
        return res.status(400).json(msg('הקוד פג תוקף, בקש קוד חדש', 'The code expired — request a new one'));
      }

      // Timing-safe comparison of equal-length sha256 digests. Hashing both
      // sides guarantees identical buffer lengths for any input, so this can
      // no longer throw (the old padEnd(6) compare 500'd on multibyte input).
      const codeMatch = crypto.timingSafeEqual(
        Buffer.from(user.resetCode, 'hex'),
        Buffer.from(hashResetCode(code), 'hex')
      );
      if (!codeMatch) {
        securityEvent(req, 'reset.fail', { email, reason: 'wrong-code', count: user.resetCodeAttempts });
        if (user.resetCodeAttempts >= MAX_CODE_ATTEMPTS) {
          await clearCode();
          return res.status(400).json(msg('קוד בוטל אחרי יותר מדי ניסיונות — בקש קוד חדש', 'Code cancelled after too many attempts — request a new one'));
        }
        return wrongCode();
      }

      user.password = newPassword;
      user.resetCode = null;
      user.resetCodeExpires = null;
      user.resetCodeAttempts = 0;
      user.revokeTokens(); // every device signs in again with the new password
      await user.save();
      await clearAttempts(email); // a proven owner is not left locked out of sign-in
      req.userId = String(user._id);
      securityEvent(req, 'reset.ok', { email });

      res.json(msg('הסיסמה שונתה בהצלחה', 'Password changed successfully'));
    } catch (error) {
      logError('Reset password error:', error);
      res.status(500).json(msg('שגיאה באיפוס הסיסמה', 'Password reset failed'));
    }
  }
);

module.exports = router;
