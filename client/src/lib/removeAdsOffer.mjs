// "Remove the ads?": a window of the app's own (not an ad) that points to Settings → Remove ads, at
// most once every 10 days and only to someone who sees ads right now. Pure rules, no React and no
// storage, so they are tested on their own (removeAdsOffer.test.mjs). The clock is useRemoveAdsOffer.js.
import { isAdFree } from './adPolicy.mjs';

export const EVERY_MS = 10 * 24 * 60 * 60 * 1000;
export const STORAGE_KEY = 'areto:remove-ads-offer';

// The 10 days are counted from `since`: the first time the app opened with this window in it, and
// after that the last time the window appeared. Nothing stored, damaged, or a date in the future
// (the phone's clock was moved back) starts the count from now.
export function countFrom(stored, now) {
  const since = Number(stored);
  return Number.isFinite(since) && since > 0 && since <= now ? since : now;
}

// Ads are switched on and this account has no ad-free time (subscription, friends or a watched video).
export function seesAds(settings, adState, now) {
  return !!(settings?.enabled
    && (settings.bannerEnabled || settings.interstitialEnabled)
    && !isAdFree(adState, now));
}

export function offerDue({ since, now, settings, adState }) {
  return seesAds(settings, adState, now) && now - since >= EVERY_MS;
}
