// Start-up check of the environment (security round 3, task 7).
//
// In production (NODE_ENV=production, which Render sets for Node services) the server refuses to start
// when a variable it cannot work safely without is missing, instead of failing later at run time
// (jwt.sign throwing on the first login, CORS quietly allowing every origin, Google Sign-In answering 500).
// Messages name the variable, never its value. Locally (no NODE_ENV) nothing is required, so
// `node server.js` and the isolated test server keep starting as before.

const REQUIRED_IN_PRODUCTION = ['JWT_SECRET', 'MONGODB_URI', 'GOOGLE_CLIENT_ID', 'CORS_ORIGIN'];
const MIN_SECRET_BYTES = 32;

function isProduction(env = process.env) {
  return env.NODE_ENV === 'production';
}

// → { errors: [...], warnings: [...] } (strings that name variables only).
function checkEnv(env = process.env) {
  const errors = [];
  const warnings = [];
  const prod = isProduction(env);
  const present = (k) => typeof env[k] === 'string' && env[k].trim() !== '';

  if (prod) {
    for (const k of REQUIRED_IN_PRODUCTION) {
      if (!present(k)) errors.push(`${k} is not set`);
    }
    if (present('JWT_SECRET') && Buffer.byteLength(env.JWT_SECRET, 'utf8') < MIN_SECRET_BYTES) {
      errors.push(`JWT_SECRET is shorter than ${MIN_SECRET_BYTES} bytes`);
    }
    if (present('JWT_SECRET_PREVIOUS') && env.JWT_SECRET_PREVIOUS === env.JWT_SECRET) {
      warnings.push('JWT_SECRET_PREVIOUS equals JWT_SECRET (remove it once the rotation is over)');
    }
    if (present('GLOBAL_RATE_LIMIT_MAX')) warnings.push('GLOBAL_RATE_LIMIT_MAX is set (test servers only)');
    if (present('RESET_CODE_LOG')) warnings.push('RESET_CODE_LOG is set (ignored in production)');
    if (!present('RESEND_API_KEY')) warnings.push('RESEND_API_KEY is not set (password-reset e-mail cannot be sent)');
  } else if (!present('JWT_SECRET')) {
    warnings.push('JWT_SECRET is not set (sign-in will fail)');
  }
  return { errors, warnings };
}

// Exits with code 1 on an error in production. `exit` / `log` are injectable for the tests.
function assertEnv(env = process.env, { exit = (c) => process.exit(c), log = console.error } = {}) {
  const { errors, warnings } = checkEnv(env);
  for (const w of warnings) log(`[env] warning: ${w}`);
  if (errors.length) {
    for (const e of errors) log(`[env] fatal: ${e}`);
    log('[env] refusing to start in production; set the variables above on the host');
    exit(1);
    return false;
  }
  return true;
}

module.exports = { checkEnv, assertEnv, isProduction, REQUIRED_IN_PRODUCTION, MIN_SECRET_BYTES };
