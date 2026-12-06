// "Rate Areto on Google Play": when to ask, and what each answer does. Pure: no React, no storage, no
// clock of its own, so every rule below is tested on its own (ratePrompt.test.mjs). The hook that
// keeps the clock and the sheet that asks live in useRatePrompt.js and RatePromptSheet.jsx.
//
// The rules (the ask is local only: nothing here is ever sent to the server):
//   • usage = foreground time added up over every visit, not one long visit. 15 minutes = 900 s.
//   • Android app only. The web build never asks.
//   • only at a calm moment (no live workout, no open sheet or dialog); if the 15 minutes pass at a
//     busy moment, it waits for the next calm one.
//   • "Rate" opens the Play page and it is never asked again. "No thanks": never again.
//     "Maybe later": asked once more, after at least 7 days AND 15 more minutes of use; whatever the
//     answer to that second ask is, it is the last.
//   • no incentive and no filtering by satisfaction (Google Play policy): the same neutral question
//     for everybody, and the button goes straight to the store page.

export const PLAY_PACKAGE = 'com.areto.app';
export const PLAY_URL = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`;

export const THRESHOLD_SEC = 900;
export const LATER_DELAY_MS = 7 * 24 * 60 * 60 * 1000;
export const TICK_SEC = 15;
// A tick that arrives much later than expected means the phone slept or the page was frozen: the time in
// between was not time spent in the app, so a single tick is never worth more than this.
export const MAX_TICK_SEC = 2 * TICK_SEC;
export const MAX_ASKS = 2;

export const STORAGE_KEY = 'areto:rate';

export const initialState = () => ({ usageSec: 0, status: 'new', shown: 0, laterAt: null, usageAtLater: 0 });

const STATUSES = ['new', 'later', 'rated', 'declined'];
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);

// Whatever is in storage (nothing, old, hand-edited, corrupt) becomes a valid state.
export function parseState(raw) {
  let o = raw;
  if (typeof raw === 'string') {
    try { o = JSON.parse(raw); } catch { o = null; }
  }
  if (!o || typeof o !== 'object') return initialState();
  const status = STATUSES.includes(o.status) ? o.status : 'new';
  const shown = Math.min(num(o.shown), MAX_ASKS);
  return {
    usageSec: num(o.usageSec),
    status,
    shown,
    laterAt: status === 'later' && typeof o.laterAt === 'number' && Number.isFinite(o.laterAt) ? o.laterAt : null,
    usageAtLater: status === 'later' ? num(o.usageAtLater) : 0,
  };
}

export const serializeState = (state) => JSON.stringify(state);

// Seconds of foreground time to add for this tick. Hidden = 0; a gap longer than MAX_TICK_SEC is capped.
export function usageDelta({ lastTickMs, nowMs, visible }) {
  if (!visible || typeof lastTickMs !== 'number' || nowMs <= lastTickMs) return 0;
  return Math.min((nowMs - lastTickMs) / 1000, MAX_TICK_SEC);
}

export const addUsage = (state, seconds) => (seconds > 0 ? { ...state, usageSec: state.usageSec + seconds } : state);

// Is it time to show the sheet right now?
//   usageSec — total foreground seconds so far; state — the persisted state; now — Date.now()
//   isNative — running inside the Android app; calm — nothing live or open on screen
export function shouldPrompt({ usageSec, state, now, isNative, calm }) {
  if (!isNative || !calm) return false;
  if (!state || !Number.isFinite(usageSec)) return false;
  if (state.status === 'rated' || state.status === 'declined') return false;
  if (state.status === 'new') return state.shown === 0 && usageSec >= THRESHOLD_SEC;
  if (state.status === 'later') {
    if (state.shown >= MAX_ASKS || state.laterAt == null) return false;
    return now - state.laterAt >= LATER_DELAY_MS && usageSec - state.usageAtLater >= THRESHOLD_SEC;
  }
  return false;
}

// The sheet went on screen: count it, so a restart with the sheet open does not ask twice in a row.
export const markShown = (state) => ({ ...state, shown: Math.min(state.shown + 1, MAX_ASKS) });

// The three answers. Closing the sheet any other way (back button, tap outside) is "maybe later".
export const answerRate = (state) => ({ ...state, status: 'rated', laterAt: null, usageAtLater: 0 });
export const answerDecline = (state) => ({ ...state, status: 'declined', laterAt: null, usageAtLater: 0 });
export function answerLater(state, now, usageSec) {
  // The second ask is the last one: a "later" there is the end of it.
  if (state.shown >= MAX_ASKS) return answerDecline(state);
  return { ...state, status: 'later', laterAt: now, usageAtLater: usageSec };
}
