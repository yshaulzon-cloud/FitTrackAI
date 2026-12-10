// What the owner controls about the ads in the Android app: which kinds are shown and how often.
// One set for the whole app, edited on the admin screen, read by every signed-in phone, so a change
// needs no new release. The client keeps the same defaults and limits in client/src/lib/adPolicy.mjs.
//
// Everything is OFF until the owner turns the main switch on.

const BOOLEANS = Object.freeze({
  enabled: false, // main switch
  bannerEnabled: true,
  bannerOnToday: true,
  bannerOnNutrition: false,
  bannerOnJourney: false,
  interstitialEnabled: true, // full-screen ad
  interstitialAfterWorkout: true,
  rewardedEnabled: true, // "watch a video, get hours without ads"
});

const NUMBERS = Object.freeze({
  interstitialEveryMeals: { def: 0, min: 0, max: 10 }, // 0 = never after a meal
  interstitialMaxPerDay: { def: 1, min: 1, max: 10 },
  interstitialMinMinutes: { def: 30, min: 0, max: 240 },
  rewardedAdFreeHours: { def: 24, min: 1, max: 72 },
});

const FIELDS = Object.freeze([...Object.keys(BOOLEANS), ...Object.keys(NUMBERS)]);

// Whatever is stored (or nothing at all) → a complete, in-range set.
function toSettings(stored) {
  const src = stored || {};
  const out = {};
  for (const [key, def] of Object.entries(BOOLEANS)) {
    out[key] = typeof src[key] === 'boolean' ? src[key] : def;
  }
  for (const [key, { def, min, max }] of Object.entries(NUMBERS)) {
    const v = src[key];
    out[key] = Number.isInteger(v) && v >= min && v <= max ? v : def;
  }
  return out;
}

module.exports = { BOOLEANS, NUMBERS, FIELDS, toSettings };
