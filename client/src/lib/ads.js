// The Android side of the ads (AdMob). Everything here does nothing on the web.
// What may appear and when is decided in adPolicy.mjs. Nothing about the user is passed to the ad
// SDK from here: no weight, meals, sleep, name or e-mail.
//
// Note: the Capacitor plugin object is never returned from an async function (it would be treated
// as a promise), so each function imports what it needs.
import { AD_UNITS, TEST_ADS } from './adIds.mjs';
import { BANNER_GAP, bannerMargin, emptyAdState, onAdBreak, afterInterstitial, afterReward, countMeals } from './adPolicy.mjs';

const STATE_KEY = 'areto_ads_state';
const ENTITLED_KEY = 'areto_ads_entitled';

export const adsSupported = () => typeof window !== 'undefined'
  && window.Capacitor?.isNativePlatform?.() === true
  && window.Capacitor.getPlatform() === 'android';

// ── Settings and what this phone has already seen ────────────────────────────
let settings = null;
const listeners = new Set();
const changed = () => listeners.forEach((fn) => fn());

export function subscribeAds(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const getAdSettings = () => settings;
export function setAdSettings(next) {
  settings = next;
  changed();
  if (adsSupported() && next?.enabled && next.interstitialEnabled) preloadInterstitial();
}

export function getAdState() {
  let own = emptyAdState();
  try {
    own = { ...own, ...JSON.parse(localStorage.getItem(STATE_KEY) || '{}') };
  } catch { /* storage unavailable or damaged */ }
  return { ...own, entitledUntil: getEntitledUntil() };
}

// Until when the account itself has no ads (ms since 1970; 0 = it has none). The server decides;
// the phone remembers the last answer so the next start does not show an ad before the new one arrives.
let entitledMemory = 0;
export function getEntitledUntil() {
  try {
    return Number(localStorage.getItem(ENTITLED_KEY)) || 0;
  } catch {
    return entitledMemory;
  }
}
// status: the answer of GET /user/ad-free.
export function applyAdFreeStatus(status) {
  entitledMemory = Date.parse(status?.adFreeUntil) || 0;
  try { localStorage.setItem(ENTITLED_KEY, String(entitledMemory)); } catch { /* storage unavailable */ }
  changed();
}
// Signing out: the next account on this phone starts from nothing.
export function forgetAdFreeStatus() {
  entitledMemory = 0;
  try { localStorage.removeItem(ENTITLED_KEY); } catch { /* storage unavailable */ }
}
function saveAdState(state) {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

// ── Start ────────────────────────────────────────────────────────────────────
let started = null;
function start() {
  if (!started) {
    started = (async () => {
      const { AdMob, MaxAdContentRating } = await import('@capacitor-community/admob');
      // Google's consent step: a form appears only where the law requires one. If the account has
      // no consent message set up, the request fails and ads go on without a form.
      let consent = null;
      try {
        consent = await AdMob.requestConsentInfo();
        if (consent.isConsentFormAvailable && consent.status === 'REQUIRED') consent = await AdMob.showConsentForm();
      } catch (err) {
        console.warn('Ad consent:', err?.message || err);
      }
      if (consent?.canRequestAds === false) throw new Error('no consent for ads');
      // The app is rated for everyone, so only ads suitable for everyone.
      await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.General });
    })().catch((err) => { started = null; throw err; });
  }
  return started;
}

// ── Banner ───────────────────────────────────────────────────────────────────
let banner = 'none'; // 'none' | 'shown' | 'hidden'
let shownMargin = 0;
let bannerHeight = 0;
let wanted = { show: false, margin: 0 };
let queue = Promise.resolve();

// The page leaves room under its content for the banner (index.css reads --ad-space).
function leaveRoom() {
  const space = banner === 'shown' && bannerHeight ? bannerHeight + BANNER_GAP : 0;
  document.documentElement.style.setProperty('--ad-space', `${space}px`);
}

// `barHeight` is the height of the bottom bar the banner sits above, `safeAreaBottom` the part of it
// that is the system's own inset (see bannerMargin). Calls are applied one at a time.
export function setBanner(show, barHeight = 0, safeAreaBottom = 0) {
  if (!adsSupported()) return;
  wanted = { show, margin: show ? bannerMargin(barHeight, safeAreaBottom) : shownMargin };
  queue = queue.then(applyBanner).catch((err) => console.warn('Ad banner:', err?.message || err));
}

async function applyBanner() {
  const { show, margin } = wanted;
  if (!show && banner !== 'shown') return;
  await start();
  const { AdMob, BannerAdSize, BannerAdPosition, BannerAdPluginEvents } = await import('@capacitor-community/admob');
  if (!show) {
    await AdMob.hideBanner();
    banner = 'hidden';
  } else {
    if (banner !== 'none' && margin !== shownMargin) {
      await AdMob.removeBanner();
      banner = 'none';
    }
    if (banner === 'none') {
      if (!bannerHeight) {
        await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (size) => {
          if (size.height > 0) bannerHeight = size.height;
          leaveRoom();
        });
      }
      await AdMob.showBanner({
        adId: AD_UNITS.banner,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin,
        isTesting: TEST_ADS,
      });
      shownMargin = margin;
    } else if (banner === 'hidden') {
      await AdMob.resumeBanner();
    }
    banner = 'shown';
  }
  leaveRoom();
}

// ── Full screen ──────────────────────────────────────────────────────────────
// Loaded ahead of time, so it appears at the pause itself and not seconds into the next screen.
let interstitialReady = false;
let loading = null;
let fullScreenBusy = false;

function preloadInterstitial() {
  if (interstitialReady || loading) return;
  loading = start()
    .then(async () => {
      const { AdMob } = await import('@capacitor-community/admob');
      await AdMob.prepareInterstitial({ adId: AD_UNITS.interstitial, isTesting: TEST_ADS });
      interstitialReady = true;
    })
    .catch((err) => console.warn('Ad load:', err?.message || err))
    .finally(() => { loading = null; });
}

export function noteMealsLogged(count) {
  if (adsSupported()) saveAdState(countMeals(getAdState(), count));
}

// A finished workout asks for its ad only once its own screens are closed (useAds.js).
let workoutPending = false;
export const hasPendingWorkout = () => workoutPending;
export function noteWorkoutDone() {
  if (!adsSupported()) return;
  workoutPending = true;
  changed();
}
export function takePendingWorkout() {
  workoutPending = false;
  adBreak('workout');
}

// event: 'workout' | 'tab' (see onAdBreak).
export async function adBreak(event) {
  if (!adsSupported() || !settings) return;
  const { show, state } = onAdBreak(settings, getAdState(), event, Date.now());
  saveAdState(state);
  if (!show || fullScreenBusy) return;
  if (!interstitialReady) { preloadInterstitial(); return; }
  fullScreenBusy = true;
  interstitialReady = false;
  try {
    const { AdMob } = await import('@capacitor-community/admob');
    await AdMob.showInterstitial();
    saveAdState(afterInterstitial(getAdState(), Date.now()));
  } catch (err) {
    console.warn('Ad show:', err?.message || err);
  } finally {
    fullScreenBusy = false;
    preloadInterstitial();
  }
}

// ── Rewarded video ───────────────────────────────────────────────────────────
// → true when the video was watched to the reward. Throws when there is no video to show.
export async function watchRewardedAd() {
  if (!adsSupported() || !settings || fullScreenBusy) return false;
  fullScreenBusy = true;
  const handles = [];
  try {
    await start();
    const { AdMob, RewardAdPluginEvents } = await import('@capacitor-community/admob');
    await AdMob.prepareRewardVideoAd({ adId: AD_UNITS.rewarded, isTesting: TEST_ADS });
    let earned = false;
    let close;
    let failed;
    const closed = new Promise((resolve, reject) => { close = resolve; failed = reject; });
    handles.push(await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { earned = true; }));
    handles.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => close()));
    handles.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, (err) => failed(err)));
    // This promise resolves only if the reward is earned, so closing early is heard by the listener.
    AdMob.showRewardVideoAd().catch(failed);
    await closed;
    if (earned) {
      saveAdState(afterReward(settings, getAdState(), Date.now()));
      changed();
    }
    return earned;
  } finally {
    handles.forEach((h) => h.remove());
    fullScreenBusy = false;
  }
}
