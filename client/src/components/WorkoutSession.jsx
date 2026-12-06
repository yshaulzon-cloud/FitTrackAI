import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLang } from '../context/LanguageContext';
import { useUnits } from '../context/UnitsContext';
import { getExerciseCue } from '../lib/exerciseCues';
import { getExerciseVideo, getExerciseVideoSlug } from '../lib/exerciseVideos.mjs';
import VIDEO_EDGES from '../lib/exerciseVideoEdges.json';
import ExerciseSwapSheet from './ExerciseSwapSheet';
import {
  recommend, explain, isAdaptEnabled, markTooHard, restoreTooHard, tooHardAtFor, clearTooHard, easeForSleep,
  prefillSets, planNextTime, sessionsFor, sameRange, isPerHand, loadProfile, MAX_SETS,
} from '../lib/workoutAdapt.mjs';
import useSleepAdvice from '../lib/useSleepAdvice';
import SleepAdviceCard from './SleepAdviceCard';
import { keepOnLeave } from '../lib/sessionKeep.mjs';
import { easierVariant, findExercise, equipmentOk, normalizeUserEquipment } from '../lib/exerciseLibrary.mjs';
import { scrollToTop } from '../lib/scrollTop.mjs';
import { useBackHandler } from '../lib/useBackStack';
import { propagateWeight } from '../lib/setWeight.mjs';
import {
  progressPct, exerciseProgressPct, volumeProgressPct, averagePct, progressTone, progressBadge, progressText,
} from '../lib/workoutProgress.mjs';
import '../styles/adapt-session.css';

const videoFor = (name) => getExerciseVideo(name, import.meta.env.BASE_URL);
// Paints the strip beside the square clip with the clip's own edge colours,
// so the white backdrop and grey floor band run edge to edge.
const backdropFor = (name) => {
  const g = VIDEO_EDGES[getExerciseVideoSlug(name)];
  return g ? { background: g } : undefined;
};

// ─────────────────────────────────────────────────────────────────────
// Live workout session — full-screen tracked workout experience.
//
// Design decisions (vs. the old checkbox-only flow):
// • One exercise in focus at a time — less scrolling mid-set, bigger
//   touch targets, clear "where am I" feeling.
// • Every set is a row prefilled from the user's last performance, so
//   the common case is a single tap (✓) per set.
// • Completing a set auto-starts a rest timer sized to the exercise
//   type (compound 90s / isolation 60s / core+cardio 45s).
// • Session state persists to localStorage on every change — killing
//   the app mid-workout and reopening resumes exactly where you were.
// • Home mode drops the weight column entirely and supports time-based
//   exercises (plank, cardio) with an inline countdown.
// ─────────────────────────────────────────────────────────────────────

export const ACTIVE_SESSION_KEY = 'areto:activeWorkout';

const MUSCLE_COLORS = {
  'חזה': '#F5698C', 'גב': '#4D9FFF', 'כתפיים': '#FFB648',
  'זרועות': '#8F8AF7', 'רגליים': '#2FE3C2', 'תאומים': '#4D9FFF',
  'ליבה': '#FFB648', 'אירובי': '#2FE3C2', 'כללי': '#7C8798',
};

const CONFETTI_COLORS = ['#F5698C', '#4D9FFF', '#FFB648', '#8F8AF7', '#e879f9', '#2FE3C2'];

function getEnglishName(name) {
  const match = name.match(/\(([^)]+)\)/);
  return match ? match[1] : name;
}
// The name in the UI language: Hebrew part (without "(English)") or the English part.
function exName(name, isHe) {
  const n = String(name || '');
  if (!isHe) return getEnglishName(n);
  return n.replace(/\s*\([^)]*\)\s*$/, '').trim() || n;
}

// Rest length heuristic: big compound lifts need more recovery.
function restSecondsFor(ex) {
  const en = getEnglishName(ex.name).toLowerCase();
  if (/squat|deadlift|bench|press|row|pull up|pull-up|pullup/.test(en)) return 90;
  if (ex.muscleGroup === 'ליבה' || ex.muscleGroup === 'אירובי') return 45;
  return 60;
}

// "8-12" → 10 (mid, rounded); "12" → 12. Fallback 10.
function suggestReps(repsStr) {
  if (!repsStr) return 10;
  const m = String(repsStr).match(/(\d+)\s*-\s*(\d+)/);
  if (m) return Math.round((parseInt(m[1]) + parseInt(m[2])) / 2);
  const single = String(repsStr).match(/(\d+)/);
  return single ? parseInt(single[1]) : 10;
}

// Time-based exercise detection + target seconds.
// "20-30 דק" → minutes; "30-60 שנ" → seconds; plank defaults to 45s.
function timeTargetFor(ex) {
  const reps = String(ex.reps || '');
  const name = ex.name || '';
  const isTime = /דק|שנ|min|sec/i.test(reps) || /פלאנק|plank|zone 2|hiit|הליכה/i.test(name);
  if (!isTime) return null;
  const m = reps.match(/(\d+)\s*(?:-\s*(\d+))?/);
  const val = m ? parseInt(m[2] || m[1]) : null;
  if (/דק|min/i.test(reps) && val) return val * 60;
  if (/שנ|sec/i.test(reps) && val) return val;
  if (/פלאנק|plank/i.test(name)) return 45;
  return val ? val * 60 : 60;
}

function fmtClock(totalSec) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Build the initial per-exercise session state from the plan.
function initExercises(planExercises, location) {
  return planExercises.map((ex) => {
    const timeTarget = location === 'home' ? timeTargetFor(ex) : (timeTargetFor(ex) ? timeTargetFor(ex) : null);
    const mode = timeTarget ? 'time' : 'reps';
    const count = Math.max(1, ex.sets || 3);
    return {
      name: ex.name,
      muscleGroup: ex.muscleGroup || 'כללי',
      targetReps: ex.reps || '',
      mode,
      timeTarget: timeTarget || null,
      sets: Array.from({ length: mode === 'time' ? 1 : count }, () => ({
        weight: null,
        reps: suggestReps(ex.reps),
        durationSec: timeTarget || null,
        done: false,
      })),
    };
  });
}

// Prefill one exercise from its history (task 1): only the latest build
// session in the SAME rep range gives weights and reps per set; another range
// gives only the weight (reps stay the screen default); deload / return weeks
// get the lowered weights. A weight already on a set is never overwritten.
function prefillExercise(ex, perf, phase) {
  if (!perf) return ex;
  const rows = prefillSets({ perf, targetReps: ex.targetReps, setCount: ex.sets.length, phase, name: ex.name });
  if (!rows || rows.length === 0) return ex;
  return {
    ...ex,
    sets: ex.sets.map((s, i) => {
      if (s.done) return s;
      const r = rows[Math.min(i, rows.length - 1)] || {};
      if (ex.mode === 'time') return r.durationSec > 0 ? { ...s, durationSec: r.durationSec } : s;
      return { ...s, weight: s.weight ?? r.weight ?? null, reps: r.reps ?? s.reps };
    }),
  };
}

// The sets of the previous workout this one is compared with: the latest build session in the
// SAME rep range; an old server without `recent` falls back to its latest session of any range.
function previousSetsOf(perf, targetReps) {
  if (!perf) return null;
  return Array.isArray(perf.recent) ? (sessionsFor(perf.recent, targetReps).same[0]?.sets || null) : (perf.sets || null);
}

// How a suggestion looks (task 5): 'up' = time to go up (prominent),
// 'calm' = lighter / easier (decrease, too hard, missed, plateau, deload,
// return, short sleep), 'hold' = everything else (same weight, one more, building).
const CALM_CODES = ['tooHard', 'missedTwice', 'missedOnce', 'plateau', 'deload', 'return', 'sleepEase'];
export function suggestionTone(rec) {
  if (!rec) return null;
  const code = rec.reason?.code;
  if (CALM_CODES.includes(code) || ['decrease', 'deload', 'return'].includes(rec.action)) return 'calm';
  if (['increase', 'addSet', 'harder'].includes(rec.action)) return 'up';
  return 'hold';
}

// "42.5 ק״ג לכל יד × 8", "13 חזרות", "65 שנ׳", "4 סטים × 12"
function recLabel(rec, isHe, u) {
  const hand = rec.perHand ? (isHe ? ' לכל יד' : ' per hand') : '';
  if (rec.durationSec > 0 && !(rec.weight > 0)) return isHe ? `${rec.durationSec} שנ׳` : `${rec.durationSec}s`;
  if (rec.action === 'addSet' && rec.sets) return isHe ? `${rec.sets} סטים × ${rec.reps}` : `${rec.sets} sets × ${rec.reps}`;
  if (rec.weight > 0) return `${u.lift(rec.weight)}${hand} × ${rec.reps}`;
  return rec.reps != null ? `${rec.reps} ${isHe ? 'חזרות' : 'reps'}` : '';
}

// Placeholder entries for exercises swapped for their easier variant (C3): the
// "too hard" flag travels with the saved workout. A flagged exercise that was
// still performed in this session gets tooHard: true on its own entry instead.
export function buildExercisePayload(exs) {
  const entries = exs.map((ex) => ({
    name: ex.name,
    muscleGroup: ex.muscleGroup,
    mode: ex.mode,
    sets: ex.sets.filter((s) => s.done).length,
    reps: ex.targetReps,
    setLog: ex.sets.map((s) => ({
      reps: s.reps ?? null,
      weight: s.weight ?? null,
      durationSec: s.durationSec ?? null,
      done: !!s.done,
    })),
  }));
  const flagged = [];
  for (const ex of exs) {
    for (const f of ex.tooHardFor || []) {
      if (!f?.name || flagged.includes(f.name)) continue;
      flagged.push(f.name);
      const own = entries.find((e) => e.name === f.name);
      if (own) { own.tooHard = true; continue; }
      entries.push({
        name: f.name, muscleGroup: f.muscleGroup || 'כללי', mode: f.mode === 'time' ? 'time' : 'reps',
        sets: 0, reps: f.targetReps || '', setLog: [], tooHard: true,
      });
    }
  }
  return { entries, flagged };
}

export function readActiveSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(ACTIVE_SESSION_KEY) || 'null');
    if (!raw || !raw.startedAt || !Array.isArray(raw.exercises)) return null;
    // Discard sessions older than 12h — almost certainly abandoned.
    if (Date.now() - raw.startedAt > 12 * 3600 * 1000) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      return null;
    }
    return raw;
  } catch { return null; }
}

export function clearActiveSession() {
  try { localStorage.removeItem(ACTIVE_SESSION_KEY); } catch { /* ignore */ }
}

export default function WorkoutSession({ planExercises, dayName, location, api, onFinish, onDiscard, restore, userName, userEquipment, onPermanentSwap, onLimitReached, program, userId }) {
  const { lang, tr } = useLang();
  const u = useUnits();
  const isHe = lang === 'he';

  const [exs, setExs] = useState(() =>
    restore?.exercises || initExercises(planExercises, location)
  );
  const [curIdx, setCurIdx] = useState(restore?.curIdx || 0);
  const [startedAt] = useState(restore?.startedAt || Date.now());
  const [elapsed, setElapsed] = useState(() => Math.floor((Date.now() - (restore?.startedAt || Date.now())) / 1000));
  const [rest, setRest] = useState(null); // { total, left, finished? }
  const [transition, setTransition] = useState(null); // { fromIdx, toIdx }
  const [workTimer, setWorkTimer] = useState(null); // { setIdx, left, total }
  const [summary, setSummary] = useState(null); // server result → finish screen
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmExit, setConfirmExit] = useState(false);
  const [lastPerf, setLastPerf] = useState({});
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapUndo, setSwapUndo] = useState(null); // { idx, prev, to, permanent } — shown for a few seconds
  const [swapFeatured, setSwapFeatured] = useState(null); // harder variant shown first in the swap sheet
  // "לא היום": exercise names whose suggestion is hidden for this workout (kept in the snapshot)
  const [dismissed, setDismissed] = useState(() => (Array.isArray(restore?.dismissed) ? restore.dismissed : []));
  const [howOpen, setHowOpen] = useState(false); // "איך זה עובד?" sheet
  const [nextTime, setNextTime] = useState([]); // finish screen "בפעם הבאה" items
  const [xpAnimated, setXpAnimated] = useState(0);
  // Program state comes from the server (C10); an old server sends none → a normal build week.
  const phase = program?.phase || 'build';
  const flagOpts = { userId };
  // Today's sleep log → an approve/skip suggestion; approved = lighter weight suggestions.
  const sleepAdv = useSleepAdvice(api, true);
  const perfApplied = useRef(!!restore);
  const wakeLockRef = useRef(null);
  const touchXRef = useRef(null);
  const xpTimerRef = useRef(null);

  const confetti = useMemo(() => Array.from({ length: 18 }, (_, i) => ({
    left: (i * 5.5) % 100,
    size: 6 + (i % 3) * 3,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    radius: i % 2 === 0 ? '2px' : '50%',
    dur: 2.5 + (i % 4) * 0.4,
    delay: (i % 6) * 0.3,
  })), []);

  const cur = exs[curIdx];
  const totalSets = exs.reduce((n, e) => n + e.sets.length, 0);
  const doneSets = exs.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0);
  const pct = totalSets ? Math.round((doneSets / totalSets) * 100) : 0;
  const exColor = MUSCLE_COLORS[cur?.muscleGroup] || '#2FE3C2';

  // ── Persist session to localStorage on every meaningful change ──
  useEffect(() => {
    if (summary) return; // finished — storage already cleared
    try {
      localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify({
        exercises: exs, curIdx, startedAt, dayName, location, dismissed,
      }));
    } catch { /* storage unavailable */ }
  }, [exs, curIdx, startedAt, dayName, location, dismissed, summary]);

  // ── Elapsed clock — stops when summary (finish screen) is shown ──
  useEffect(() => {
    if (summary) return;
    const iv = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(iv);
  }, [startedAt, summary]);

  // ── Keep the screen awake during the session (best-effort) ──
  useEffect(() => {
    let released = false;
    (async () => {
      try {
        wakeLockRef.current = await navigator.wakeLock?.request('screen');
        if (released) wakeLockRef.current?.release();
      } catch { /* unsupported / denied */ }
    })();
    return () => {
      released = true;
      wakeLockRef.current?.release?.();
    };
  }, []);

  useEffect(() => () => clearInterval(xpTimerRef.current), []);

  // ── Rest countdown ──
  useEffect(() => {
    if (!rest) return;
    if (rest.left <= 0) {
      if (!rest.finished) {
        navigator.vibrate?.(300);
        setRest(r => (r ? { ...r, left: 0, finished: true } : null));
      }
      return; // stays open — dismissal is now always explicit, via dismissRest()
    }
    const tm = setTimeout(() => setRest(r => (r ? { ...r, left: r.left - 1 } : null)), 1000);
    return () => clearTimeout(tm);
  }, [rest]);

  // ── Work (time-based) countdown ──
  useEffect(() => {
    if (!workTimer) return;
    if (workTimer.left <= 0) {
      navigator.vibrate?.([200, 100, 200]);
      completeSet(workTimer.setIdx, { autoFromTimer: true });
      setWorkTimer(null);
      return;
    }
    const tm = setTimeout(() => setWorkTimer(w => (w ? { ...w, left: w.left - 1 } : null)), 1000);
    return () => clearTimeout(tm);
  }, [workTimer]); // eslint-disable-line

  // The work timer belongs to one set of one exercise — never carry it over.
  useEffect(() => { setWorkTimer(null); }, [curIdx]);

  // The overlay scrolls itself, so moving to another exercise (or to the finish screen) used to
  // keep whatever scroll position the previous card had — landing at the bottom. Reset it only
  // when the exercise / finish screen changes, never on sheets opening or closing.
  const rootRef = useRef(null);
  useEffect(() => { scrollToTop(rootRef.current); }, [curIdx, !!summary]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Phone / browser back ──
  // The session never closes on a single press without asking: back opens the existing "Leave
  // workout?" dialog (progress is kept), and a second press on that dialog is "Keep training". Sheets
  // opened later are asked first: rest and transition do what their main button does, the swap sheet
  // closes itself (ExerciseSwapSheet registers its own layer). On the finish screen back is "Done".
  useBackHandler(true, () => {
    if (summary) { onFinish(summary, { goHome: true }); return; }
    setConfirmExit(true);
  });
  useBackHandler(confirmExit && !summary, () => { setConfirmExit(false); });
  useBackHandler(howOpen && !summary, () => { setHowOpen(false); });
  useBackHandler(!!rest && !summary, () => { dismissRest(); });
  useBackHandler(!!transition && !summary, () => {
    if (transition) { setCurIdx(transition.toIdx); setTransition(null); }
  });

  // ── Fetch last performance once, prefill empty weights/reps ──
  useEffect(() => {
    (async () => {
      try {
        // Names come from session state (works for both fresh + restored).
        const names = exs.map(e => e.name);
        if (names.length === 0) return;
        const res = await api('/workout/performance', {
          method: 'POST',
          body: JSON.stringify({ names }),
        });
        const perf = res.performances || {};
        // A name without history is stored as null: "fetched, nothing there"
        // (the first-time hint) vs. missing: "not loaded yet" (no hint).
        const known = {};
        for (const n of names) known[n] = perf[n] || null;
        setLastPerf((prev) => ({ ...prev, ...perf, ...known }));
        // A restored session keeps what the user already had on screen.
        if (!perfApplied.current) {
          perfApplied.current = true;
          setExs(prev => prev.map(ex => prefillExercise(ex, perf[ex.name], phase)));
        }
      } catch { /* non-critical */ }
    })();
  }, []); // eslint-disable-line

  // ── Set mutations ──
  function updateSet(setIdx, patch) {
    setExs(prev => prev.map((ex, i) => i !== curIdx ? ex : {
      ...ex,
      sets: ex.sets.map((s, j) => j === setIdx ? { ...s, ...patch } : s),
    }));
  }

  // A weight chosen for one set carries on to the sets after it that are not done yet (reps do
  // not travel): type 40 kg once on set 1 and sets 2–3 show 40; lower set 2 to 35 and set 3 follows.
  function updateWeight(setIdx, weight) {
    setExs(prev => prev.map((ex, i) => (i !== curIdx ? ex : { ...ex, sets: propagateWeight(ex.sets, setIdx, weight) })));
  }

  function completeSet(setIdx, { autoFromTimer = false } = {}) {
    const ex = exs[curIdx];
    const set = ex.sets[setIdx];
    const nowDone = !set.done;
    updateSet(setIdx, { done: nowDone });
    if (nowDone && !autoFromTimer) navigator.vibrate?.(40);
    // A ticked set means the swap can no longer be undone (undo would erase it)
    // and the undo bar must not sit on top of the rest timer that starts below.
    if (nowDone) setSwapUndo(null);
    // A timed set that is ticked by hand must not keep counting down: when it
    // expired it would tick (or untick!) set N of whatever exercise is current.
    if (nowDone) setWorkTimer(null);
    if (nowDone) {
      // Start rest — unless this was the very last set of the last exercise.
      const isLastExercise = curIdx === exs.length - 1;
      const remainingHere = ex.sets.filter((s, j) => j !== setIdx && !s.done).length;
      if (!(isLastExercise && remainingHere === 0)) {
        const secs = restSecondsFor(ex);
        // fromIdx: the exercise this rest follows (the "Back to exercise" button needs it)
        setRest({ total: secs, left: secs, fromIdx: curIdx });
      }
    }
  }

  // One-tap: mark every set in the current exercise done, start rest once.
  function markAllSets() {
    const ex = exs[curIdx];
    const wasAllDone = ex.sets.every(s => s.done);
    setExs(prev => prev.map((e, i) => i !== curIdx ? e : { ...e, sets: e.sets.map(s => ({ ...s, done: true })) }));
    if (wasAllDone) return;
    navigator.vibrate?.(40);
    setSwapUndo(null); // same reason as completeSet: no undo once sets are ticked
    const isLastExercise = curIdx === exs.length - 1;
    if (!isLastExercise) {
      const secs = restSecondsFor(ex);
      setRest({ total: secs, left: secs, fromIdx: curIdx });
    }
  }

  // "Back to exercise" (from the rest sheet or the transition sheet, once an exercise is fully
  // done): close the sheet, return to that exercise and give it one more set to continue with
  // (the last set's numbers, not done) — unless it already has MAX_SETS. The extra set can be
  // taken away with the existing "− Set". Everything lands in `exs`, so it is saved like any edit.
  function backToExercise(fromIdx) {
    setRest(null);
    setTransition(null);
    setSwapUndo(null);
    setCurIdx(fromIdx);
    setExs(prev => prev.map((ex, i) => {
      if (i !== fromIdx || ex.sets.length === 0 || ex.sets.length >= MAX_SETS) return ex;
      const last = ex.sets[ex.sets.length - 1];
      return { ...ex, sets: [...ex.sets, { ...last, done: false }] };
    }));
  }

  // ── Swap the current exercise ────────────────────────────────────────
  // Only before any set of it is ticked, so the log never mixes two exercises.
  // The log records the exercise actually performed (its name is what is saved).
  async function loadPerfFor(name, idx) {
    try {
      const res = await api('/workout/performance', { method: 'POST', body: JSON.stringify({ names: [name] }) });
      const p = res.performances?.[name] || null;
      setLastPerf((prev) => ({ ...prev, [name]: p }));
      if (!p) return;
      setExs((prev) => prev.map((ex, i) => (i !== idx || ex.name !== name ? ex : prefillExercise(ex, p, phase))));
    } catch { /* non-critical */ }
  }

  function openSwap(featured = null) {
    setSwapFeatured(featured);
    setSwapOpen(true);
  }

  function doSwap(alt, { permanent = false } = {}) {
    const idx = curIdx;
    const prevEx = exs[idx];
    if (!prevEx || prevEx.sets.some((st) => st.done)) return;
    const timed = alt.pattern === 'core-hold';
    const reps = timed ? '45-60 שניות' : (prevEx.mode === 'time' ? '12-15' : prevEx.targetReps);
    const fresh = initExercises([{ name: alt.name, sets: prevEx.sets.length, reps, muscleGroup: alt.muscle }], location)[0];
    // Choosing the easier version is the "too hard" signal for the exercise it
    // replaced (task 4): it goes into the saved workout as a placeholder entry
    // (C3), carried along by later swaps of this slot. Undo puts `prevEx` back
    // whole, so the record disappears with it.
    const carried = Array.isArray(prevEx.tooHardFor) ? prevEx.tooHardFor : [];
    const tooHardFor = alt.isEasier
      ? [...carried.filter((f) => f.name !== prevEx.name), { name: prevEx.name, muscleGroup: prevEx.muscleGroup, targetReps: prevEx.targetReps, mode: prevEx.mode }]
      : carried;
    const next = tooHardFor.length ? { ...fresh, tooHardFor } : fresh;
    setExs((prev) => prev.map((e, i) => (i === idx ? next : e)));
    setWorkTimer(null);
    // Keep the old local flag so Undo can put it back.
    const flag = alt.isEasier ? { name: prevEx.name, was: tooHardAtFor(prevEx.name, flagOpts) } : null;
    if (alt.isEasier) markTooHard(prevEx.name, flagOpts);
    setSwapUndo({ idx, prev: prevEx, to: alt.name, permanent, flag });
    setSwapOpen(false);
    setSwapFeatured(null);
    if (permanent && onPermanentSwap) onPermanentSwap(prevEx.name, alt);
    loadPerfFor(alt.name, idx);
  }

  function undoSwap() {
    if (!swapUndo) return;
    const { idx, prev, to, permanent, flag } = swapUndo;
    if (flag) restoreTooHard(flag.name, flag.was, flagOpts);
    setExs((cur0) => cur0.map((e, i) => (i === idx ? prev : e)));
    setSwapUndo(null);
    if (permanent && onPermanentSwap) onPermanentSwap(to, { name: prev.name, muscle: prev.muscleGroup });
  }

  useEffect(() => {
    if (!swapUndo) return undefined;
    const tm = setTimeout(() => setSwapUndo(null), 9000);
    return () => clearTimeout(tm);
  }, [swapUndo]);

  // Dismiss the rest sheet — via timeout ("Start set") or manual skip. If the
  // exercise that just finished is fully done and isn't the last one, hand
  // off to the transition sheet instead of silently landing on the next card.
  function dismissRest() {
    setRest(null);
    const ex = exs[curIdx];
    if (ex && ex.sets.every(s => s.done) && curIdx < exs.length - 1) {
      setTransition({ fromIdx: curIdx, toIdx: curIdx + 1 });
    }
  }

  function adjustRest(delta) {
    setRest(r => {
      if (!r) return null;
      if (delta < 0) {
        const dec = Math.min(-delta, r.left);
        return { ...r, left: r.left - dec, total: r.total - dec };
      }
      return { ...r, left: r.left + delta, total: r.total + delta };
    });
  }

  // Smart suggestion → the sets not done yet (weight, reps, hold time). An
  // "add a set" suggestion (D7) also adds sets up to rec.sets. Only on a tap.
  function applySuggestion(rec) {
    if (!rec) return;
    setExs(prev => prev.map((e, i) => {
      if (i !== curIdx) return e;
      let sets = e.sets;
      const want = Math.min(MAX_SETS, Number(rec.sets) || 0);
      if (e.mode === 'reps' && want > sets.length) {
        const last = sets[sets.length - 1];
        sets = [...sets, ...Array.from({ length: want - sets.length }, () => ({ ...last, done: false }))];
      }
      return {
        ...e,
        sets: sets.map(s => (s.done ? s : {
          ...s,
          weight: rec.weight > 0 ? rec.weight : s.weight,
          reps: rec.reps ?? s.reps,
          durationSec: rec.durationSec > 0 ? rec.durationSec : s.durationSec,
        })),
      };
    }));
  }

  function dismissSuggestion(name) {
    setDismissed((d) => (d.includes(name) ? d : [...d, name]));
  }

  // Swipe left/right to move between exercises.
  // A swipe only counts when it is clearly horizontal (so vertical scrolling of
  // the set list never changes exercise) and does not start on a field or button
  // (so editing weight / reps or dragging a control never changes exercise).
  function onTouchStart(e) {
    if (e.touches.length !== 1 || e.target.closest?.('input, textarea, select, button, video, [role="slider"]')) {
      touchXRef.current = null;
      return;
    }
    touchXRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
  function onTouchEnd(e) {
    const start = touchXRef.current;
    touchXRef.current = null;
    if (!start || rest || transition || confirmExit) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    // dx < 0 is a swipe toward the physical left = next exercise (same in RTL:
    // the swipe gesture is physical, like a carousel)
    if (dx < 0) setCurIdx(i => Math.min(exs.length - 1, i + 1));
    else setCurIdx(i => Math.max(0, i - 1));
  }

  const addSet = useCallback(() => {
    setExs(prev => prev.map((ex, i) => {
      if (i !== curIdx) return ex;
      const last = ex.sets[ex.sets.length - 1];
      return { ...ex, sets: [...ex.sets, { ...last, done: false }] };
    }));
  }, [curIdx]);

  const removeSet = useCallback(() => {
    setExs(prev => prev.map((ex, i) => {
      if (i !== curIdx || ex.sets.length <= 1) return ex;
      return { ...ex, sets: ex.sets.slice(0, -1) };
    }));
  }, [curIdx]);

  // ── Finish ──
  async function handleFinish() {
    setSaving(true);
    setError('');
    try {
      const { entries, flagged } = buildExercisePayload(exs);
      const payload = {
        dayName,
        location,
        // The server accepts 1–480; a session left open longer would be rejected forever.
        durationMinutes: Math.min(480, Math.max(1, Math.round(elapsed / 60))),
        exercises: entries,
      };
      const result = await api('/workout/complete', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      clearActiveSession();
      // The "too hard" flags now live in the saved workout (task 4).
      if (flagged.length) clearTooHard(flagged, flagOpts);
      // "בפעם הבאה" (task 5): judged against the program phase of THIS workout
      // (the one we trained in), never the server's post-save state.
      try {
        setNextTime(isAdaptEnabled() ? planNextTime({
          exercises: exs.map((ex) => ({ name: ex.name, targetReps: ex.targetReps, mode: ex.mode, sets: ex.sets })),
          performances: lastPerf, phase, location, userEquipment: normalizeUserEquipment(userEquipment),
        }) : []);
      } catch { setNextTime([]); }
      navigator.vibrate?.([100, 60, 100, 60, 200]);
      setSummary(result);
      const xpTarget = result.xp?.xpGained || 0;
      setXpAnimated(0);
      clearInterval(xpTimerRef.current);
      if (xpTarget > 0) {
        let cur = 0;
        xpTimerRef.current = setInterval(() => {
          cur += Math.max(1, Math.round(xpTarget / 20));
          if (cur >= xpTarget) {
            cur = xpTarget;
            clearInterval(xpTimerRef.current);
          }
          setXpAnimated(cur);
        }, 40);
      }
    } catch (err) {
      const msg = err?.message || '';
      if (msg === 'alreadyTrainedToday') setError(tr('workoutSession.alreadyLoggedAWorkoutToday'));
      // The goal sheet explains it; the saved session stays, so it can be saved later.
      else if (msg === 'weeklyLimitReached' && onLimitReached) onLimitReached();
      else setError(tr('t.errorSavingWorkout'));
    } finally {
      setSaving(false);
    }
  }

  // The dialog says "Your progress is saved — you can continue later", so leaving must not delete
  // the saved session when something was done (it used to: QA finding F4). With nothing done there
  // is nothing to resume, so it is dropped as before.
  function handleExit() {
    if (!keepOnLeave(exs)) clearActiveSession();
    onDiscard();
  }

  // ─────────────────────────── Finish screen ───────────────────────────
  if (summary) {
    const vol = summary.totalVolume || 0;
    const xpGained = summary.xp?.xpGained || 0;
    const streak = summary.streak?.currentStreak ?? 0;
    const firstName = (userName || '').trim().split(' ')[0] || '';
    const nextAt = summary.xp?.xpForNextLevel;
    const totalXP = summary.xp?.totalXP;
    const toNextLevel = nextAt != null && totalXP != null ? Math.max(0, nextAt - totalXP) : null;
    const prs = summary.prs || [];
    const doneExercises = exs.filter(e => e.sets.some(s => s.done));
    // Progress against the previous workout. Per exercise: its done sets against the same sets last
    // time (null on a first time). Whole workout: gym → volume against the server's `prevVolume`
    // (same day-type); no volume (home) → the average of the per-exercise numbers; omitted if none.
    const exPct = (ex) => exerciseProgressPct(ex.sets, previousSetsOf(lastPerf[ex.name], ex.targetReps), ex.mode);
    const hasVolume = location === 'gym' && vol > 0;
    const overallPct = hasVolume
      ? volumeProgressPct(vol, summary.prevVolume)
      : averagePct(doneExercises.map(exPct));
    const firstOfKind = hasVolume && !(Number(summary.prevVolume) > 0);
    return (
      <div className="ws-overlay ws-done" ref={rootRef}>
        <div className="ws-done__top">
          <div className="ws-done__check">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--accent)"
                 strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7" />
            </svg>
          </div>
          <h1 className="ws-done__title">
            {tr('workoutSession.greatWork', { v1: firstName ? `, ${firstName}` : '' })}
          </h1>
          <p className="ws-done__sub">
            {dayName ? `${dayName} · ` : ''}{tr('workoutSession.complete')}
          </p>
        </div>

        <div className="ws-done__stats">
          <div className="ws-done__stat">
            <div className="ws-done__stat-value">{Math.max(1, Math.round(elapsed / 60))}</div>
            <div className="ws-done__stat-label">{tr('common.minutes')}</div>
          </div>
          <div className="ws-done__stat">
            <div className="ws-done__stat-value">
              {location === 'gym' && vol > 0 ? u.volume(vol, { withUnit: false }) : doneSets}
            </div>
            <div className="ws-done__stat-label">
              {location === 'gym' && vol > 0 ? `${u.liftLabel} ${tr('common.volume')}` : (tr('t.sets'))}
            </div>
          </div>
          <div className="ws-done__stat ws-done__stat--streak">
            <div className="ws-done__stat-value">
              <span>{streak}</span>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--streak)"
                   strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3c1 3.5 5 5.5 5 9.5a5 5 0 0 1-10 0C7 10 8.5 8.5 9.5 7c.5 1.5 1.3 2.4 2.8 3-.8-2.3-.8-4.7-.3-7z" />
              </svg>
            </div>
            <div className="ws-done__stat-label">{tr('workoutSession.dayStreak')}</div>
          </div>
        </div>

        {overallPct !== null ? (
          <div className={`ws-done__progress ws-done__progress--${progressTone(overallPct)}`}>
            {progressText(overallPct, isHe)}
          </div>
        ) : firstOfKind ? (
          <div className="ws-done__progress ws-done__progress--first">
            {tr('workoutSession.thisIsYourFirstWorkout')}
          </div>
        ) : null}

        {xpGained > 0 && (
          <div className="ws-done__xp">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--violet)"
                 strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 4l1.7 4.6 4.8 1.7-4.8 1.7L12 16.6l-1.7-4.6-4.8-1.7 4.8-1.7z" />
            </svg>
            <span>
              +{xpAnimated} XP
              {toNextLevel != null && ` · ${tr('workoutSession.xpToLevel', { toNextLevel, v1: (summary.xp?.level ?? 1) + 1 })}`}
            </span>
          </div>
        )}

        {prs.length > 0 && (
          <div className="ws-done__prs">
            <div className="ws-done__prs-title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--streak, #FF9A4D)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-3px', marginInlineEnd: 4 }}>
                <path d="M7 4h10v4a5 5 0 0 1-10 0V4z" /><path d="M7 5H4a3 3 0 0 0 3 4M17 5h3a3 3 0 0 1-3 4" /><path d="M12 13v3M9 20h6M10 16.5h4l.5 3.5h-5z" />
              </svg>
              {tr('workoutSession.newRecords')}
            </div>
            {prs.map((pr, i) => (
              <div className="ws-done__pr" key={i}>
                <span>{isHe ? pr.name : getEnglishName(pr.name)}</span>
                <strong>{u.lift(pr.weight)}</strong>
              </div>
            ))}
          </div>
        )}

        {nextTime.length > 0 && (
          <div className="ad-next">
            <div className="ad-next__title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
              {tr('workoutSession.nextTime')}
            </div>
            {nextTime.map((it) => {
              const nm = isHe ? exName(it.name, true) : getEnglishName(it.name);
              let what;
              if (it.kind === 'harder') what = tr('workoutSession.try', { v1: exName(it.harder?.name, true), v2: getEnglishName(it.harder?.name || '') });
              else if (it.kind === 'oneMore') what = tr('workoutSession.oneMoreSessionLikeThis');
              else what = recLabel({ ...it, action: it.sets ? 'addSet' : 'increase' }, isHe, u);
              if (it.kind === 'oneMore' && !(it.weight > 0)) what = tr('workoutSession.oneMoreSessionLikeThis2');
              return (
                <div className={`ad-next__row ad-next__row--${it.kind}`} key={it.name}>
                  <span className="ad-next__name">{nm}</span>
                  <span className="ad-next__what">{what}</span>
                </div>
              );
            })}
          </div>
        )}

        {doneExercises.length > 0 && (
          <div className="ws-done__summary">
            {doneExercises.map((ex, i) => {
              const done = ex.sets.filter(s => s.done);
              const top = done.reduce((m, s) => (s.weight || 0) > (m?.weight || 0) ? s : m, done[0]);
              const p = exPct(ex);
              return (
                <div className="ws-done__ex" key={i}>
                  <span className="ws-done__ex-dot" style={{ background: MUSCLE_COLORS[ex.muscleGroup] || 'var(--accent)' }} />
                  <span className="ws-done__ex-name">{isHe ? ex.name : getEnglishName(ex.name)}</span>
                  <span className="ws-done__ex-detail" dir="ltr">
                    {ex.mode === 'time'
                      ? fmtClock(done.reduce((n, s) => n + (s.durationSec || 0), 0))
                      : `${done.length}×${top?.reps || '—'}${top?.weight ? ` @ ${u.lift(top.weight, { withUnit: false })}` : ''}`}
                  </span>
                  {p !== null && (
                    <span className={`ws-pct ws-pct--${progressTone(p)}`} dir="ltr" aria-label={progressText(p, isHe)}>
                      {progressBadge(p)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="ws-done__cta">
          {/* Only "Done" (which goes back home) — the server allows one workout per calendar day
              (POST /workout/complete rejects a second with alreadyTrainedToday),
              so a "start another workout" option here would just lead to an error. */}
          <button type="button" className="ws-live__primary" style={{ width: '100%' }} onClick={() => onFinish(summary, { goHome: true })}>
            {tr('workoutSession.done')}
          </button>
        </div>
      </div>
    );
  }

  // ─────────────────────────── Active session ───────────────────────────
  if (!cur) return null;
  const primaryName = isHe ? cur.name : getEnglishName(cur.name);
  const perf = lastPerf[cur.name] || null;
  // undefined = history not loaded yet (no first-time hint while loading)
  const perfKnown = Object.prototype.hasOwnProperty.call(lastPerf, cur.name);
  // D5 plateau for this exercise (and range, when the server says which) — from the server's program.
  const onPlateau = (program?.plateau?.exercises || []).some((p) => p && p.name === cur.name
    && (!p.targetReps || !cur.targetReps || sameRange(p.targetReps, cur.targetReps)));
  // Progression suggestion from the user's own history (can be switched off in Settings).
  let baseRec = null;
  if (isAdaptEnabled() && perfKnown) {
    try {
      baseRec = recommend({
        recent: perf?.recent || (perf ? [{ date: perf.date, sets: perf.sets }] : []),
        targetReps: cur.targetReps,
        tooHardAt: tooHardAtFor(cur.name, flagOpts),
        name: cur.name,
        mode: cur.mode,
        location,
        userEquipment: normalizeUserEquipment(userEquipment),
        phase,
        plateau: onPlateau,
        setCount: cur.sets.length,
      });
    } catch { baseRec = null; }
  }
  // A short night the user approved: the suggestion is one weight step lighter
  // (still just a suggestion — nothing is applied until it is tapped).
  const adaptRec0 = sleepAdv.easeOn ? easeForSleep(baseRec, cur.name) : baseRec;
  // "לא היום" hides it for the rest of this workout.
  const adaptRec = adaptRec0 && !dismissed.includes(cur.name) ? adaptRec0 : null;
  const tone = suggestionTone(adaptRec);
  // "פעם קודמת" (task 5): the latest build session in TODAY's range; an old
  // server without `recent` falls back to the latest session of any range.
  const lastSets = previousSetsOf(perf, cur.targetReps);
  const perHand = isPerHand(cur.name);
  const handTxt = tr('workoutSession.perHand');
  const curSetIdx = cur.sets.findIndex(s => !s.done);
  const allDone = exs.every(e => e.sets.every(s => s.done));
  const restSecs = restSecondsFor(cur);

  // Set rows are read-only here: the numbers come from the last-performance
  // prefill, so a set is one tap rather than four.
  const setDetail = (s) => {
    if (cur.mode === 'time') return fmtClock(s.durationSec || 60);
    const reps = s.reps ?? suggestReps(cur.targetReps);
    return s.weight
      ? `${reps} × ${u.lift(s.weight)}${perHand ? ` ${handTxt}` : ''}`
      : `${reps} ${tr('common.reps')}`;
  };

  // The single CTA walks the plan: finish this set, roll onto the next
  // exercise when this one runs out, and become "finish" at the very end.
  function handleSetCta() {
    if (allDone) { handleFinish(); return; }
    const nextUnfinished = (from) => exs.findIndex((e, i) => i > from && e.sets.some(s => !s.done));
    if (curSetIdx === -1) {
      const n = nextUnfinished(curIdx);
      setCurIdx(n === -1 ? exs.findIndex(e => e.sets.some(s => !s.done)) : n);
      return;
    }
    completeSet(curSetIdx);
    const remaining = cur.sets.filter((s, j) => j !== curSetIdx && !s.done).length;
    if (remaining === 0) {
      const n = nextUnfinished(curIdx);
      if (n !== -1) setCurIdx(n);
    }
  }

  const openTutorialFor = (name) => window.open(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(getEnglishName(name) + ' exercise tutorial form')}`,
    '_blank',
  );
  const openTutorial = () => openTutorialFor(cur.name);

  return (
    <div className="ws-overlay ws-live" ref={rootRef}>
      {/* Header: elapsed pill · position · exit */}
      <div className="ws-live__head">
        <div className="ws-live__clock" dir="ltr">
          <ClockIcon color="var(--accent)" />
          <span>{fmtClock(elapsed)}</span>
        </div>
        <span className="ws-live__pos">
          {tr('workoutSession.exerciseOf', { v1: curIdx + 1, length: exs.length })}
        </span>
        <button type="button" className="ws-live__x" onClick={() => setConfirmExit(true)} aria-label={tr('workoutSession.exit')}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {/* Exit confirm */}
      {confirmExit && (
        <div className="ws-confirm">
          <div className="ws-confirm__box">
            <div className="ws-confirm__title">{tr('workoutSession.leaveWorkout')}</div>
            <div className="ws-confirm__sub">{tr('workoutSession.yourProgressIsSavedYou')}</div>
            <div className="ws-confirm__actions">
              <button type="button" className="ws-btn-danger" onClick={handleExit}>{tr('workoutSession.leave')}</button>
              <button type="button" className="ws-btn-ghost" onClick={() => setConfirmExit(false)}>{tr('workoutSession.keepTraining')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Short night, not answered yet: ask once, right where the weights are chosen */}
      {sleepAdv.advice.level === 'adjust' && sleepAdv.choice === null && (
        <div style={{ marginTop: 12 }}>
          <SleepAdviceCard compact advice={sleepAdv.advice} choice={sleepAdv.choice} onChoose={sleepAdv.choose} adaptOff={!isAdaptEnabled()} />
        </div>
      )}

      {/* Exercise card: demo clip, the prescription, then the set rows */}
      <div className="ws-live__card" key={curIdx} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {videoFor(cur.name) ? (
          <div className="ws-live__video" style={backdropFor(cur.name)}>
            <DemoVideo src={videoFor(cur.name)} label={primaryName} isHe={isHe} />
            <button type="button" className="ws-live__tutorial" onClick={openTutorial}>
              <YouTubeIcon />
              {tr('workoutSession.fullTutorial')}
            </button>
          </div>
        ) : (
          <button type="button" className="ws-live__demo" onClick={openTutorial}>
            <DumbbellIcon />
            <span>{tr('workoutSession.exerciseDemoVideo')}</span>
          </button>
        )}
        {/* Warm up the next clip so swiping or advancing shows it at once */}
        {exs[curIdx + 1] && videoFor(exs[curIdx + 1].name) && (
          <video className="ws-preload" src={videoFor(exs[curIdx + 1].name)} preload="auto" muted playsInline aria-hidden="true" />
        )}
        <div className="ws-live__card-body">
          <div className="ws-live__name">{primaryName}</div>
          <div className="ws-live__meta">
            {isHe
              ? [
                  `${cur.sets.length} סטים`,
                  cur.mode === 'reps' && cur.targetReps ? `${cur.targetReps} חזרות` : null,
                  `מנוחה ${restSecs} שניות`,
                ].filter(Boolean).join(' · ')
              : [
                  `${cur.sets.length} sets`,
                  cur.mode === 'reps' && cur.targetReps ? `${cur.targetReps} reps` : null,
                  `${restSecs}s rest`,
                ].filter(Boolean).join(' · ')}
          </div>

          {/* Swap / easier version — before the first set of this exercise is ticked */}
          {!cur.sets.some((st) => st.done) && (() => {
            const easier = easierVariant(cur.name, { location });
            const names = exs.map((e) => e.name);
            const showEasier = easier && !names.includes(easier.name) && equipmentOk(easier, normalizeUserEquipment(userEquipment));
            return (
              <div className="ws-live__swaprow">
                {showEasier && (
                  <button type="button" className="ws-live__swapbtn ws-live__swapbtn--easy" onClick={() => doSwap({ ...easier, isEasier: true })}>
                    {tr('common.easierVersion')}
                  </button>
                )}
                <button type="button" className="ws-live__swapbtn" onClick={() => openSwap(null)}>
                  {tr('common.swapExercise')}
                </button>
              </div>
            );
          })()}

          {/* What you did last time, and the nudge past it */}
          {lastSets && lastSets.length > 0 && (() => {
            let text;
            if (cur.mode === 'time') {
              const sec = Math.max(0, ...lastSets.map((s) => Number(s.durationSec) || 0));
              text = `${lastSets.length}×${sec > 0 ? fmtClock(sec) : '—'}`;
            } else {
              // the working (heaviest) set, its reps; sets of different reps are listed one by one
              // ("6, 6, 5, 5"), so "one more rep than last time" (judged on the weakest set) adds up.
              const top = lastSets.reduce((m, s) => ((Number(s.weight) || 0) > (Number(m?.weight) || 0) ? s : m), lastSets[0]);
              const sameLoad = lastSets.every((s) => (Number(s.weight) || 0) === (Number(top?.weight) || 0) && Number(s.reps) > 0);
              const mixed = sameLoad && lastSets.some((s) => Number(s.reps) !== Number(top?.reps));
              text = `${mixed ? lastSets.map((s) => s.reps).join(', ') : `${lastSets.length}×${top?.reps || '—'}`}${top?.weight ? ` @ ${u.lift(top.weight)}${perHand ? ` ${handTxt}` : ''}` : ''}`;
            }
            return (
              <div className="ws-live__last">
                <span>{tr('workoutSession.lastTime')}<strong>{text}</strong></span>
              </div>
            );
          })()}

          {/* Progress against that previous workout, on the sets done so far. Nothing on a first
              workout of this exercise; a drop is worded neutrally, never as "progress". */}
          {(() => {
            const p = lastSets && lastSets.length > 0 ? exerciseProgressPct(cur.sets, lastSets, cur.mode) : null;
            if (p === null) return null;
            return (
              <div className={`ws-live__progress ws-live__progress--${progressTone(p)}`}>
                {progressText(p, isHe)}
              </div>
            );
          })()}

          {adaptRec && (
            <AdaptSuggestion
              rec={adaptRec}
              tone={tone}
              isHe={isHe}
              mode={cur.mode}
              weighted={location === 'gym' && loadProfile(cur.name).equipment !== 'none'}
              canSwap={!cur.sets.some((st) => st.done)}
              harderEx={adaptRec.harder?.name && !exs.some((e) => e.name === adaptRec.harder.name)
                ? findExercise(adaptRec.harder.name) : null}
              onApply={() => applySuggestion(adaptRec)}
              onDismiss={() => dismissSuggestion(cur.name)}
              onSwap={(featured) => openSwap(featured)}
              onHow={() => setHowOpen(true)}
            />
          )}

          {cur.mode === 'reps' && (
            <div className="ws-live__setops">
              <button type="button" className="ws-live__op" onClick={markAllSets}>
                ✓ {tr('workoutSession.markAll')}
              </button>
              <button type="button" className="ws-live__op" onClick={addSet}>+ {tr('workoutSession.set')}</button>
              {cur.sets.length > 1 && (
                <button type="button" className="ws-live__op" onClick={removeSet}>− {tr('workoutSession.set')}</button>
              )}
            </div>
          )}

          <div className="ws-live__sets">
            {cur.sets.map((s, si) => {
              const state = s.done ? 'done' : si === curSetIdx ? 'current' : 'pending';
              // "+6%" beside a weighted set, against the same set last time. A set not done yet is
              // tagged only when it differs from last time (otherwise every row would say 0%).
              const setPct = cur.mode === 'reps' && Number(s.weight) > 0 && lastSets
                ? progressPct(s, lastSets[si], 'reps') : null;
              const showPct = setPct !== null && (s.done || setPct !== 0);
              return (
                <div key={si} className={`ws-live__set ws-live__set--${state}`}>
                  <button
                    type="button"
                    className="ws-live__set-main"
                    onClick={() => completeSet(si)}
                    aria-pressed={s.done}
                  >
                    {state === 'done' ? (
                      <svg className="ws-live__set-mark" width="16" height="16" viewBox="0 0 24 24" fill="none"
                           stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7" />
                      </svg>
                    ) : (
                      <span className="ws-live__set-mark ws-live__set-dot" />
                    )}
                    <span className="ws-live__set-name">{tr('workoutSession.set2', { v1: si + 1 })}</span>
                    <span className="ws-live__set-detail" dir="ltr">{setDetail(s)}</span>
                    {showPct && (
                      <span className={`ws-pct ws-pct--${progressTone(setPct)}`} dir="ltr"
                        aria-label={progressText(setPct, isHe)}>{progressBadge(setPct)}</span>
                    )}
                  </button>

                  {/* Only the set in focus carries the editor: the numbers have
                      to be writable — volume and PRs are computed from them —
                      but four steppers on every row would bury the design. */}
                  {state === 'current' && cur.mode === 'reps' && (
                    <div className="ws-live__edit">
                      {location === 'gym' && (
                        <Stepper
                          label={u.liftLabel}
                          value={u.liftValue(s.weight ?? 0) ?? 0}
                          step={u.liftStep}
                          onChange={(v) => updateWeight(si, u.liftToKg(v) ?? 0)}
                        />
                      )}
                      <Stepper
                        label={tr('common.reps')}
                        value={s.reps ?? suggestReps(cur.targetReps)}
                        step={1}
                        onChange={(v) => updateSet(si, { reps: v })}
                      />
                    </div>
                  )}

                  {state === 'current' && cur.mode === 'time' && (
                    <div className="ws-live__edit">
                      <button
                        type="button"
                        className="ws-live__timer"
                        onClick={() => (workTimer?.setIdx === si
                          ? setWorkTimer(null)
                          : setWorkTimer({ setIdx: si, total: s.durationSec || 60, left: s.durationSec || 60 }))}
                      >
                        {workTimer?.setIdx === si
                          ? `⏸ ${fmtClock(workTimer.left)}`
                          : `▶ ${tr('workoutSession.start')} ${fmtClock(s.durationSec || 60)}`}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* What happens next */}
      <div className="ws-live__note">
        <ClockIcon color="var(--violet)" />
        <span>
          {allDone
            ? (tr('workoutSession.allSetsDoneGreatWork'))
            : (tr('workoutSession.aSRestStartsAutomatically', { restSecs }))}
        </span>
      </div>

      {error && <div className="ws-error">{error}</div>}

      {/* Rest timer sheet + exercise-transition sheet share one scrim */}
      {(rest || transition) && <div className="ws-rest-scrim" />}
      {rest && (
        <div className={`ws-rest${rest.finished ? ' ws-rest--done' : ''}`}>
          <div className="ws-rest__exercise">{primaryName}</div>
          <div className="ws-rest__ring" dir="ltr">
            <svg width="120" height="120" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="52" stroke="rgba(255,255,255,0.08)" strokeWidth="8" fill="none" />
              <circle
                cx="60" cy="60" r="52"
                stroke="#2FE3C2" strokeWidth="8" fill="none" strokeLinecap="round"
                strokeDasharray={rest.finished ? '326.7 326.7' : `${(rest.left / rest.total) * 326.7} 326.7`}
                transform="rotate(-90 60 60)"
                style={{ transition: 'stroke-dasharray 1s linear' }}
              />
              <text x="60" y="68" textAnchor="middle" fontFamily="Heebo" fontSize="26" fontWeight="800" fill="#fff">
                {fmtClock(rest.left)}
              </text>
            </svg>
          </div>
          <div className="ws-rest__label">{rest.finished ? (tr('workoutSession.timeSUp')) : (tr('workoutSession.rest'))}</div>
          <div className="ws-rest__next">
            <span className="ws-rest__next-label">{tr('workoutSession.upNext')}</span>
            <span className="ws-rest__next-value">
              {curSetIdx !== -1
                ? `${tr('workoutSession.set2', { v1: curSetIdx + 1 })} · ${setDetail(cur.sets[curSetIdx])}`
                : exs[curIdx + 1]
                  ? (isHe ? exs[curIdx + 1].name : getEnglishName(exs[curIdx + 1].name))
                  : (tr('workoutSession.lastExercise'))}
            </span>
          </div>
          {rest.finished ? (
            <button type="button" className="ws-live__primary" style={{ width: '100%' }} onClick={dismissRest}>
              {tr('workoutSession.startSet')}
            </button>
          ) : (
            <div className="ws-rest__actions">
              <button type="button" className="ws-chip" onClick={() => adjustRest(-15)}>−15{tr('common.s')}</button>
              <button type="button" className="ws-chip" onClick={() => adjustRest(15)}>+15{tr('common.s')}</button>
              <button type="button" className="ws-chip ws-chip--accent" onClick={dismissRest}>{tr('workoutSession.skip')}</button>
            </div>
          )}
          {/* The exercise this rest follows is fully done: offer a way back to carry on with it */}
          {Number.isInteger(rest.fromIdx) && exs[rest.fromIdx]?.sets.length > 0 && exs[rest.fromIdx].sets.every(s => s.done) && (
            <button type="button" className="ws-back-ex" onClick={() => backToExercise(rest.fromIdx)}>
              {tr('workoutSession.backToExercise')}
            </button>
          )}
        </div>
      )}

      {/* Exercise-transition sheet — shown after dismissRest() when the just-
          finished exercise is fully done and it isn't the last one. */}
      {transition && (() => {
        const fromEx = exs[transition.fromIdx];
        const toEx = exs[transition.toIdx];
        return (
          <div className="ws-transition">
            <div className="ws-transition__check">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
            </div>
            <div className="ws-transition__title">{tr('workoutSession.complete2', { name: fromEx.name, v1: getEnglishName(fromEx.name) })}</div>
            <div className="ws-transition__next">
              {videoFor(toEx.name) && (
                <div className="ws-transition__video" style={backdropFor(toEx.name)}>
                  <DemoVideo src={videoFor(toEx.name)} label={isHe ? toEx.name : getEnglishName(toEx.name)} isHe={isHe} />
                </div>
              )}
              <div className="ws-transition__next-label">{tr('workoutSession.upNext')}</div>
              <div className="ws-transition__next-name">
                <span className="ws-transition__dot" style={{ background: MUSCLE_COLORS[toEx.muscleGroup] || 'var(--accent)' }} />
                {isHe ? toEx.name : getEnglishName(toEx.name)}
              </div>
              <div className="ws-transition__next-meta" dir="ltr">
                {isHe
                  ? [`${toEx.sets.length} סטים`, toEx.mode === 'reps' && toEx.targetReps ? `${toEx.targetReps} חזרות` : null].filter(Boolean).join(' · ')
                  : [`${toEx.sets.length} sets`, toEx.mode === 'reps' && toEx.targetReps ? `${toEx.targetReps} reps` : null].filter(Boolean).join(' · ')}
              </div>
              <div className="ws-transition__next-cue">{getExerciseCue(toEx.name, isHe)}</div>
            </div>
            <div className="ws-transition__actions">
              <button type="button" className="ws-live__primary" style={{ width: '100%' }} onClick={() => { setCurIdx(transition.toIdx); setTransition(null); }}>
                {tr('workoutSession.startExercise')}
              </button>
              <button type="button" className="ws-transition__demo" onClick={() => openTutorialFor(toEx.name)}>
                {tr('workoutSession.watchDemoOnYoutube')}
              </button>
              <button type="button" className="ws-back-ex" onClick={() => backToExercise(transition.fromIdx)}>
                {tr('workoutSession.backToExercise')}
              </button>
            </div>
          </div>
        );
      })()}

      {swapOpen && (
        <ExerciseSwapSheet
          exerciseName={cur.name}
          inSession={exs.map((e) => e.name)}
          equipment={userEquipment}
          location={location}
          allowPermanent={!!onPermanentSwap}
          featured={swapFeatured}
          isHe={isHe}
          onPick={(alt, opts) => doSwap(alt, opts)}
          onClose={() => { setSwapOpen(false); setSwapFeatured(null); }}
        />
      )}

      {howOpen && <HowItWorksSheet isHe={isHe} onClose={() => setHowOpen(false)} />}
      {/* Never over the rest timer / transition sheet (the undo bar sits above them in z-order). */}
      {swapUndo && !rest && !transition && (
        <div className="ws-undo" role="status">
          <span>{tr('workoutSession.swappedTo')}{isHe ? getEnglishName(swapUndo.to) === swapUndo.to ? swapUndo.to : swapUndo.to.replace(/\s*\(.*\)\s*$/, '') : getEnglishName(swapUndo.to)}</span>
          <button type="button" onClick={undoSwap}>{tr('common.undo')}</button>
        </div>
      )}

      {/* Finish early sits beside the set CTA; it needs at least one logged set
          to have anything worth saving. */}
      <div className="ws-live__cta">
        <button type="button" className="ws-live__early" onClick={handleFinish} disabled={saving || doneSets === 0}>
          {saving ? (tr('t.saving')) : (tr('workoutSession.finishEarly'))}
        </button>
        <button type="button" className="ws-live__primary" onClick={handleSetCta} disabled={saving}>
          {allDone
            ? (tr('workoutSession.finishWorkout'))
            : (tr('workoutSession.setComplete'))}
        </button>
      </div>
    </div>
  );
}

// "בחר משקל…" for a loaded exercise (the lib's firstEver sentence); a
// bodyweight move or a home session (no weight column) gets the reps version.
function firstHint(rec, isHe, weighted, mode, fmtLift) {
  const max = rec.reason?.max ?? null;
  if (mode === 'time' || weighted) {
    return explain({ ...rec, reason: { code: 'firstEver', max, ...(mode === 'time' ? { kind: 'time' } : {}) } }, isHe, fmtLift);
  }
  if (max == null) return isHe ? 'עבוד בקצב שבו יישארו לך 2–3 חזרות בבטן. מהאימון הבא נציע לבד.' : "Work at a pace that leaves 2–3 reps in the tank. From the next workout we'll suggest it for you.";
  return isHe
    ? `נסה להגיע ל-${max} חזרות כשעוד יישארו לך 2–3 בבטן. מהאימון הבא נציע לבד.`
    : `Aim for ${max} reps with 2–3 still left in the tank. From the next workout we'll suggest it for you.`;
}

// The live suggestion (tasks 2, 3, 5). Three looks by `tone`: 'up' (time to go
// up, prominent), 'hold' (neutral), 'calm' (lighter / easier, not alarming).
// Nothing changes until the user taps the tag.
function AdaptSuggestion({ rec, tone, isHe, mode, weighted, canSwap, harderEx, onApply, onDismiss, onSwap, onHow }) {
  const { tr } = useLang();
  const u = useUnits();
  const code = rec.reason?.code;
  const howLink = (
    <button type="button" className="ad-link" onClick={onHow}>{tr('workoutSession.howDoesThisWork')}</button>
  );

  // First time ever: guidance only, no button.
  if (rec.action === 'first') {
    return (
      <div className="ad-sug ad-sug--first">
        <p className="ad-sug__why">{firstHint(rec, isHe, weighted, mode, u.lift)}</p>
        <div className="ad-sug__links">{howLink}</div>
      </div>
    );
  }

  const isHarder = rec.action === 'harder';
  const label = recLabel(rec, isHe, u);
  let why;
  // A short night (sleepEase) keeps its own reason: the lighter weight must be explained.
  if (rec.firstInRange && rec.action === 'hold' && code !== 'sleepEase') why = firstHint(rec, isHe, weighted, mode, u.lift);
  else if (isHarder && harderEx && canSwap) why = explain(rec, isHe, u.lift).split('. ')[0]; // the button says the rest
  else why = explain(rec, isHe, u.lift);
  const swapLink = canSwap && (code === 'plateau' || code === 'atMax');

  return (
    <div className={`ad-sug ad-sug--${tone}`}>
      {rec.firstInRange && (
        <span className="ad-sug__note">{tr('workoutSession.firstTimeInThisRange')}</span>
      )}
      {isHarder ? (
        harderEx && canSwap ? (
          <button type="button" className="ad-tag ad-tag--up" onClick={() => onSwap(harderEx)}>
            <UpIcon />
            <span>{tr('workoutSession.tryAHarderVersion', { v1: exName(harderEx.name, true), v2: getEnglishName(harderEx.name) })}</span>
          </button>
        ) : null
      ) : label ? (
        <button type="button" className={`ad-tag ad-tag--${tone}`} onClick={onApply}
                aria-label={tr('workoutSession.applySuggestion', { label })}>
          {tone === 'up' ? <UpIcon /> : tone === 'calm' ? <EaseIcon /> : <SparkIcon />}
          <span>{tone === 'up' ? (tr('workoutSession.timeToGoUp', { label })) : label}</span>
        </button>
      ) : null}
      {why && <p className="ad-sug__why">{why}</p>}
      <div className="ad-sug__links">
        {swapLink && (
          <button type="button" className="ad-link" onClick={() => onSwap(null)}>
            {tr('workoutSession.swapToASimilarOne')}
          </button>
        )}
        {howLink}
        <button type="button" className="ad-link ad-link--quiet" onClick={onDismiss}>{tr('workoutSession.notToday')}</button>
      </div>
    </div>
  );
}

// "איך זה עובד?" — two plain lines, no promises (R1, R5).
function HowItWorksSheet({ isHe, onClose }) {
  const { tr } = useLang();
  return (
    <>
      <div className="sw-scrim" onClick={onClose} />
      <div className="sw-sheet ad-how" role="dialog" aria-modal="true" aria-label={tr('workoutSession.howDoesThisWork')}>
        <div className="sw-sheet__grab" aria-hidden="true" />
        <div className="sw-sheet__title">{tr('workoutSession.howDoesThisWork')}</div>
        <ul className="ad-how__list">
          <li>
            <span className="ad-how__code">R1</span>
            <span>{tr('workoutSession.whenYouReachTheTop')}</span>
          </li>
          <li>
            <span className="ad-how__code">R5</span>
            <span>{tr('workoutSession.everyFewWeeksThereIs')}</span>
          </li>
        </ul>
        <button type="button" className="sw-close" onClick={onClose}>{tr('common.gotIt')}</button>
      </div>
    </>
  );
}

function UpIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}
function SparkIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4l1.7 4.6 4.8 1.7-4.8 1.7L12 16.6l-1.7-4.6-4.8-1.7 4.8-1.7z" />
    </svg>
  );
}
function EaseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 9c3 0 4 6 7 6s4-6 7-6" />
    </svg>
  );
}

function Stepper({ label, value, step, onChange }) {
  const dec = () => onChange(Math.max(0, Math.round((value - step) * 100) / 100));
  const inc = () => onChange(Math.round((value + step) * 100) / 100);
  return (
    <div className="ws-step">
      <button type="button" className="ws-step__btn" onClick={dec} aria-label={`− ${label}`}>−</button>
      <div className="ws-step__val">
        <span className="ws-step__num">{value}</span>
        <span className="ws-step__unit">{label}</span>
      </div>
      <button type="button" className="ws-step__btn" onClick={inc} aria-label={`+ ${label}`}>+</button>
    </div>
  );
}

// Silent looping demo clip, played from the app bundle (no network wait).
// It always starts on its own — the owner's rule is that nobody should ever
// have to press play. Capacitor's WebView allows autoplay without a gesture
// (Bridge.java sets mediaPlaybackRequiresUserGesture=false), and the clip is
// muted, which every browser allows to autoplay. As a safety net it retries
// whenever it is ready, when the app returns to the foreground, and on the
// next touch anywhere if a play() call was ever refused.
function DemoVideo({ src, label, isHe }) {
  const { tr } = useLang();
  const ref = useRef(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    v.muted = true; // set the property too: the attribute alone is not enough in some WebViews
    const kick = () => {
      if (!v.paused || document.hidden) return;
      const p = v.play();
      if (p && p.catch) p.catch(() => document.addEventListener('pointerdown', kick, { once: true }));
    };
    kick();
    v.addEventListener('canplay', kick);
    v.addEventListener('pause', kick); // e.g. paused by the system — resume
    document.addEventListener('visibilitychange', kick);
    return () => {
      v.removeEventListener('canplay', kick);
      v.removeEventListener('pause', kick);
      document.removeEventListener('visibilitychange', kick);
      document.removeEventListener('pointerdown', kick);
    };
  }, [src]);

  return (
    <div className="ws-demo" role="img" aria-label={tr('workoutSession.exerciseDemo', { label })}>
      <video
        ref={ref}
        className="ws-demo__video"
        src={src}
        muted
        loop
        autoPlay
        playsInline
        preload="auto"
        disablePictureInPicture
        disableRemotePlayback
        controls={false}
      />
    </div>
  );
}

function ClockIcon({ color = 'currentColor' }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="13" r="7" />
      <path d="M12 10v3.5l2.5 1.5M9 3h6" />
    </svg>
  );
}

// Small YouTube mark (red rounded rectangle, white play triangle) so it is clear the
// tutorial link leaves the app. Decorative: the button's text stays its label.
function YouTubeIcon() {
  return (
    <svg className="ws-yt" width="16" height="12" viewBox="0 0 16 12" aria-hidden="true" focusable="false">
      <rect width="16" height="12" rx="3.2" fill="#FF0000" />
      <path d="M6.4 3.4v5.2L10.8 6z" fill="#fff" />
    </svg>
  );
}

function DumbbellIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="var(--text-faint)"
         strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11" />
    </svg>
  );
}
