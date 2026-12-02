import { useState, useEffect } from 'react';
import { useLang } from '../context/LanguageContext';
import WorkoutSession, { readActiveSession, clearActiveSession } from './WorkoutSession';
import { getExerciseCue } from '../lib/exerciseCues';
import { summarizeWorkout, exerciseDetail, wasPerformed, compareWithPrevious, isPlaceholder } from '../lib/workoutHistory.mjs';
import ExerciseSwapSheet from './ExerciseSwapSheet';
import { easierVariant, equipmentOk, normalizeUserEquipment } from '../lib/exerciseLibrary.mjs';
import { toHomeExercises } from '../lib/homeExercises.mjs';
import useSleepAdvice from '../lib/useSleepAdvice';
import SleepAdviceCard from './SleepAdviceCard';
import GoalReachedSheet from './GoalReachedSheet';
import { cycleStatus } from '../lib/workoutCycle.mjs';
import { isAdaptEnabled, sessionsFor, recommend, isPerHand, tooHardAtFor } from '../lib/workoutAdapt.mjs';
import BlockReviewCard from './BlockReviewCard';
import '../styles/program-plan.css';

// Muscle group translations
const muscleGroupMap = {
  'חזה': 'Chest', 'גב': 'Back', 'כתפיים': 'Shoulders', 'זרועות': 'Arms',
  'רגליים': 'Legs', 'תאומים': 'Calves', 'ליבה': 'Core', 'אירובי': 'Cardio', 'כללי': 'General',
};

// Extract English name from "Hebrew (English)" format
function getEnglishName(name) {
  const match = name.match(/\(([^)]+)\)/);
  return match ? match[1] : name;
}

// Get display name based on language
function getExerciseName(name, lang) {
  if (lang === 'he') return name;
  return getEnglishName(name);
}

function fmtClock(totalSec) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getMuscleGroup(group, lang) {
  if (lang === 'he') return group;
  return muscleGroupMap[group] || group;
}

// A day name may carry a trailing "(focus)" — the training emphasis, e.g.
// "פלג גוף עליון (כוח)". We split it off so the title stays clean and the focus
// renders as a small subtitle. Two focuses are pure jargon-noise (RPE codes,
// "Zone 2") and are dropped outright — handled here defensively so plans stored
// before the server cleanup still display clean.
const DAY_FOCUS_NOISE = /^(RPE\b|Zone\s*2)/i;
function splitDay(day) {
  const m = String(day || '').match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (!m) return { base: String(day || ''), focus: null };
  const focus = m[2].trim();
  if (DAY_FOCUS_NOISE.test(focus)) return { base: m[1].trim(), focus: null };
  return { base: m[1].trim(), focus };
}

function translateDay(s, lang) {
  if (lang === 'he') return s;
  return s
    .replace(/יום א'/g, 'Day 1').replace(/יום ב'/g, 'Day 2').replace(/יום ג'/g, 'Day 3')
    .replace(/יום ד'/g, 'Day 4').replace(/יום ה'/g, 'Day 5').replace(/יום ו'/g, 'Day 6')
    .replace('פלג גוף עליון', 'Upper Body').replace('פלג גוף תחתון', 'Lower Body')
    .replace('אירובי קל', 'Light Cardio').replace('ליבה', 'Core')
    .replace('Full Body קל / אירובי', 'Light Full Body / Cardio')
    .replace('Full Body + ליבה', 'Full Body + Core')
    .replace('אירובי קל + ליבה', 'Light Cardio + Core');
}

// The clean day title (no focus annotation), translated.
function getDayName(day, lang) {
  return translateDay(splitDay(day).base, lang);
}

// The focus subtitle (or null): the training emphasis, translated.
function getDayFocus(day, lang) {
  const { focus } = splitDay(day);
  if (!focus) return null;
  if (lang === 'he') return focus;
  return focus.replace('כוח', 'Strength').replace('היפרטרופיה', 'Hypertrophy');
}

// Adjust exercises and sets based on available time
// 60 min = baseline (all exercises, normal sets)
function getExercisesForDuration(exercises, minutes) {
  let adjusted = exercises.map(ex => ({ ...ex }));

  if (minutes <= 30) {
    // Short: only top compound exercises, -1 set each
    adjusted = adjusted.slice(0, Math.max(3, Math.ceil(exercises.length * 0.5)));
    adjusted = adjusted.map(ex => ({ ...ex, sets: Math.max(2, ex.sets - 1) }));
  } else if (minutes <= 45) {
    // Medium-short: most exercises, -1 set each
    adjusted = adjusted.slice(0, Math.max(4, Math.ceil(exercises.length * 0.75)));
    adjusted = adjusted.map(ex => ({ ...ex, sets: Math.max(2, ex.sets - 1) }));
  } else if (minutes <= 60) {
    // Normal: all exercises as planned
  } else if (minutes <= 75) {
    // Longer: all exercises, +1 set each
    adjusted = adjusted.map(ex => ({ ...ex, sets: ex.sets + 1 }));
  } else {
    // Long (90): all exercises, +2 sets each
    adjusted = adjusted.map(ex => ({ ...ex, sets: ex.sets + 2 }));
  }

  return adjusted;
}

const DURATION_OPTIONS = [30, 45, 60, 75, 90];

// Heaviest set of a session (tie → more reps). Same rule as topSet() in
// server/utils/strength.js.
function topOf(sets) {
  let top = null;
  for (const s of sets || []) {
    if (!s) continue;
    const w = s.weight || 0;
    if (!top || w > (top.weight || 0) || (w === (top.weight || 0) && (s.reps || 0) > (top.reps || 0))) top = s;
  }
  return top;
}

// Timed holds / cardio (same detection as timeTargetFor in WorkoutSession).
function isTimedExercise(ex) {
  return /דק|שנ|min|sec/i.test(String(ex?.reps || '')) || /פלאנק|plank|zone 2|hiit|הליכה/i.test(ex?.name || '');
}

// Contract C11 helpers, guarded: a missing or throwing helper (older lib) must
// never break the plan screen, it only hides the extra information.
function safe(fn, fallback) {
  try { return fn(); } catch { return fallback; }
}

// Per user + week: "not now" on the plateau light-week offer (local only).
const deloadOfferKey = (userId, weekStart) => `areto:deloadOffer:dismissed:${userId || 'anon'}:${String(weekStart || '').slice(0, 10)}`;
function readFlag(key) {
  try { return globalThis.localStorage?.getItem(key) === '1'; } catch { return false; }
}
function writeFlag(key) {
  try { globalThis.localStorage?.setItem(key, '1'); } catch { /* private mode: dismiss for this view only */ }
}

// Same palette the live session uses, so a muscle keeps one colour across screens.
const MUSCLE_DOT = {
  'חזה': '#F5698C', 'גב': '#4D9FFF', 'כתפיים': '#FFB648', 'זרועות': '#8F8AF7',
  'רגליים': '#2FE3C2', 'תאומים': '#4D9FFF', 'ליבה': '#FFB648', 'אירובי': '#2FE3C2', 'כללי': '#7C8798',
};

export default function WorkoutPlan({ plan, profile, api, onComplete, workoutHistory, showXP, progressionData, dailyStreak = 0, userName, userId, onGoHome, onOpenGoalSettings, program, onUpdateBody }) {
  const { t, lang } = useLang();
  const isHe = lang === 'he';
  // Long-term program (contract C10, computed on the server). undefined on an
  // old server or before the profile loads: then nothing program-related shows.
  const prog = program && typeof program === 'object' ? program : null;
  const progPhase = prog?.started ? (prog.phase || 'build') : 'build';
  const [programBusy, setProgramBusy] = useState(null); // 'postpone' | 'start' | 'dismiss' | null
  const [programError, setProgramError] = useState('');
  const [deloadOfferHidden, setDeloadOfferHidden] = useState(false);
  // "You've reached your workout goal" sheet: null | { saveFailed }
  const [goalSheet, setGoalSheet] = useState(null);
  const [dayDurations, setDayDurations] = useState({});
  const [completingDay, setCompletingDay] = useState(null);
  const [message, setMessage] = useState('');
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [showTodaySummary, setShowTodaySummary] = useState(false);
  const [homeMode, setHomeMode] = useState(false);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [showExercises, setShowExercises] = useState(false);
  const [perfMap, setPerfMap] = useState({});
  // Live session state: null | { exercises, dayName, location, restore? }
  const [session, setSession] = useState(null);
  const [resumeAvailable, setResumeAvailable] = useState(() => readActiveSession());
  // Exercise swaps for THIS workout only: shown name → { name, muscleGroup }.
  // Applied after the home conversion, so keys are the names on screen.
  const [localSwaps, setLocalSwaps] = useState({});
  const [swapTarget, setSwapTarget] = useState(null); // exercise name whose swap sheet is open

  function withSwaps(list) {
    return list.map((ex) => {
      const sw = localSwaps[ex.name];
      return sw ? { ...ex, name: sw.name, muscleGroup: sw.muscleGroup || ex.muscleGroup } : ex;
    });
  }
  // Record a swap for this workout. If the exercise on screen is itself a
  // replacement, update the entry for the original; swapping back removes it.
  function setLocalSwap(shownName, alt) {
    setLocalSwaps((prev) => {
      const original = Object.keys(prev).find((k) => prev[k].name === shownName) || shownName;
      const next = { ...prev };
      if (alt.name === original) delete next[original];
      else next[original] = { name: alt.name, muscleGroup: alt.muscle };
      return next;
    });
  }
  // "Also in my weekly plan": saved on the profile, applied by the server on top
  // of the generated plan (gym plan only: home names are derived from it).
  async function persistPlanSwap(shownName, alt) {
    const original = Object.keys(localSwaps).find((k) => localSwaps[k].name === shownName) || shownName;
    try {
      await api('/user/plan-swap', { method: 'PUT', body: JSON.stringify({ from: original, to: alt.name, muscleGroup: alt.muscle }) });
      // Reload the profile first so the plan already carries the swap, then drop
      // the local override (dropping it earlier would flash the old exercise).
      if (onComplete) await onComplete();
      setLocalSwaps((prev) => { const n = { ...prev }; delete n[original]; return n; });
    } catch {
      setMessage(isHe ? 'שמירת ההחלפה בתוכנית נכשלה' : "Couldn't save the swap to your plan");
    }
  }

  const days = plan?.days || plan || [];
  // One-day view: render only the active day card. Audit recommendation.
  const safeDayIdx = Math.min(selectedDayIdx, Math.max(0, days.length - 1));
  const visibleDays = days.length > 0 ? [{ ...days[safeDayIdx], __idx: safeDayIdx }] : [];

  // Check if already trained today
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayWorkout = (workoutHistory?.workouts || []).find(
    w => new Date(w.date) >= today
  );
  const alreadyTrainedToday = !!todayWorkout;

  // The cycle the server enforces (7 days from the first workout of a series),
  // shared with the reminders and the home tab.
  const cycle = cycleStatus(workoutHistory, profile?.workoutsPerWeek);
  const maxPerWeek = cycle.goal;
  const cycleDone = cycle.done; // drives the weekly-goal ring and counters
  const weeklyLimitReached = cycle.met;

  // A save the server refused because the cycle is full: say so, and reload so
  // the numbers on the sheet are the server's.
  function showSaveRefused() {
    setGoalSheet({ saveFailed: true });
    if (onComplete) onComplete();
  }

  // Day-tab labels: surface "Upper body" / "Lower body" instead of the
  // generic "Hypertrophy" / "Strength" so the chip describes what the
  // day actually trains. Inferred from the exercises' muscle groups.
  const UPPER_GROUPS = new Set(['חזה', 'גב', 'כתפיים', 'זרועות']);
  const LOWER_GROUPS = new Set(['רגליים', 'תאומים']);
  function bodyPartLabel(day) {
    if (day?.type === 'cardio') return null;
    const groups = (day?.exercises || []).map((e) => e.muscleGroup).filter(Boolean);
    if (groups.length === 0) return null;
    let upper = 0, lower = 0;
    for (const g of groups) {
      if (UPPER_GROUPS.has(g)) upper++;
      else if (LOWER_GROUPS.has(g)) lower++;
    }
    if (upper === 0 && lower === 0) return null;
    if (lower > upper) return lang === 'he' ? 'תחתון' : 'Lower';
    if (upper > lower) return lang === 'he' ? 'עליון' : 'Upper';
    return lang === 'he' ? 'גוף מלא' : 'Full';
  }

  function getDuration(dayName) {
    return dayDurations[dayName] || 60;
  }

  function setDuration(dayName, val) {
    setDayDurations(prev => ({ ...prev, [dayName]: val }));
  }

  // Start a tracked live session from the currently visible day plan.
  function startSession() {
    const day = days[safeDayIdx];
    if (!day) return;
    const duration = getDuration(day.day);
    const baseExercises = withSwaps(homeMode ? toHomeExercises(day.exercises) : day.exercises);
    const visibleExercises = getExercisesForDuration(baseExercises, duration);
    setSession({
      exercises: visibleExercises,
      dayName: day.day,
      location: homeMode ? 'home' : 'gym',
    });
  }

  function resumeSession() {
    const saved = readActiveSession();
    if (!saved) { setResumeAvailable(null); return; }
    setSession({
      exercises: [],
      dayName: saved.dayName,
      location: saved.location || 'gym',
      restore: saved,
    });
  }

  // Quick log — the legacy one-tap path for users who don't want set
  // tracking. Records the planned exercises as-is.
  async function handleComplete(day) {
    const duration = getDuration(day.day);
    const baseExercises = withSwaps(homeMode ? toHomeExercises(day.exercises) : day.exercises);
    const visibleExercises = getExercisesForDuration(baseExercises, duration);
    try {
      const result = await api('/workout/complete', {
        method: 'POST',
        body: JSON.stringify({
          dayName: day.day,
          location: homeMode ? 'home' : 'gym',
          exercises: visibleExercises,
          durationMinutes: duration,
        }),
      });
      if (showXP && result?.xp) showXP(result.xp);
      setMessage(`"${getDayName(day.day, lang)}" ${t.workoutSaved}`);
      setTimeout(() => setMessage(''), 3000);
      setCompletingDay(null);
      onComplete();
    } catch (err) {
      const msg = err?.message || '';
      if (msg === 'alreadyTrainedToday') setMessage(t.alreadyTrainedToday);
      else if (msg === 'weeklyLimitReached') showSaveRefused();
      else setMessage(t.errorSavingWorkout);
      setCompletingDay(null);
    }
  }

  function getYouTubeLinks(exerciseName) {
    const en = getEnglishName(exerciseName);
    // Split on " / " to get multiple exercise names
    const parts = en.split(' / ').map(p => p.trim()).filter(Boolean);
    return parts.map(name => ({
      name,
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(name + ' exercise tutorial form')}`,
    }));
  }

  const isError = message === t.errorSavingWorkout;
  const isWarning = message === t.alreadyTrainedToday;
  const workouts = workoutHistory?.workouts || [];

  const currentDay = days[safeDayIdx];
  const baseExercises0 = currentDay ? withSwaps(homeMode ? toHomeExercises(currentDay.exercises) : currentDay.exercises) : [];
  const adjExercises0 = getExercisesForDuration(baseExercises0, dayDurations[currentDay?.day] || 60);

  // Fetch last-performance data for the current day's exercises so the
  // (read-only) accordion preview can show real suggested weights. Keyed on the
  // names on screen, so a swap (new exercise) loads its own last performance.
  const planNamesKey = adjExercises0.map(ex => ex.name).join('|');
  useEffect(() => {
    const names = adjExercises0.map(ex => ex.name);
    if (names.length === 0) { setPerfMap({}); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await api('/workout/performance', {
          method: 'POST',
          body: JSON.stringify({ names }),
        });
        if (!cancelled) setPerfMap(res.performances || {});
      } catch { /* non-critical */ }
    })();
    return () => { cancelled = true; };
  }, [planNamesKey]); // eslint-disable-line

  // ── Redesign (pre-workout screen) derived values ─────────────────────
  const accentVar = homeMode ? 'var(--violet)' : 'var(--accent)';
  // Raw channels of the same accent, for rgba() tints that can't use var().
  const accentRgb = homeMode ? '143,138,247' : '47,227,194';
  const nowD = new Date();
  const heDows = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'שבת'];
  const dateLabel = isHe
    ? `יום ${heDows[nowD.getDay()]} · ${nowD.getDate()}.${nowD.getMonth() + 1}`
    : nowD.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const dayTitle = currentDay ? getDayName(currentDay.day, lang) : (isHe ? 'תוכנית אימון' : 'Workout plan');
  const muscleChip =[...new Set((currentDay?.exercises || []).map((e) => getMuscleGroup(e.muscleGroup, lang)).filter(Boolean))].slice(0, 3).join(' · ');
  const lastWorkout = workouts[0] || null; // history is sorted newest-first
  const lastVolume = lastWorkout?.totalVolume || 0;
  const lastDurMin = lastWorkout?.durationMinutes || 0;
  // Heaviest logged lift among today's exercises → the PR nudge line.
  let topPr = null;
  for (const ex of adjExercises0) {
    const p = perfMap[ex.name];
    if (p?.bestWeight > 0 && (!topPr || p.bestWeight > topPr.weight)) {
      topPr = { name: isHe ? ex.name : getEnglishName(ex.name), weight: p.bestWeight };
    }
  }
  // Per-exercise "last time" (task 5): the top set of the latest BUILD session
  // in the SAME rep range as today's plan (sessionsFor, C11), never the
  // all-time best (that stays only in topPr above). Without `recent` (very old
  // server) it falls back to the latest session in any range.
  // → null | { first: true } | { text } (already labelled)
  function lastPerf(ex) {
    const p = perfMap[ex.name];
    if (!p) return null;
    const lastLabel = isHe ? 'פעם קודמת' : 'last time';
    let sets;
    if (Array.isArray(p.recent)) {
      const groups = safe(() => sessionsFor(p.recent, ex.reps), null);
      const same = groups?.same || [];
      if (same.length === 0) {
        // Done before, but never in this range (or only in light weeks).
        return groups ? { first: true } : null;
      }
      sets = same[0].sets || [];
    } else {
      sets = p.sets || [];
    }
    const top = topOf(sets);
    if (!top) return null;
    if (top.weight > 0) {
      const hand = safe(() => isPerHand(ex.name), false) ? (isHe ? ' לכל יד' : ' per hand') : '';
      return { text: `${lastLabel} ${top.weight}${isHe ? ' ק״ג' : ' kg'}${hand}` };
    }
    if (top.reps > 0) return { text: `${lastLabel} ${top.reps} ${isHe ? 'חזרות' : 'reps'}` };
    if (top.durationSec > 0) return { text: `${lastLabel} ${Math.round(top.durationSec)}${isHe ? ' שנ׳' : 's'}` };
    return null;
  }

  // "Today: 42.5 kg ↑" (task 5, R1): only when recommend() (C11) says it is
  // time to add weight. A suggestion only: nothing changes until the user
  // confirms it in the live session. Never in a light (deload) or return week.
  const adaptOn = safe(() => isAdaptEnabled(), true);
  const plateauNames = new Set((prog?.plateau?.exercises || []).map((e) => e?.name).filter(Boolean));
  function todayIncrease(ex) {
    if (!adaptOn || progPhase !== 'build' || isTimedExercise(ex)) return null;
    const p = perfMap[ex.name];
    if (!p || !Array.isArray(p.recent) || p.recent.length === 0) return null;
    const rec = safe(() => recommend({
      recent: p.recent,
      targetReps: ex.reps,
      tooHardAt: safe(() => tooHardAtFor(ex.name, { userId }), null),
      name: ex.name,
      mode: 'reps',
      location: homeMode ? 'home' : 'gym',
      userEquipment: profile?.equipment || null,
      phase: progPhase,
      plateau: plateauNames.has(ex.name),
      setCount: ex.sets || null,
    }), null);
    if (!rec || rec.action !== 'increase' || !(rec.weight > 0)) return null;
    const hand = (rec.perHand ?? safe(() => isPerHand(ex.name), false)) ? (isHe ? ' לכל יד' : ' per hand') : '';
    return isHe ? `היום: ${rec.weight} ק״ג${hand} ↑` : `Today: ${rec.weight} kg${hand} ↑`;
  }

  // ── Program actions (C10). Each reloads the profile so the plan and the
  // program come back from the server (the client never recomputes them).
  async function programAction(kind, path, body) {
    if (programBusy) return;
    setProgramBusy(kind);
    setProgramError('');
    try {
      await api(path, { method: 'POST', body: JSON.stringify(body || {}) });
      if (onComplete) await onComplete();
    } catch (err) {
      // C10 sends { message: 'cannotPostpone' | 'noDeloadSuggested' }; api() puts it in err.message
      // (or a Hebrew messageHe, if the server adds one), err.code when the server sets `code`.
      const code = [err?.code, err?.message].find((c) => c === 'cannotPostpone' || c === 'noDeloadSuggested') || '';
      // The summary card and the upgrade sheet show their own error.
      if (kind === 'postpone' || kind === 'start') setProgramError(code === 'cannotPostpone'
        ? (isHe ? 'את השבוע הקל אפשר לדחות פעם אחת בכל בלוק.' : 'The light week can be postponed once per block.')
        : code === 'noDeloadSuggested'
          ? (isHe ? 'כרגע אין הצעה לשבוע קל.' : 'There is no light-week offer right now.')
          : (isHe ? 'השמירה נכשלה. אפשר לנסות שוב.' : "Couldn't save. Try again."));
      throw err;
    } finally {
      setProgramBusy(null);
    }
  }
  // Postponing an accepted early (plateau) light week brings the week back to
  // build, where the server keeps suggesting it while the plateau lasts: the
  // user just said "not this week", so hide that offer for the rest of the week.
  const postponeDeload = () => programAction('postpone', '/user/program/deload', { action: 'postpone' })
    .then(() => { if (prog?.deload?.early) hideDeloadOffer(); })
    .catch(() => {});
  const startDeload = () => programAction('start', '/user/program/deload', { action: 'start' }).catch(() => {});
  // These three throw on failure so the card / sheet can show their own error.
  const dismissReview = () => programAction('dismiss', `/user/program/review/${encodeURIComponent(prog?.review?.blockIndex)}/dismiss`);
  const acceptUpgrade = () => programAction('upgrade', '/user/program/upgrade', { accept: true });
  const laterUpgrade = () => programAction('upgrade', '/user/program/upgrade', { accept: false });

  const offerKey = deloadOfferKey(userId, prog?.weekStart);
  const showDeloadOffer = !!(prog?.started && progPhase === 'build' && prog?.deload?.suggested
    && !deloadOfferHidden && !readFlag(offerKey));
  function hideDeloadOffer() {
    writeFlag(offerKey);
    setDeloadOfferHidden(true);
  }

  // Local date in the user's timezone (a bad tz string must not break the tab).
  function fmtProgramDate(iso) {
    if (!iso) return '';
    const opts = { weekday: 'long', day: 'numeric', month: 'numeric' };
    const loc = isHe ? 'he-IL' : 'en-US';
    try { return new Date(iso).toLocaleDateString(loc, { ...opts, timeZone: profile?.timezone || undefined }); }
    catch { return safe(() => new Date(iso).toLocaleDateString(loc, opts), ''); }
  }

  // Chip + this week's note (task 7). Shown on the ready screen only.
  const programEl = prog && (
    <div>
      {!prog.started ? (
        <div className="pp-line">
          {prog.startsAt
            ? (isHe ? `התוכנית ארוכת הטווח שלך מתחילה ב${fmtProgramDate(prog.startsAt)}. עד אז מתאמנים כרגיל.` : `Your long-term program starts on ${fmtProgramDate(prog.startsAt)}. Until then, train as usual.`)
            : (isHe ? 'התוכנית ארוכת הטווח שלך מתחילה עם האימון הראשון.' : 'Your long-term program starts with your first workout.')}
        </div>
      ) : (
        <div className="pp-chip-row">
          <span className={'pp-chip' + (progPhase === 'deload' ? ' pp-chip--light' : '')}>
            {progPhase === 'return'
              ? (isHe ? `בלוק ${prog.blockIndex} · שבוע חזרה` : `Block ${prog.blockIndex} · Return week`)
              : (isHe ? `בלוק ${prog.blockIndex} · שבוע ${prog.weekInBlock} מתוך ${prog.blockLength}` : `Block ${prog.blockIndex} · Week ${prog.weekInBlock} of ${prog.blockLength}`)}
          </span>
          {/* In a deload week the banner below says "light week"; no second label here. */}
        </div>
      )}

      {prog.started && progPhase === 'deload' && (
        <div className="pp-note pp-note--deload" role="status">
          <span className="pp-note-title">{isHe ? 'שבוע קל' : 'Light week'}</span>
          {isHe
            ? 'פחות סטים ומשקל קצת נמוך יותר. ככה הגוף מתאושש וחוזר חזק (R5).'
            : 'Fewer sets and a little less weight. This is how the body recovers and comes back strong (R5).'}
          {prog.deload?.canPostpone && (
            <div className="pp-note-actions">
              <button type="button" className="pp-btn" disabled={!!programBusy} onClick={postponeDeload}>
                {programBusy === 'postpone' ? '…' : (isHe ? 'לדחות בשבוע' : 'Postpone a week')}
              </button>
            </div>
          )}
        </div>
      )}

      {prog.started && progPhase === 'return' && (
        <div className="pp-note pp-note--return" role="status">
          <span className="pp-note-title">{isHe ? 'חוזרים אחרי הפסקה' : 'Back after a break'}</span>
          {isHe
            ? 'השבוע המשקלים המוצעים נמוכים בכ-10%, עם אותו מספר סטים. ככה חוזרים בבטחה לקצב.'
            : 'This week the suggested weights are about 10% lighter, with the same number of sets. A safe way back into the rhythm.'}
        </div>
      )}

      {showDeloadOffer && (
        <div className="pp-note pp-note--deload">
          <span className="pp-note-title">{isHe ? 'אולי הגיע הזמן לשבוע קל' : 'Maybe time for a light week'}</span>
          {prog.plateau?.reason === 'tooHard'
            ? (isHe ? 'כמה תרגילים הרגישו קשים מדי לאחרונה. שבוע עם פחות סטים ומשקל קצת נמוך יותר עוזר לגוף להתאושש.' : 'A few exercises felt too hard lately. A week with fewer sets and a little less weight helps the body recover.')
            : (isHe ? 'בכמה תרגילים מרכזיים אין שיפור כבר כמה אימונים. שבוע עם פחות סטים ומשקל קצת נמוך יותר עוזר לגוף להתאושש.' : 'A few main lifts have not improved for several workouts. A week with fewer sets and a little less weight helps the body recover.')}
          <div className="pp-note-actions">
            <button type="button" className="pp-btn pp-btn--violet" disabled={!!programBusy} onClick={startDeload}>
              {programBusy === 'start' ? '…' : (isHe ? 'להתחיל שבוע קל' : 'Start a light week')}
            </button>
            <button type="button" className="pp-btn pp-btn--ghost" disabled={!!programBusy} onClick={hideDeloadOffer}>
              {isHe ? 'לא עכשיו' : 'Not now'}
            </button>
          </div>
        </div>
      )}

      {programError && <div role="alert" className="pp-error">{programError}</div>}
    </div>
  );

  // Block summary (task 10) + the level-upgrade offer inside it (task 9).
  const reviewEl = prog?.review && (
    <BlockReviewCard
      review={prog.review}
      upgrade={prog.upgrade}
      isHe={isHe}
      onDismiss={dismissReview}
      onUpgradeAccept={acceptUpgrade}
      onUpgradeLater={laterUpgrade}
      onUpdateBody={onUpdateBody}
    />
  );
  // Which plan days are already ticked off in the current 7-day cycle —
  // drives the done/today/upcoming state of the weekly-plan rows.
  const doneDayNames = new Set(
    (workoutHistory?.workouts || [])
      .filter((w) => (Date.now() - new Date(w.date)) < 7 * 864e5)
      .map((w) => w.dayName)
      .filter(Boolean)
  );

  // Resume-session progress + elapsed minutes (active state).
  const resumeExs = resumeAvailable?.exercises || [];
  let resumeDone = 0, resumeTotal = 0;
  for (const e of resumeExs) for (const s of (e.setLog || [])) { resumeTotal++; if (s.done) resumeDone++; }
  const resumePct = resumeTotal ? Math.round((resumeDone / resumeTotal) * 100) : 0;
  const resumeElapsedMin = resumeAvailable ? Math.max(0, Math.round((Date.now() - resumeAvailable.startedAt) / 60000)) : 0;
  const nextDay = days.length > 0 ? days[(safeDayIdx + 1) % days.length] : null;

  // Which of the four pre-workout states to render.
  const showActive = !!resumeAvailable;
  const showDone = !resumeAvailable && alreadyTrainedToday;
  const showWeek = !resumeAvailable && !alreadyTrainedToday && weeklyLimitReached;
  const screenReady = !showActive && !showDone && !showWeek;

  // Last night's sleep → a suggestion (approve / skip) or a quiet note. Without a
  // sleep log today this is a no-op. Called before the early return below so the
  // hook order never changes.
  const sleepAdv = useSleepAdvice(api, screenReady);

  // (If the cycle ends just as "Extra workout" is tapped there is nothing to
  // explain: the screen re-renders as ready to start.)
  const goalSheetEl = goalSheet && (goalSheet.saveFailed || weeklyLimitReached) && (
    <GoalReachedSheet
      done={cycle.done}
      goal={cycle.goal}
      known={cycle.met}
      loggedToday={alreadyTrainedToday}
      saveFailed={goalSheet.saveFailed}
      userId={userId}
      isHe={isHe}
      onClose={() => setGoalSheet(null)}
      // Leaving a live session this way keeps it saved: back on this tab it is
      // offered as "Active workout · paused".
      onOpenSettings={() => { setGoalSheet(null); if (onOpenGoalSettings) onOpenGoalSettings(); }}
    />
  );

  // Full-screen live session overlay takes over everything else.
  if (session) {
    return (
      <>
        <WorkoutSession
          planExercises={session.exercises}
          dayName={session.dayName}
          location={session.location}
          api={api}
          userName={userName}
          restore={session.restore}
          userEquipment={profile?.equipment}
          program={program}
          userId={userId}
          onPermanentSwap={session.location === 'gym' ? persistPlanSwap : undefined}
          onLimitReached={showSaveRefused}
          onFinish={(result, opts) => {
            setSession(null);
            setResumeAvailable(null);
            if (showXP && result?.xp) showXP(result.xp);
            onComplete();
            if (opts?.goHome) onGoHome && onGoHome();
          }}
          onDiscard={() => {
            setSession(null);
            // Leaving keeps a session that has progress (WorkoutSession decides); show the resume card for it.
            setResumeAvailable(readActiveSession());
          }}
        />
        {goalSheetEl}
      </>
    );
  }

  return (
    <>
      {goalSheetEl}

      {/* ── ACTIVE state — an unfinished session survives app restarts ── */}
      {showActive && (
        <div>
          <div style={{
            padding: '20px 18px', borderRadius: 20, marginBottom: 18,
            background: 'linear-gradient(150deg, rgba(255,171,64,.14), rgba(255,171,64,.04))',
            border: '1.5px solid rgba(255,171,64,.45)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className="wp2-live-dot" style={{ width: 9, height: 9, borderRadius: 99, background: '#FF9A4D', display: 'inline-block' }} />
              <span style={{ fontSize: 13, fontWeight: 800, color: '#FF9A4D', letterSpacing: '.03em' }}>
                {isHe ? 'אימון פעיל · מושהה' : 'Active workout · paused'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
              <span dir="ltr" style={{ fontSize: 38, fontWeight: 900, color: 'var(--text-1)', fontFamily: 'var(--font-display)' }}>{resumeElapsedMin}</span>
              <span style={{ fontSize: 14, color: 'var(--text-3)', fontWeight: 600 }}>
                {isHe ? `דקות · מתוך ~${getDuration(currentDay?.day)} דק׳` : `min · of ~${getDuration(currentDay?.day)} min`}
              </span>
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-2)', fontWeight: 600, marginBottom: 12 }}>
              {getDayName(resumeAvailable.dayName, lang)}{resumeTotal ? ` · ${resumeDone}/${resumeTotal} ${isHe ? 'סטים' : 'sets'}` : ''}
            </div>
            <div style={{ height: 6, borderRadius: 99, background: 'var(--border-subtle)', overflow: 'hidden' }}>
              <div style={{ width: `${resumePct}%`, height: '100%', borderRadius: 99, background: '#FF9A4D' }} />
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              onClick={resumeSession}
              style={{
                width: '100%', height: 58, border: 'none', borderRadius: 18, cursor: 'pointer',
                background: 'linear-gradient(135deg,#FFB648,#FF9A4D)', color: '#2a1a00',
                fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 18,
              }}
            >
              {isHe ? 'המשך אימון מאיפה שהפסקת' : 'Continue where you left off'}
            </button>
            <button
              type="button"
              onClick={() => { clearActiveSession(); setResumeAvailable(null); }}
              style={{
                width: '100%', height: 44, borderRadius: 14, cursor: 'pointer',
                border: '1px solid var(--border)', background: 'transparent',
                color: 'var(--text-3)', fontFamily: 'inherit', fontWeight: 700, fontSize: 14,
              }}
            >
              {isHe ? 'בטל את האימון הפעיל' : 'Discard active workout'}
            </button>
          </div>
        </div>
      )}

      {/* ── DONE state — already trained today ─────────────────────────── */}
      {showDone && (
        <div>
          {reviewEl}
          <div style={{ textAlign: 'center', padding: '20px 0 18px' }}>
            <div style={{ width: 72, height: 72, margin: '0 auto 14px', borderRadius: 99, background: 'var(--accent-glow, rgba(47,227,194,.12))', border: '2px solid rgba(47,227,194,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, color: 'var(--accent)', fontWeight: 900 }}>✓</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 900, color: 'var(--text-1)', marginBottom: 4 }}>
              {isHe ? 'האימון של היום הושלם' : "Today's workout is done"}
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-3)', fontWeight: 500 }}>
              {getDayName(todayWorkout?.dayName || dayTitle, lang)}. {isHe ? 'כל הכבוד!' : 'Great work!'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <div style={{ flex: 1, textAlign: 'center', padding: '14px 6px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text-1)', fontFamily: 'var(--font-display)' }}>{todayWorkout?.durationMinutes || 0}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', fontWeight: 600 }}>{isHe ? 'דקות' : 'minutes'}</div>
            </div>
            <div style={{ flex: 1, textAlign: 'center', padding: '14px 6px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text-1)', fontFamily: 'var(--font-display)' }}>{(todayWorkout?.totalVolume || 0).toLocaleString()}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)', fontWeight: 600 }}>{isHe ? 'ק״ג נפח' : 'kg volume'}</div>
            </div>
            <div style={{ flex: 1, textAlign: 'center', padding: '14px 6px', borderRadius: 14, background: 'var(--accent-glow, rgba(47,227,194,.07))', border: '1px solid rgba(47,227,194,.3)' }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--accent)', fontFamily: 'var(--font-display)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3c1 3.5 5 5.5 5 9.5a5 5 0 0 1-10 0C7 10 8.5 8.5 9.5 7c.5 1.5 1.3 2.4 2.8 3-.8-2.3-.8-4.7-.3-7z" /></svg>
                {dailyStreak}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600 }}>{isHe ? 'רצף' : 'streak'}</div>
            </div>
          </div>
          {nextDay && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)', marginBottom: 4 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-3)', fontWeight: 700, marginBottom: 2 }}>{isHe ? 'האימון הבא' : 'Next workout'}</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>{getDayName(nextDay.day, lang)}</div>
                {getDayFocus(nextDay.day, lang) && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-4)', fontWeight: 600, marginTop: 1 }}>{getDayFocus(nextDay.day, lang)}</div>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 600 }}>
                {maxPerWeek - cycleDone > 0 ? (isHe ? `עוד ${maxPerWeek - cycleDone} השבוע` : `${maxPerWeek - cycleDone} left this week`) : (isHe ? 'שבוע מלא' : 'Week complete')}
              </div>
            </div>
          )}
          <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.5, marginTop: 12, textAlign: 'center' }}>
            {isHe ? 'האימון החי, עם מעקב סטים, משקלים וטיימר מנוחה, ייפתח באימון הבא שלך.' : 'The live workout, with set tracking, weights and a rest timer, opens on your next session.'}
          </div>
          {weeklyLimitReached && (
            <button
              type="button"
              onClick={() => setGoalSheet({ saveFailed: false })}
              style={{ width: '100%', height: 46, marginTop: 12, borderRadius: 14, cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', fontFamily: 'inherit', fontWeight: 700, fontSize: 14 }}
            >
              {isHe ? 'אימון נוסף' : 'Extra workout'}
            </button>
          )}
        </div>
      )}

      {/* ── WEEK state — every workout in the cycle is done ─────────────── */}
      {showWeek && (
        <div>
          {reviewEl}
          <div style={{ textAlign: 'center', padding: '16px 0 14px' }}>
            <svg width="120" height="120" viewBox="0 0 120 120" style={{ display: 'block', margin: '0 auto 12px' }}>
              <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(127,127,127,.18)" strokeWidth="9" />
              <circle cx="60" cy="60" r="52" fill="none" stroke="var(--accent)" strokeWidth="9" strokeLinecap="round"
                strokeDasharray={`${Math.min(1, maxPerWeek ? cycleDone / maxPerWeek : 0) * 326.7} 326.7`} transform="rotate(-90 60 60)" />
              <text x="60" y="57" textAnchor="middle" fill="var(--text-1)" fontSize="26" fontWeight="900" fontFamily="var(--font-display)">{cycleDone}/{maxPerWeek}</text>
              <text x="60" y="76" textAnchor="middle" fill="var(--text-3)" fontSize="11" fontWeight="600">{isHe ? 'אימונים' : 'workouts'}</text>
            </svg>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 900, color: 'var(--text-1)', marginBottom: 4 }}>
              {isHe ? 'היעד השבועי הושלם!' : 'Weekly goal complete!'}
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-3)', fontWeight: 500 }}>
              {isHe ? `כל ${maxPerWeek} האימונים של המחזור בוצעו` : `All ${maxPerWeek} workouts of the cycle are done`}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {workouts.slice(0, maxPerWeek).map((w, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ width: 26, height: 26, borderRadius: 99, background: 'var(--accent-glow, rgba(47,227,194,.13))', color: 'var(--accent)', fontSize: 13, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>✓</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
                    {w.location === 'home' && (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M4 11l8-7 8 7M6 10v9h12v-9" /></svg>
                    )}
                    {getDayName(w.dayName, lang) || (isHe ? 'אימון' : 'Workout')}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{new Date(w.date).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-US')}</div>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-3)', fontWeight: 600, flex: 'none' }}>{w.durationMinutes} {isHe ? 'דק׳' : 'min'}</div>
              </div>
            ))}
          </div>
          {/* The server refuses another workout in a full cycle, so this explains
              why instead of opening a session that could not be saved. */}
          <button
            type="button"
            onClick={() => setGoalSheet({ saveFailed: false })}
            style={{ width: '100%', height: 50, marginBottom: 16, borderRadius: 16, cursor: 'pointer', border: '1.5px solid rgba(47,227,194,.5)', background: 'var(--accent-glow, rgba(47,227,194,.08))', color: 'var(--accent-text, var(--accent))', fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 16 }}
          >
            {isHe ? 'אימון נוסף' : 'Extra workout'}
          </button>
          <div style={{ padding: 14, borderRadius: 14, background: 'var(--accent-glow, rgba(47,227,194,.06))', border: '1px solid rgba(47,227,194,.2)', fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6, fontWeight: 500 }}>
            <span style={{ color: 'var(--accent)', fontWeight: 800 }}>{isHe ? 'המחזור הבא ייפתח בהמשך.' : 'The next cycle opens soon.'}</span>{' '}
            {isHe ? 'השרירים נבנים בזמן ההתאוששות. נצל את הימים הקרובים לשינה ולתזונה טובה.' : 'Muscle is built while you recover. Use the coming days for sleep and good nutrition.'}
          </div>
        </div>
      )}

      {/* ── READY state — prototype: title + mode toggle, next-workout card,
             then the weekly plan list. No exercise list on this tab. ─────── */}
      {screenReady && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: 'var(--text-1)' }}>{isHe ? 'אימון' : 'Workout'}</h1>
            <div style={{ display: 'flex', background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 999, padding: 3 }}>
              <button type="button" onClick={() => setHomeMode(false)}
                style={{ fontSize: 12.5, fontWeight: 600, borderRadius: 999, padding: '6px 14px', cursor: 'pointer', border: 'none', fontFamily: 'inherit',
                  color: !homeMode ? '#04241B' : '#93A0B4', background: !homeMode ? '#2FE3C2' : 'transparent' }}>
                {t.gymWorkout}
              </button>
              <button type="button" onClick={() => setHomeMode(true)}
                style={{ fontSize: 12.5, fontWeight: 600, borderRadius: 999, padding: '6px 14px', cursor: 'pointer', border: 'none', fontFamily: 'inherit',
                  color: homeMode ? '#1b0e33' : '#93A0B4', background: homeMode ? 'var(--violet)' : 'transparent' }}>
                {t.homeWorkout}
              </button>
            </div>
          </div>

          {programEl}

          {reviewEl}

          <SleepAdviceCard advice={sleepAdv.advice} choice={sleepAdv.choice} onChoose={sleepAdv.choose} adaptOff={!isAdaptEnabled()} />

          {/* Next workout card — accent-tinted surface, so the title stays
              readable in light mode (the old hardcoded dark gradient left it
              dark-on-dark). */}
          <div style={{ marginTop: 18, background: `linear-gradient(160deg, color-mix(in srgb, ${accentVar} 8%, var(--surface)), var(--surface))`, border: `1px solid rgba(${accentRgb},.18)`, borderRadius: 22, padding: '22px 20px' }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: accentVar, letterSpacing: '.3px' }}>
              {isHe ? 'האימון הבא שלך' : 'Your next workout'}
            </div>
            <div style={{ fontSize: 21, fontWeight: 700, marginTop: 8, color: 'var(--text-1)' }}>{dayTitle}</div>
            {currentDay && getDayFocus(currentDay.day, lang) && (
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-3)', marginTop: 2 }}>{getDayFocus(currentDay.day, lang)}</div>
            )}
            <div style={{ display: 'flex', gap: 14, marginTop: 10, fontSize: 13, color: '#93A0B4', flexWrap: 'wrap' }}>
              <span>{adjExercises0.length} {isHe ? 'תרגילים' : 'exercises'}</span>
              <span>·</span>
              <span>~{getDuration(currentDay?.day)} {isHe ? 'דק׳' : 'min'}</span>
              {muscleChip && (<><span>·</span><span>{muscleChip}</span></>)}
            </div>

            {/* Duration picker — drives getExercisesForDuration, so it changes
                the exercise/set count, not just a label. */}
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12, color: '#7C8798', marginBottom: 8 }}>{isHe ? 'כמה זמן יש לך?' : 'How long do you have?'}</div>
              <div style={{ display: 'flex', gap: 7 }}>
                {DURATION_OPTIONS.map((mins) => {
                  const on = getDuration(currentDay?.day) === mins;
                  return (
                    <button key={mins} type="button"
                      onClick={() => setDayDurations((prev) => ({ ...prev, [currentDay?.day]: mins }))}
                      style={{
                        flex: 1, padding: '9px 0', borderRadius: 11, cursor: 'pointer', fontFamily: 'inherit',
                        fontSize: 13, fontWeight: on ? 700 : 500,
                        border: on ? `1.5px solid ${accentVar}` : '1px solid var(--border-subtle)',
                        background: on ? `rgba(${accentRgb},.1)` : 'var(--bg-input)',
                        color: on ? accentVar : '#93A0B4',
                      }}>
                      {mins}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="button" onClick={startSession}
              style={{ width: '100%', background: homeMode ? 'linear-gradient(135deg,#c4a1ff,#9b6df2)' : 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: homeMode ? '#1b0e33' : '#04241B', fontWeight: 700, border: 'none', borderRadius: 14, padding: 15, fontSize: 16, fontFamily: 'inherit', cursor: 'pointer', marginTop: 18 }}>
              {isHe ? 'התחל אימון' : 'Start workout'}
            </button>

            <button type="button" onClick={() => setShowExercises((v) => !v)}
              style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: '#7C8798', fontSize: 13, marginTop: 12 }}>
              {showExercises ? (isHe ? 'הסתר את התרגילים' : 'Hide exercises') : (isHe ? `הצג את ${adjExercises0.length} התרגילים` : `Show all ${adjExercises0.length} exercises`)}
            </button>

            {showExercises && (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {adjExercises0.map((ex, i) => {
                  const last = lastPerf(ex);
                  const todayUp = todayIncrease(ex);
                  return (
                    <button key={i} type="button" onClick={() => setSelectedExercise(ex)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'start', cursor: 'pointer', fontFamily: 'inherit',
                        background: 'var(--bg-input)', border: '1px solid var(--border-faint)', borderRadius: 13, padding: '12px 14px',
                      }}>
                      <span style={{ width: 8, height: 8, borderRadius: 99, flex: 'none', background: MUSCLE_DOT[ex.muscleGroup] || accentVar }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {getExerciseName(ex.name, lang)}
                        </span>
                        <span style={{ display: 'block', fontSize: 12, color: '#7C8798', marginTop: 2 }}>
                          {ex.sets}×{ex.reps}
                          {last?.text ? ` · ${last.text}` : ''}
                          {last?.first && <span className="pp-first">{` · ${isHe ? 'פעם ראשונה בטווח הזה' : 'first time in this range'}`}</span>}
                          {ex.programNote === 'extraSet' && (
                            <span className="pp-badge">{isHe ? '+1 סט השבוע' : '+1 set this week'}</span>
                          )}
                          {ex.programNote === 'deload' && ex.baseSets > 0 && ex.baseSets !== ex.sets && (
                            <span className="pp-badge pp-badge--deload" dir="ltr">{ex.baseSets}→{ex.sets} {isHe ? 'סטים' : 'sets'}</span>
                          )}
                        </span>
                      </span>
                      {todayUp && <span className="pp-today">{todayUp}</span>}
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5E6B7E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d={isHe ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} />
                      </svg>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Weekly plan */}
          <div style={{ padding: '24px 0 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-1)' }}>{isHe ? 'התוכנית השבועית' : 'This week'}</span>
            <span style={{ fontSize: 12.5, color: '#7C8798' }}>
              {isHe ? `הושלם ${cycleDone} מתוך ${maxPerWeek}` : `${cycleDone} of ${maxPerWeek} done`}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {days.map((d, i) => {
              const name = getDayName(d.day, lang);
              const done = doneDayNames.has(d.day);
              const isToday = !done && i === safeDayIdx;
              const exCount = (homeMode ? toHomeExercises(d.exercises) : d.exercises)?.length || 0;
              return (
                <button key={i} type="button" onClick={() => setSelectedDayIdx(i)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 13, textAlign: 'start', width: '100%', cursor: 'pointer', fontFamily: 'inherit',
                    background: isToday ? `rgba(${accentRgb},.05)` : 'var(--surface)',
                    border: isToday ? `1.5px solid rgba(${accentRgb},.4)` : '1px solid var(--border-faint)',
                    borderRadius: 16, padding: '14px 16px', opacity: (!done && !isToday) ? 0.7 : 1,
                  }}>
                  <span style={{
                    width: 34, height: 34, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    background: done || isToday ? `rgba(${accentRgb},.12)` : 'var(--fill-faint)',
                    fontSize: 13, fontWeight: 700, color: done || isToday ? accentVar : '#7C8798',
                  }}>
                    {done
                      ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={accentVar} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
                      : (isHe ? `${i + 1}` : `${i + 1}`)}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14.5, fontWeight: isToday ? 600 : 500, color: 'var(--text-1)' }}>{name}</span>
                    <span style={{ display: 'block', fontSize: 12, marginTop: 2, color: isToday ? accentVar : '#7C8798' }}>
                      {done ? (isHe ? 'הושלם' : 'Done') : isToday ? (isHe ? 'היום' : 'Today') : `${exCount} ${isHe ? 'תרגילים' : 'exercises'} · ~${getDuration(d.day)} ${isHe ? 'דק׳' : 'min'}`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {message && (
        <div
          className="card"
          style={{
            background: isError ? 'rgba(255,107,107,0.1)' : isWarning ? 'rgba(253,203,110,0.1)' : 'rgba(0,184,148,0.1)',
            borderColor: isError ? 'rgba(255,107,107,0.3)' : isWarning ? 'rgba(253,203,110,0.3)' : 'rgba(0,184,148,0.3)',
            color: isError ? 'var(--danger)' : isWarning ? 'var(--warning)' : 'var(--success)',
            textAlign: 'center',
            fontWeight: 600,
          }}
        >
          <span>{message}</span>
        </div>
      )}



      {/* Exercise Detail Modal */}
      {selectedExercise && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            animation: 'fadeIn 0.2s ease',
          }}
          onClick={() => setSelectedExercise(null)}
        >
          <div
            style={{
              background: 'var(--bg-card, #1e1e2e)',
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '400px',
              width: '90%',
              animation: 'slideUp 0.3s ease',
              border: '1px solid var(--border)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center' }}>
                <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11" /></svg>
              </div>
              <h3 style={{ color: 'var(--text-primary)', marginBottom: '4px', fontSize: '18px' }}>
                {getExerciseName(selectedExercise.name, lang)}
              </h3>
              {selectedExercise.muscleGroup && (
                <span style={{
                  fontSize: '13px',
                  color: 'var(--accent)',
                  background: 'rgba(0, 206, 201, 0.1)',
                  padding: '3px 12px',
                  borderRadius: '12px',
                }}>
                  {getMuscleGroup(selectedExercise.muscleGroup, lang)}
                </span>
              )}
            </div>

            <div style={{
              display: 'flex',
              justifyContent: 'center',
              gap: '24px',
              marginBottom: '20px',
              padding: '16px',
              background: 'rgba(108, 92, 231, 0.05)',
              borderRadius: '12px',
            }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '24px', fontWeight: '700', color: 'var(--primary-light)' }}>
                  {selectedExercise.sets}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{t.sets}</div>
              </div>
              <div style={{ width: '1px', background: 'var(--border)' }} />
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '24px', fontWeight: '700', color: 'var(--accent)' }}>
                  {selectedExercise.reps}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {lang === 'he' ? 'חזרות' : 'reps'}
                </div>
              </div>
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-3)', textAlign: 'center', marginBottom: 16, lineHeight: 1.5 }}>
              {getExerciseCue(selectedExercise.name, isHe)}
            </p>

            {getYouTubeLinks(selectedExercise.name).map((link, i) => (
              <button
                key={i}
                className="btn btn-accent"
                onClick={() => window.open(link.url, '_blank')}
                style={{ width: '100%', marginBottom: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                ▶ {link.name}
              </button>
            ))}

            {/* Swap / easier version */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
              {(() => {
                const easier = easierVariant(selectedExercise.name, { location: homeMode ? 'home' : 'gym' });
                const names = adjExercises0.map((e) => e.name);
                if (!easier || names.includes(easier.name) || !equipmentOk(easier, normalizeUserEquipment(profile?.equipment))) return null;
                return (
                  <button className="btn" style={{ flex: 1, minHeight: 46, color: 'var(--accent-text, var(--accent))', border: '1px solid var(--border)', background: 'rgba(255,255,255,0.05)' }}
                    onClick={() => { setLocalSwap(selectedExercise.name, easier); setSelectedExercise(null); }}>
                    {isHe ? 'גרסה קלה יותר' : 'Easier version'}
                  </button>
                );
              })()}
              <button className="btn" style={{ flex: 1, minHeight: 46, border: '1px solid var(--border)', background: 'rgba(255,255,255,0.05)', color: 'var(--text-1)' }}
                onClick={() => { setSwapTarget(selectedExercise.name); setSelectedExercise(null); }}>
                {isHe ? 'החלף תרגיל' : 'Swap exercise'}
              </button>
            </div>
            <button
              className="btn"
              onClick={() => setSelectedExercise(null)}
              style={{
                width: '100%',
                background: 'rgba(255,255,255,0.05)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border)',
              }}
            >
              {t.close}
            </button>
          </div>
        </div>
      )}


      {swapTarget && (
        <ExerciseSwapSheet
          exerciseName={swapTarget}
          inSession={adjExercises0.map((e) => e.name)}
          equipment={profile?.equipment}
          location={homeMode ? 'home' : 'gym'}
          allowPermanent={!homeMode}
          isHe={isHe}
          onPick={(alt, opts) => {
            setLocalSwap(swapTarget, alt);
            if (opts?.permanent) persistPlanSwap(swapTarget, alt);
            setSwapTarget(null);
          }}
          onClose={() => setSwapTarget(null)}
        />
      )}

      {/* Recent workouts: last 10 with "load more", details and a comparison to
          the previous time. Reloads when a new workout lands in workoutHistory. */}
      {!session && (
        <RecentWorkouts
          api={api}
          profile={profile}
          refreshKey={workoutHistory?.workouts?.[0]?._id || 'none'}
          onChanged={onComplete}
        />
      )}

      {/* Secondary CTA for the done state — "start another workout" was a dead
          end (server rejects a 2nd /workout/complete same-day), so it's
          replaced with a working summary view rather than demoted. */}
      {showDone && (
        <div style={{ position: 'sticky', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 68px)', marginTop: 18, paddingTop: 14, background: 'linear-gradient(180deg, transparent, var(--bg-0) 40%)', zIndex: 5 }}>
          <button
            type="button"
            onClick={() => setShowTodaySummary(true)}
            style={{ width: '100%', height: 54, borderRadius: 18, cursor: 'pointer', border: '1.5px solid rgba(47,227,194,.5)', background: 'var(--accent-glow, rgba(47,227,194,.08))', color: 'var(--accent-text, var(--accent))', fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 16 }}
          >
            {isHe ? 'צפייה בסיכום' : 'View summary'}
          </button>
        </div>
      )}

      {/* Today's-summary modal — reuses todayWorkout (already derived from
          the workoutHistory prop), no new API call needed. */}
      {showTodaySummary && todayWorkout && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, animation: 'fadeIn 0.2s ease' }}
             onClick={() => setShowTodaySummary(false)}>
          <div style={{ background: 'var(--bg-card, #1e1e2e)', borderRadius: 16, padding: 24, maxWidth: 420, width: '90%', maxHeight: '80vh', overflowY: 'auto', animation: 'slideUp 0.3s ease', border: '1px solid var(--border)' }}
               onClick={(e) => e.stopPropagation()}>
            <div style={{ textAlign: 'center', marginBottom: 18 }}>
              <h3 style={{ color: 'var(--text-primary)', marginBottom: 4, fontSize: 18 }}>{isHe ? 'סיכום האימון של היום' : "Today's workout summary"}</h3>
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{getDayName(todayWorkout.dayName, lang)}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {(todayWorkout.exercises || []).filter((ex) => !isPlaceholder(ex)).map((ex, i) => {
                const setLog = ex.setLog || [];
                const done = setLog.filter(s => s.done);
                if (setLog.length > 0 && done.length === 0) return null; // fully-skipped exercise
                const top = done.reduce((m, s) => (s.weight || 0) > (m?.weight || 0) ? s : m, done[0]);
                const detail = ex.mode === 'time'
                  ? fmtClock(done.reduce((n, s) => n + (s.durationSec || 0), 0))
                  : done.length > 0 ? `${done.length}×${top?.reps || '—'}${top?.weight ? ` @ ${top.weight}` : ''}` : `${ex.sets || 0}×${ex.reps || '—'}`; // legacy fallback
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 2px', borderTop: i > 0 ? '1px solid var(--border-hairline)' : 'none' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: MUSCLE_DOT[ex.muscleGroup] || 'var(--accent)' }} />
                    <span style={{ flex: 1, minWidth: 0, color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{getExerciseName(ex.name, lang)}</span>
                    <span dir="ltr" style={{ color: 'var(--text-4)', flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{detail}</span>
                  </div>
                );
              })}
            </div>
            <button className="btn" onClick={() => setShowTodaySummary(false)} style={{ width: '100%', marginTop: 16, background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>{t.close}</button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(30px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes wp2CtaPulse {
          0%, 100% { box-shadow: 0 8px 28px rgba(47,227,194,.35); }
          50% { box-shadow: 0 8px 40px rgba(47,227,194,.6); }
        }
        @keyframes wp2LiveDot {
          0%, 100% { opacity: 1; }
          50% { opacity: .25; }
        }
        .wp2-cta { animation: wp2CtaPulse 2.6s ease-in-out infinite; }
        .wp2-cta:active { transform: scale(.97); }
        .wp2-live-dot { animation: wp2LiveDot 1.4s ease-in-out infinite; }
      `}</style>
    </>
  );
}

// ── Recent workouts ──────────────────────────────────────────────────
function RecentWorkouts({ api, profile, refreshKey, onChanged }) {
  const { lang } = useLang();
  const isHe = lang === 'he';
  const [items, setItems] = useState(null); // null = first load in flight
  const [hasMore, setHasMore] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setFailed(false);
    try {
      const r = await api('/workout/list?limit=10');
      setItems(r.workouts || []);
      setHasMore(!!r.hasMore);
    } catch {
      setFailed(true);
      setItems((prev) => prev || []);
    }
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [refreshKey]);

  async function loadMore() {
    const last = items[items.length - 1];
    if (!last) return;
    setMoreLoading(true);
    setFailed(false);
    try {
      const r = await api('/workout/list?limit=10&before=' + encodeURIComponent(last.date));
      setItems((prev) => [...prev, ...(r.workouts || [])]);
      setHasMore(!!r.hasMore);
    } catch { setFailed(true); } finally { setMoreLoading(false); }
  }

  async function doDelete() {
    setDeleting(true);
    try {
      await api('/workout/' + confirmId, { method: 'DELETE' });
      setItems((prev) => prev.filter((w) => w._id !== confirmId));
      setConfirmId(null);
      setOpenId(null);
      if (onChanged) onChanged(); // streak, XP and the week counter are recomputed server-side
    } catch { setFailed(true); } finally { setDeleting(false); }
  }

  // Date in the user's own timezone (a bad tz string must not break the list).
  const fmtDate = (d) => {
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    try { return new Date(d).toLocaleDateString(isHe ? 'he-IL' : 'en-US', { ...opts, timeZone: profile?.timezone || undefined }); }
    catch { return new Date(d).toLocaleDateString(isHe ? 'he-IL' : 'en-US', opts); }
  };
  const unitText = (c) => {
    if (c.unit === 'kg') return isHe ? 'ק״ג' : 'kg';
    if (c.unit === 'sec') return isHe ? 'שנ׳' : 's';
    return isHe ? 'חזרות' : 'reps';
  };
  const detailText = (ex) => {
    const d = exerciseDetail(ex);
    if (d.kind === 'time') return fmtClock(d.seconds);
    if (d.kind === 'legacy') return d.sets + '×' + (d.reps || '—');
    return d.sets + '×' + (d.reps ?? '—') + (d.weight ? ' @ ' + d.weight + (isHe ? ' ק״ג' : ' kg') : '');
  };

  const card = { background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 14 };
  return (
    <section aria-label={isHe ? 'אימונים אחרונים' : 'Recent workouts'} style={{ marginTop: 26 }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-1)', marginBottom: 10 }}>
        {isHe ? 'אימונים אחרונים' : 'Recent workouts'}
      </div>

      {items === null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="rw-skel" style={{ height: 58, borderRadius: 14 }} />)}
        </div>
      )}

      {items && items.length === 0 && !failed && (
        <div style={{ ...card, padding: 16, fontSize: 13.5, color: 'var(--text-3)', lineHeight: 1.6 }}>
          {isHe ? 'עוד לא התאמנת. האימון הראשון שלך יופיע כאן.' : 'No workouts yet. Your first one will show up here.'}
        </div>
      )}

      {items && items.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.map((w, wi) => {
            const open = openId === w._id;
            const sum = summarizeWorkout(w);
            return (
              <div key={w._id} style={card}>
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : w._id)}
                  aria-expanded={open}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 56, padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'start' }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getDayName(w.dayName, lang) || (isHe ? 'אימון' : 'Workout')}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
                      {fmtDate(w.date)} · {sum.minutes} {isHe ? 'דק׳' : 'min'} · {isHe ? (sum.exerciseCount === 1 ? 'תרגיל אחד' : sum.exerciseCount + ' תרגילים') : (sum.exerciseCount + (sum.exerciseCount === 1 ? ' exercise' : ' exercises'))}
                      {sum.volume > 0 ? ' · ' + sum.volume.toLocaleString() + (isHe ? ' ק״ג נפח' : ' kg volume') : ''}
                    </div>
                  </div>
                  <span aria-hidden="true" style={{ color: 'var(--text-4)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>▾</span>
                </button>

                {open && (
                  <div style={{ padding: '0 14px 14px', borderTop: '1px solid var(--border-faint)' }}>
                    {(w.exercises || []).filter(wasPerformed).map((ex, ei) => {
                      const cmp = compareWithPrevious(items, wi, ex.name);
                      return (
                        <div key={ei} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: ei > 0 ? '1px solid var(--border-hairline)' : 'none' }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: MUSCLE_DOT[ex.muscleGroup] || 'var(--accent)' }} />
                          <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{getExerciseName(ex.name, lang)}</span>
                          {cmp && (
                            <span
                              style={{ flex: 'none', fontSize: 12, fontWeight: 700, color: cmp.direction === 'up' ? 'var(--accent-text, var(--accent))' : cmp.direction === 'down' ? '#B7791F' : 'var(--text-3)' }}
                              aria-label={cmp.direction === 'up' ? (isHe ? 'שיפור מהפעם הקודמת' : 'Up from last time') : cmp.direction === 'down' ? (isHe ? 'ירידה מהפעם הקודמת' : 'Down from last time') : (isHe ? 'ללא שינוי' : 'No change')}
                            >
                              {cmp.direction === 'up' ? '↑' : cmp.direction === 'down' ? '↓' : '='}
                              {cmp.direction !== 'same' ? ' ' + (cmp.delta > 0 ? '+' : '') + cmp.delta + ' ' + unitText(cmp) : ''}
                            </span>
                          )}
                          <span dir="ltr" style={{ flex: 'none', fontSize: 13, color: 'var(--text-4)', fontVariantNumeric: 'tabular-nums' }}>{detailText(ex)}</span>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setConfirmId(w._id)}
                      style={{ marginTop: 8, minHeight: 44, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, color: '#E5484D' }}
                    >
                      {isHe ? 'מחק אימון' : 'Delete workout'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {failed && (
        <div role="alert" style={{ marginTop: 8, fontSize: 12.5, color: '#E5484D', display: 'flex', alignItems: 'center', gap: 10 }}>
          {isHe ? 'לא הצלחנו לטעון. אפשר לנסות שוב.' : "Couldn't load. Try again."}
          <button type="button" onClick={() => (items && items.length ? loadMore() : load())} style={{ minHeight: 36, background: 'none', border: '1px solid currentColor', borderRadius: 999, padding: '4px 14px', color: 'inherit', cursor: 'pointer', fontFamily: 'inherit' }}>
            {isHe ? 'נסה שוב' : 'Retry'}
          </button>
        </div>
      )}

      {hasMore && !failed && (
        <button
          type="button"
          onClick={loadMore}
          disabled={moreLoading}
          style={{ width: '100%', minHeight: 48, marginTop: 10, borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, background: 'var(--fill-faint)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
        >
          {moreLoading ? '…' : (isHe ? 'טען עוד' : 'Load more')}
        </button>
      )}

      {confirmId && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}
          onClick={() => !deleting && setConfirmId(null)}
        >
          <div style={{ background: 'var(--bg-card, var(--surface))', border: '1px solid var(--border)', borderRadius: 16, padding: 22, maxWidth: 360, width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>{isHe ? 'למחוק את האימון?' : 'Delete this workout?'}</div>
            <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 6, lineHeight: 1.5 }}>
              {isHe ? 'האימון יימחק, ויחושבו מחדש הרצף וה-XP. אי אפשר לבטל.' : 'The workout is removed and your streak and XP are recalculated. This can’t be undone.'}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button type="button" onClick={doDelete} disabled={deleting} style={{ flex: 1, minHeight: 46, borderRadius: 12, border: 'none', background: '#E5484D', color: '#fff', fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
                {deleting ? '…' : (isHe ? 'מחק' : 'Delete')}
              </button>
              <button type="button" onClick={() => setConfirmId(null)} disabled={deleting} style={{ flex: 1, minHeight: 46, borderRadius: 12, background: 'var(--fill-faint)', border: '1px solid var(--border)', color: 'var(--text-1)', fontFamily: 'inherit', cursor: 'pointer' }}>
                {isHe ? 'ביטול' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
