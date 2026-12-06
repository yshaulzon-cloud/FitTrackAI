import test from 'node:test';
import assert from 'node:assert/strict';
import { pushTab, popTab, createBackRegistry, createBackGuard, TRAIL_MAX } from './backStack.mjs';

// ── tab trail ──
function walk(steps, start = 'overview') {
  let current = start;
  let trail = [];
  for (const s of steps) { trail = pushTab(trail, current, s); current = s; }
  return { current, trail };
}
function backs(state, n) {
  let { current, trail } = state;
  const seen = [];
  for (let i = 0; i < n; i++) {
    const r = popTab(trail, current);
    if (!r) { seen.push(null); break; }
    seen.push(r.tab); current = r.tab; trail = r.trail;
  }
  return seen;
}

test('Today → Eat → Settings: back returns to Eat, then Today, then leaves', () => {
  const s = walk(['nutrition', 'settings']);
  assert.deepEqual(backs(s, 3), ['nutrition', 'overview', null]);
});

test('Settings opened from Train goes back to Train, not to Today', () => {
  assert.deepEqual(backs(walk(['workout', 'settings']), 1), ['workout']);
});

test('going to Today clears the trail: back from Today leaves', () => {
  const s = walk(['nutrition', 'workout', 'overview']);
  assert.deepEqual(s.trail, []);
  assert.deepEqual(backs(s, 1), [null]);
});

test('returning to a tab that is already in the trail does not stack a copy', () => {
  // Today → Eat → Train → Eat
  const s = walk(['nutrition', 'workout', 'nutrition']);
  assert.deepEqual(s.trail, ['overview']);
  assert.deepEqual(backs(s, 2), ['overview', null]);
});

test('tapping the tab you are on changes nothing', () => {
  const s = walk(['nutrition', 'nutrition']);
  assert.deepEqual(s.trail, ['overview']);
});

test('a tab reached with an empty trail still backs out to Today', () => {
  // e.g. the app opened straight on the workout tab (after onboarding)
  assert.deepEqual(popTab([], 'workout'), { tab: 'overview', trail: [] });
  assert.equal(popTab([], 'overview'), null);
});

test('the trail is capped', () => {
  let trail = [];
  let current = 'overview';
  const tabs = Array.from({ length: 60 }, (_, i) => `t${i}`);
  for (const t of tabs) { trail = pushTab(trail, current, t); current = t; }
  assert.equal(trail.length, TRAIL_MAX);
  assert.equal(trail[trail.length - 1], 't58');
});

test('pushTab never mutates its input', () => {
  const trail = ['overview'];
  pushTab(trail, 'nutrition', 'workout');
  assert.deepEqual(trail, ['overview']);
});

// ── layers ──
test('the newest layer gets the press first; a layer that says false passes it on', () => {
  const reg = createBackRegistry();
  const log = [];
  reg.register(() => { log.push('nav'); });
  reg.register(() => { log.push('sheet'); return false; });
  assert.equal(reg.handle(), true);
  assert.deepEqual(log, ['sheet', 'nav']);
});

test('only the top layer closes: a sheet over a screen closes first, then the screen', () => {
  const reg = createBackRegistry();
  const state = { screen: true, sheet: true };
  reg.register(() => { if (!state.screen) return false; state.screen = false; });
  reg.register(() => { if (!state.sheet) return false; state.sheet = false; });
  assert.equal(reg.handle(), true);
  assert.deepEqual(state, { screen: true, sheet: false });
  assert.equal(reg.handle(), true);
  assert.deepEqual(state, { screen: false, sheet: false });
  assert.equal(reg.handle(), false);
});

test('an unregistered layer is no longer asked; empty registry handles nothing', () => {
  const reg = createBackRegistry();
  let asked = 0;
  const off = reg.register(() => { asked++; });
  off();
  assert.equal(reg.size, 0);
  assert.equal(reg.handle(), false);
  assert.equal(asked, 0);
  off(); // twice is harmless
});

// ── browser back guard ──
function fakeWindow() {
  // A tiny session history: entries[idx] is the current one. back() fires popstate (synchronously
  // here — the guard must not care about the delay).
  const entries = [{ state: { idx: 0 } }];
  let idx = 0;
  const listeners = new Set();
  const win = {
    history: {
      get state() { return entries[idx].state; },
      pushState(state) { entries.splice(idx + 1); entries.push({ state }); idx++; },
      back() { if (idx > 0) { idx--; for (const l of [...listeners]) l(); } },
    },
    addEventListener(type, fn) { if (type === 'popstate') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'popstate') listeners.delete(fn); },
  };
  return { win, entries, get idx() { return idx; }, get listeners() { return listeners.size; } };
}

test('guard: arming adds exactly one entry and keeps the page state', () => {
  const f = fakeWindow();
  const g = createBackGuard({ win: f.win, registry: createBackRegistry(), onLeave() {} });
  g.arm(); g.arm();
  assert.equal(f.entries.length, 2);
  assert.equal(f.entries[1].state.idx, 0);       // the router's own state is carried over
  assert.equal(f.entries[1].state.__aretoBackGuard, true);
  assert.equal(g.armed, true);
});

test('guard: a back press that closes something puts the guard back and does not leave', () => {
  const f = fakeWindow();
  const reg = createBackRegistry();
  let open = true;
  reg.register(() => { if (!open) return false; open = false; });
  let left = 0;
  const g = createBackGuard({ win: f.win, registry: reg, onLeave: () => { left++; } });
  g.arm();
  f.win.history.back();            // 1st press: closes the sheet
  assert.equal(open, false);
  assert.equal(left, 0);
  assert.equal(g.armed, true);     // guard is back on top
  assert.equal(f.idx, 1);
  f.win.history.back();            // 2nd press: nothing open → leave
  assert.equal(left, 1);
  assert.equal(g.armed, false);
});

test('guard: after disarm a back press is left alone', () => {
  const f = fakeWindow();
  let left = 0;
  const reg = createBackRegistry();
  let closed = 0;
  reg.register(() => { closed++; });
  const g = createBackGuard({ win: f.win, registry: reg, onLeave: () => { left++; } });
  g.arm();
  g.disarm();
  assert.equal(f.listeners, 0);
  f.win.history.back();
  assert.equal(closed, 0);
  assert.equal(left, 0);
});

test('guard: a failing pushState leaves it disarmed instead of throwing', () => {
  const f = fakeWindow();
  f.win.history.pushState = () => { throw new Error('SecurityError'); };
  const g = createBackGuard({ win: f.win, registry: createBackRegistry(), onLeave() {} });
  g.arm();
  assert.equal(g.armed, false);
});
