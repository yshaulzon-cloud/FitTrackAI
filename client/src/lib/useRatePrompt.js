import { useCallback, useEffect, useRef, useState } from 'react';
import {
  STORAGE_KEY, TICK_SEC, PLAY_URL,
  initialState, parseState, serializeState, usageDelta, addUsage, shouldPrompt,
  markShown, answerRate, answerDecline, answerLater,
} from './ratePrompt.mjs';

// The clock and the storage behind "Rate Areto on Google Play" (the rules are in ratePrompt.mjs).
//
//   const rate = useRatePrompt({ isCalm });   // rate.open → show <RatePromptSheet>, rate.answer('rate'|'later'|'no')
//
// Counts foreground time only: every 15 s while the page is visible it adds the time since the last
// tick; time with the app in the background is never counted. Everything stays in localStorage
// (STORAGE_KEY), nothing is sent anywhere. `isCalm()` is called at each tick (not React state, so the
// back-button layer registry can be asked directly) and must say whether nothing live or open is on screen.
// Does nothing outside the Android app.

const isNativeApp = () => typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() === true;

function load() {
  try { return parseState(localStorage.getItem(STORAGE_KEY)); } catch { return initialState(); }
}
function save(state) {
  try { localStorage.setItem(STORAGE_KEY, serializeState(state)); } catch { /* storage unavailable: asks again next time */ }
}

// Same way the app already opens outside links (a YouTube link in the workout): on the phone the system
// hands a play.google.com address to the Play Store app.
function openStorePage() {
  try { window.open(PLAY_URL, '_blank'); } catch { /* nothing else to try */ }
}

export function useRatePrompt({ isCalm, enabled = true } = {}) {
  const [open, setOpen] = useState(false);
  const stateRef = useRef(null);
  const lastTickRef = useRef(null);
  const openRef = useRef(false);
  const calmRef = useRef(isCalm);
  calmRef.current = isCalm;

  useEffect(() => {
    if (!enabled || !isNativeApp()) return undefined;
    stateRef.current = load();
    if (stateRef.current.status === 'rated' || stateRef.current.status === 'declined') return undefined; // finished: no clock needed
    lastTickRef.current = Date.now();

    const addElapsed = (visible) => {
      const now = Date.now();
      const delta = usageDelta({ lastTickMs: lastTickRef.current, nowMs: now, visible });
      lastTickRef.current = now;
      if (delta > 0) {
        stateRef.current = addUsage(stateRef.current, delta);
        save(stateRef.current);
      }
      return now;
    };

    const tick = () => {
      const visible = document.visibilityState === 'visible';
      const now = addElapsed(visible);
      if (!visible || openRef.current) return;
      const s = stateRef.current;
      const calm = typeof calmRef.current === 'function' ? !!calmRef.current() : false;
      if (shouldPrompt({ usageSec: s.usageSec, state: s, now, isNative: true, calm })) {
        stateRef.current = markShown(s);
        save(stateRef.current);
        openRef.current = true;
        setOpen(true);
      }
    };

    // Going to the background: the visible time since the last tick still counts (it was spent in the app);
    // coming back: restart the clock from now, so the time away is not counted.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') addElapsed(true);
      else lastTickRef.current = Date.now();
    };

    const id = setInterval(tick, TICK_SEC * 1000);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);

  // 'rate' opens the Play page and ends it; 'no' ends it; 'later' (also what closing the sheet any other
  // way means) asks once more at most.
  const answer = useCallback((kind) => {
    const s = stateRef.current || load();
    const now = Date.now();
    const next = kind === 'rate' ? answerRate(s) : kind === 'no' ? answerDecline(s) : answerLater(s, now, s.usageSec);
    stateRef.current = next;
    save(next);
    openRef.current = false;
    setOpen(false);
    if (kind === 'rate') openStorePage();
  }, []);

  return { open, answer };
}
