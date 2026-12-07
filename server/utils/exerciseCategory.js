// Load category of an exercise (contract C2) — same as client exerciseLibrary.mjs.
//
// The client library (client/src/lib/exerciseLibrary.mjs) is the single source of truth for which
// exercises exist and their movement `pattern`. The server cannot import that ES module, so this is a
// server copy of just the name → pattern part, with the shared pattern → category mapping (contract C0):
//   squat, hinge, lunge, leg-press      → 'lower-compound'   (5% load step, D8)
//   push-h, push-v, pull-h, pull-v      → 'upper-compound'   (2.5%)
//   core-hold, core-flex                → 'core'
//   anything else (fly, curl, calf ...) → 'isolation'        (2.5%)
//   not in the library                  → null
// "Multi-joint" for the general-plateau rule (task 8) = 'lower-compound' or 'upper-compound'.
//
// When an exercise is added to or re-patterned in the client library, mirror it here (the test
// lists the plan exercises from server/utils/calculations.js so a missing one is caught).
//
// Matching, like the client's findExercise(): by the English part in parentheses, normalised the
// same way as exerciseVideos.mjs englishKey() ("Lateral Raise - Bottles" → "lateral raise bottles",
// case-insensitive), and by the full stored name.

// English key → pattern, one line per library entry (same order as exerciseLibrary.mjs).
const PATTERN_BY_ENGLISH = {
  // chest
  'bench press': 'push-h',
  'db bench press': 'push-h',
  'incline db press': 'push-h',
  'pec fly': 'fly',
  'push ups': 'push-h',
  'decline push ups': 'push-h',
  'wide push ups': 'push-h',
  'incline push ups': 'push-h',
  'knee push ups': 'push-h',
  'dips': 'push-v',
  // back
  'barbell row': 'pull-h',
  'cable row': 'pull-h',
  'pull ups': 'pull-v',
  'assisted pull ups': 'pull-v',
  'lat pulldown': 'pull-v',
  'inverted row': 'pull-h',
  'superman row': 'pull-h',
  'superman pulls': 'pull-v',
  // shoulders
  'overhead press': 'push-v',
  'pike push ups': 'push-v',
  'lateral raise': 'lateral',
  'lateral raise bottles': 'lateral',
  'rear delt fly': 'rear-delt',
  'rear delt fly bottles': 'rear-delt',
  'superman raises': 'rear-delt',
  // arms
  'bicep curl': 'curl',
  'bicep curl bottles': 'curl',
  'hammer curl': 'curl',
  'hammer curl bottles': 'curl',
  'tricep pushdown': 'triceps',
  'diamond push ups': 'triceps',
  // legs
  'squat': 'squat',
  'bulgarian split squat': 'lunge',
  'supported split squat': 'lunge',
  'jump squat': 'squat',
  'leg press': 'squat',
  'lunges': 'lunge',
  'walking lunges': 'lunge',
  'romanian deadlift': 'hinge',
  'deadlift': 'hinge',
  'single leg deadlift': 'hinge',
  'staggered stance deadlift': 'hinge',
  'leg curl': 'leg-curl',
  'glute bridge': 'leg-curl',
  'leg extension': 'leg-ext',
  'sissy squat': 'leg-ext',
  // calves
  'calf raise': 'calf',
  'single leg calf raise': 'calf',
  // core
  'plank': 'core-hold',
  'knee plank': 'core-hold',
  'crunches': 'core-flex',
  'leg raise': 'core-flex',
};

const CATEGORY_BY_PATTERN = {
  squat: 'lower-compound',
  hinge: 'lower-compound',
  lunge: 'lower-compound',
  'leg-press': 'lower-compound',
  'push-h': 'upper-compound',
  'push-v': 'upper-compound',
  'pull-h': 'upper-compound',
  'pull-v': 'upper-compound',
  'core-hold': 'core',
  'core-flex': 'core',
};

// Same normalisation as client exerciseVideos.mjs englishKey().
function englishKey(name) {
  if (!name) return '';
  const m = String(name).match(/\(([^)]+)\)/);
  const en = m ? m[1] : String(name);
  return en.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function patternFor(name) {
  if (!name) return null;
  const byEnglish = PATTERN_BY_ENGLISH[englishKey(name)];
  if (byEnglish) return byEnglish;
  // the full stored name, normalised the same way (covers a name typed without parentheses)
  const full = String(name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return PATTERN_BY_ENGLISH[full] || null;
}

// 'lower-compound' | 'upper-compound' | 'isolation' | 'core' | null (not in the library).
function categoryFor(name) {
  const pattern = patternFor(name);
  if (!pattern) return null;
  return CATEGORY_BY_PATTERN[pattern] || 'isolation';
}

// Multi-joint exercise (task 8 general plateau).
function isCompound(name) {
  const c = categoryFor(name);
  return c === 'lower-compound' || c === 'upper-compound';
}

module.exports = { categoryFor, isCompound, englishKey, PATTERN_BY_ENGLISH, CATEGORY_BY_PATTERN };
