// Wires the ads to the dashboard: loads the owner's settings, keeps the banner on the right screens
// and finds the pauses where a full-screen ad may appear. Does nothing outside the Android app.
import { useEffect, useRef, useState } from 'react';
import {
  adsSupported, adBreak, applyAdFreeStatus, getAdSettings, getAdState, hasPendingWorkout, noteMealsLogged,
  setAdSettings, setBanner, subscribeAds, takePendingWorkout,
} from './ads';
import { bannerWanted } from './adPolicy.mjs';
import { backRegistry } from './backStack.mjs';
import { ownedSubscription } from './nativeStore';

// The system's bottom inset as the page sees it (0 where the app is not drawn behind the system bar).
function safeAreaBottom() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)';
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return px;
}

// A subscription this Google account has but the server has not heard of (the app closed right after
// paying, the payment cleared later, a new phone): report it now.
async function reportPurchase(api, status) {
  if (!status.billingReady || status.subscribedUntil) return;
  const purchaseToken = await ownedSubscription(status.productId);
  if (!purchaseToken) return;
  applyAdFreeStatus(await api('/user/subscription', { method: 'POST', body: JSON.stringify({ purchaseToken }) }));
}

// tab: the tab on screen. covered: something of the dashboard's own is on top (loading, reward card,
// rating sheet). mealCount: today's number of meals, undefined until it is known.
export function useAds({ api, tab, covered, mealCount }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!adsSupported()) return undefined;
    const refresh = () => setTick((n) => n + 1);
    // The account's own ad-free time is applied before the settings, so someone who has it never sees
    // a banner flash by. No settings, no ads.
    Promise.allSettled([api('/user/ad-free'), api('/user/ads')]).then(([mine, ads]) => {
      if (mine.status === 'fulfilled') applyAdFreeStatus(mine.value);
      if (ads.status === 'fulfilled') setAdSettings(ads.value);
      if (mine.status === 'fulfilled') reportPurchase(api, mine.value).catch(() => {});
    });
    const offAds = subscribeAds(refresh);
    const offLayers = backRegistry.subscribe(refresh);
    // `kb-open` on <html>: the keyboard is up (useKeyboardClass).
    const keyboard = new MutationObserver(refresh);
    keyboard.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      offAds();
      offLayers();
      keyboard.disconnect();
      setBanner(false);
    };
  }, []);

  // A sheet, dialog or live workout adds a back-button layer on top of the dashboard's own (1).
  const busy = covered || backRegistry.size > 1;
  const keyboardUp = typeof document !== 'undefined' && document.documentElement.classList.contains('kb-open');
  const showBanner = !busy && !keyboardUp && bannerWanted(getAdSettings(), getAdState(), tab, Date.now());

  useEffect(() => {
    setBanner(showBanner, document.querySelector('.mobile-nav')?.offsetHeight || 0, safeAreaBottom());
  }, [showBanner]);

  const workoutPending = hasPendingWorkout();
  useEffect(() => {
    if (busy || !workoutPending) return undefined;
    // A short moment after the last card closes, so the ad does not seem to be what the tap opened.
    const timer = setTimeout(takePendingWorkout, 700);
    return () => clearTimeout(timer);
  }, [busy, workoutPending]);

  const lastTab = useRef(tab);
  useEffect(() => {
    if (lastTab.current === tab) return;
    lastTab.current = tab;
    if (tab !== 'settings') adBreak('tab');
  }, [tab]);

  const lastMeals = useRef(null);
  useEffect(() => {
    if (typeof mealCount !== 'number') return;
    if (lastMeals.current !== null && mealCount > lastMeals.current) noteMealsLogged(mealCount - lastMeals.current);
    lastMeals.current = mealCount;
  }, [mealCount]);
}
