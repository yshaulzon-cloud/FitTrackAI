// Wires the ads to the dashboard: loads the owner's settings, keeps the banner on the right screens
// and finds the pauses where a full-screen ad may appear. Does nothing outside the Android app.
import { useEffect, useRef, useState } from 'react';
import {
  adsSupported, adBreak, getAdSettings, getAdState, hasPendingWorkout, noteMealsLogged,
  setAdSettings, setBanner, subscribeAds, takePendingWorkout,
} from './ads';
import { bannerWanted } from './adPolicy.mjs';
import { backRegistry } from './backStack.mjs';

// tab: the tab on screen. covered: something of the dashboard's own is on top (loading, reward card,
// rating sheet). mealCount: today's number of meals, undefined until it is known.
export function useAds({ api, tab, covered, mealCount }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!adsSupported()) return undefined;
    const refresh = () => setTick((n) => n + 1);
    api('/user/ads').then(setAdSettings).catch(() => {}); // no settings, no ads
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
    setBanner(showBanner, document.querySelector('.mobile-nav')?.offsetHeight || 0);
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
