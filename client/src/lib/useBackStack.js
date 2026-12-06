import { useEffect, useRef } from 'react';
import { backRegistry, createBackGuard } from './backStack.mjs';

// Registers `handler` as a back layer while `active` is true: a sheet, dialog, menu or sub-screen
// that the phone's back button should close before anything beneath it. The handler closes the
// thing and returns nothing (or true); it returns false to pass the press on to the layer below.
//
// Layers are asked newest first, so what opened last closes first. The latest `handler` is always
// the one called (it may close over fresh state) without re-registering, which would reorder layers.
export function useBackHandler(active, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return undefined;
    return backRegistry.register(() => ref.current());
  }, [active]);
}

// Browser back for the web build: while the dashboard is mounted, one guard history entry makes the
// browser's back button run the same layers (see backStack.mjs). The phone app does not need it —
// App.jsx hands the hardware button straight to the layers — so it is skipped there.
export function useBackGuard() {
  useEffect(() => {
    if (typeof window === 'undefined' || window.Capacitor?.isNativePlatform?.() === true) return undefined;
    const guard = createBackGuard({ win: window, onLeave: () => window.history.back() });
    guard.arm();
    return () => guard.disarm();
  }, []);
}
