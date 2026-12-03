// Password rules for every place that SETS a password (register, reset-password, set-password).
// Security round 3, task 6. Signing in is not checked against these rules, so an existing password
// that predates them keeps working.
//
//   • 8 characters at least, with a digit (as before)
//   • at most 72 BYTES in UTF-8: bcrypt reads only the first 72 bytes, so a longer password (40 Hebrew
//     letters = 80 bytes) was silently cut and everything after byte 72 did not count. Refused with a
//     clear message rather than pre-hashed (pre-hashing would need a migration of every stored hash).
//   • not one of the 10,000 most common passwords (data/common-passwords.txt, local file, no service)
//   • does not contain the account's e-mail address, and is not its local part
const fs = require('fs');
const path = require('path');

const MIN_CHARS = 8;
const MAX_BYTES = 72;

let common = null;
function commonSet() {
  if (!common) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'data', 'common-passwords.txt'), 'utf8');
    common = new Set(text.split(/\r?\n/).filter((l) => l && !l.startsWith('#')));
  }
  return common;
}

const MESSAGES = {
  type: ['יש להזין סיסמה', 'Enter a password'],
  short: ['הסיסמה חייבת להכיל לפחות 8 תווים', 'The password must be at least 8 characters'],
  digit: ['הסיסמה חייבת לכלול לפחות ספרה אחת', 'The password must include at least one digit'],
  long: ['הסיסמה ארוכה מדי. בעברית אפשר עד 36 אותיות, ובאנגלית עד 72 תווים', 'The password is too long: up to 72 English characters (36 Hebrew letters)'],
  common: ['הסיסמה הזו נפוצה מדי וקל לנחש אותה. בחר סיסמה אחרת', 'This password is too common and easy to guess. Choose another one'],
  email: ['הסיסמה לא יכולה להכיל את כתובת האימייל', 'The password cannot contain your email address'],
};

// → null when fine, else { code, message (he), messageHe, messageEn }.
function passwordProblem(password, email) {
  let code = null;
  if (typeof password !== 'string' || password === '') code = 'type';
  else if ([...password].length < MIN_CHARS) code = 'short';
  else if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) code = 'long';
  else if (!/\d/.test(password)) code = 'digit';
  else {
    const lower = password.toLowerCase();
    const mail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const local = mail.split('@')[0] || '';
    if (mail && (lower.includes(mail) || (local.length >= 3 && lower === local))) code = 'email';
    else if (commonSet().has(lower)) code = 'common';
  }
  if (!code) return null;
  const [he, en] = MESSAGES[code];
  return { code: `PASSWORD_${code.toUpperCase()}`, message: he, messageHe: he, messageEn: en };
}

// express-validator custom check: body('password').custom(passwordValidator('email'))
function passwordValidator(emailField) {
  return (value, { req }) => {
    const email = emailField === 'self' ? req.user && req.user.email : req.body && req.body[emailField];
    const p = passwordProblem(value, email);
    if (p) {
      const e = new Error(p.message);
      e.policy = p;
      throw e;
    }
    return true;
  };
}

module.exports = { passwordProblem, passwordValidator, MAX_BYTES, MIN_CHARS };
