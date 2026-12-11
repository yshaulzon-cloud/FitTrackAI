// When an ad may appear. Pure rules (no Capacitor), so they can be tested on their own.
// The settings come from GET /user/ads; the owner edits them on the admin screen. The same limits
// are in server/utils/adSettings.js.

export const AD_NUMBER_LIMITS = Object.freeze({
  interstitialEveryMeals: { min: 0, max: 10 }, // 0 = never after meals
  interstitialMaxPerDay: { min: 1, max: 10 },
  interstitialMinMinutes: { min: 0, max: 240 },
  rewardedAdFreeHours: { min: 1, max: 72 },
});

const JOURNEY_TABS = ['progress', 'goals', 'xp'];

export function emptyAdState() {
  return { day: '', shownToday: 0, lastShownAt: 0, meals: 0, adFreeUntil: 0 };
}

const dayKey = (now) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

// Two sources: `adFreeUntil` is this phone's own (a watched video), `entitledUntil` is the account's
// (a subscription or friends who joined), as the server reports it.
export const isAdFree = (state, now) => Math.max(state.adFreeUntil || 0, state.entitledUntil || 0) > now;

// Space between the banner and the bottom bar, so a tab is not an accidental ad click.
export const BANNER_GAP = 8;

// How far from the bottom the native side should put the banner. It adds the system's bottom inset by
// itself, and the bar's height already includes that inset, so it must not be counted twice.
export function bannerMargin(barHeight, safeAreaBottom = 0) {
  return Math.max(0, Math.round(barHeight - safeAreaBottom)) + BANNER_GAP;
}

// Which screens carry the banner. Workout, Settings and Admin never do.
export function bannerWanted(settings, state, tab, now) {
  if (!settings?.enabled || !settings.bannerEnabled || isAdFree(state, now)) return false;
  if (tab === 'overview') return !!settings.bannerOnToday;
  if (tab === 'nutrition') return !!settings.bannerOnNutrition;
  return JOURNEY_TABS.includes(tab) && !!settings.bannerOnJourney;
}

export const countMeals = (state, added) => ({ ...state, meals: state.meals + added });

// A natural pause: 'workout' = a workout was just finished and its screens are closed;
// 'tab' = the user moved to another tab (shows only if enough meals were logged since the last ad).
export function onAdBreak(settings, state, event, now) {
  const today = dayKey(now);
  const next = state.day === today ? { ...state } : { ...state, day: today, shownToday: 0 };
  const s = settings;
  const due = event === 'workout'
    ? !!s?.interstitialAfterWorkout
    : s?.interstitialEveryMeals > 0 && next.meals >= s.interstitialEveryMeals;
  const show = !!(due && s.enabled && s.interstitialEnabled
    && !isAdFree(next, now)
    && next.shownToday < s.interstitialMaxPerDay
    && now - next.lastShownAt >= s.interstitialMinMinutes * 60_000);
  return { show, state: next };
}

// Call only when the ad really appeared: one that failed to load does not use up the day's allowance.
export function afterInterstitial(state, now) {
  return { ...state, day: dayKey(now), shownToday: state.shownToday + 1, lastShownAt: now, meals: 0 };
}

// "Watch a video, get hours without ads": offered only while there are ads to remove.
export function rewardOffered(settings, state, now) {
  return !!(settings?.enabled && settings.rewardedEnabled
    && (settings.bannerEnabled || settings.interstitialEnabled)
    && !isAdFree(state, now));
}

export function afterReward(settings, state, now) {
  return { ...state, adFreeUntil: now + settings.rewardedAdFreeHours * 3_600_000 };
}
