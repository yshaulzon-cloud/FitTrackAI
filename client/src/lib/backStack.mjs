// "Back" inside the app: one place that decides what the phone's back button (or the browser's
// back) closes. Nothing here touches React, so it can be tested on its own.
//
// Order of what a back press does, newest first:
//   1. an open sheet / dialog / menu closes
//   2. a Settings sub-screen returns to the Settings list
//   3. Settings (or any tab) returns to the tab it was opened from
//   4. a tab returns to the previous tab, ending at "Today"
//   5. on "Today" with nothing open: leave the app (what the button always did)
//
// 1–2 are "layers": a component registers a handler while its sheet / screen is open
// (useBackHandler). 3–4 are the tab trail below, owned by Dashboard.

// ── Tab trail ────────────────────────────────────────────────────────────────
// `trail` holds the tabs the user came through, oldest first, without the current one.
// "Today" is the root: going there clears the trail, so back from Today always leaves.
export const ROOT_TAB = 'overview';
export const TRAIL_MAX = 20;

export function pushTab(trail, current, next) {
  if (next === current) return trail;
  if (next === ROOT_TAB) return [];
  // Going to a tab that is already in the trail is "going back to it": drop everything after it
  // instead of stacking a second copy (Today → Eat → Train → Eat must come back to Today, not to Train).
  const at = trail.lastIndexOf(next);
  if (at !== -1) return trail.slice(0, at);
  const grown = trail[trail.length - 1] === current ? trail : [...trail, current];
  return grown.length > TRAIL_MAX ? grown.slice(-TRAIL_MAX) : grown;
}

// The tab one step back, or null when there is nowhere to go (on Today with an empty trail).
export function popTab(trail, current) {
  if (trail.length > 0) return { tab: trail[trail.length - 1], trail: trail.slice(0, -1) };
  if (current !== ROOT_TAB) return { tab: ROOT_TAB, trail: [] };
  return null;
}

// ── Layer registry ───────────────────────────────────────────────────────────
// A handler returns false to say "not mine, ask the layer below"; anything else (including
// nothing) means it dealt with the press.
export function createBackRegistry() {
  let layers = [];
  const watchers = new Set();
  const changed = () => watchers.forEach((w) => w());
  return {
    register(fn) {
      const layer = { fn };
      layers.push(layer);
      changed();
      return () => { layers = layers.filter((l) => l !== layer); changed(); };
    },
    // Told when a layer opens or closes (the ad banner steps aside while one is open).
    subscribe(watcher) {
      watchers.add(watcher);
      return () => watchers.delete(watcher);
    },
    // Newest layer first. true = something handled the press.
    handle() {
      for (let i = layers.length - 1; i >= 0; i--) {
        if (layers[i].fn() !== false) return true;
      }
      return false;
    },
    get size() { return layers.length; },
  };
}

export const backRegistry = createBackRegistry();
export const handleBack = () => backRegistry.handle();

// ── Browser back (web build) ─────────────────────────────────────────────────
// The phone app gets the hardware button as an event and calls handleBack() directly (App.jsx),
// so it needs no history entries. In a browser the back button only moves through history, so
// while the dashboard is open one guard entry sits on top of it: pressing back consumes the guard
// (popstate), we run the same handleBack(), and if something was closed the guard is put back.
// If nothing was left to close, we leave through `onLeave`.
export function createBackGuard({ win, registry = backRegistry, onLeave }) {
  let armed = false;
  let listening = false;
  const place = () => {
    try {
      win.history.pushState({ ...(win.history.state || {}), __aretoBackGuard: true }, '');
      armed = true;
    } catch { armed = false; }
  };
  const onPop = () => {
    if (!armed) return;
    armed = false; // this press just consumed the guard entry
    if (registry.handle()) { place(); return; }
    if (onLeave) onLeave();
  };
  return {
    arm() {
      if (armed) return;
      if (!listening) { win.addEventListener('popstate', onPop); listening = true; }
      place();
    },
    disarm() {
      if (listening) { win.removeEventListener('popstate', onPop); listening = false; }
      armed = false;
    },
    get armed() { return armed; },
  };
}
