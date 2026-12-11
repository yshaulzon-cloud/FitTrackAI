// The clock behind the "Remove the ads?" window (rules in removeAdsOffer.mjs). Android app only.
//
//   const adOffer = useRemoveAdsOffer({ isCalm });  // adOffer.open → show <RemoveAdsOfferSheet>
//
// Every few seconds while the app is on screen it asks whether the window is due and `isCalm()` says
// nothing else is in the way. The date stays in localStorage; nothing is sent anywhere.
import { useCallback, useEffect, useRef, useState } from 'react';
import { adsSupported, getAdSettings, getAdState } from './ads';
import { STORAGE_KEY, countFrom, offerDue } from './removeAdsOffer.mjs';

const CHECK_MS = 5000;

export function useRemoveAdsOffer({ isCalm }) {
  const [open, setOpen] = useState(false);
  const calmRef = useRef(isCalm);
  calmRef.current = isCalm;

  useEffect(() => {
    if (!adsSupported()) return undefined;
    const save = (value) => {
      try { localStorage.setItem(STORAGE_KEY, String(value)); } catch { /* storage unavailable */ }
    };
    let stored = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
    let since = countFrom(stored, Date.now());
    save(since);

    const id = setInterval(() => {
      if (document.visibilityState !== 'visible' || !calmRef.current()) return;
      const now = Date.now();
      if (!offerDue({ since, now, settings: getAdSettings(), adState: getAdState() })) return;
      // Counted when it appears, so closing the app with it open does not bring it straight back.
      since = now;
      save(since);
      setOpen(true);
    }, CHECK_MS);
    return () => clearInterval(id);
  }, []);

  const close = useCallback(() => setOpen(false), []);
  return { open, close };
}
