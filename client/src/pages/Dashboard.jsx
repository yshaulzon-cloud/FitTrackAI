import { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useLegal } from '../context/LegalContext';
import { useAccessibility } from '../context/AccessibilityContext';
import WorkoutPlan from '../components/WorkoutPlan';
import NutritionTracker from '../components/NutritionTracker';
import { isAdaptEnabled, setAdaptEnabled } from '../lib/workoutAdapt.mjs';
import { EQUIPMENT_OPTIONS, GYM_LABEL, toggleEquipment, toggleGymKit, isGymKitOn } from '../lib/equipmentPick.mjs';
import { normalizeUserEquipment } from '../lib/exerciseLibrary.mjs';
import { todaysNutrition, hasTargets } from '../lib/dayTarget.mjs';
import Progress from '../components/Progress';
import BMICard from '../components/BMICard';
import AdminPanel from '../components/AdminPanel';
import ProgressionPanel from '../components/ProgressionPanel';
import XPToast from '../components/XPToast';
import StreakToast from '../components/StreakToast';
import SleepTracker from '../components/SleepTracker';
import SettingsSearch from '../components/SettingsSearch';
import { streakChip, streakHeadline } from '../lib/plural.mjs';
import {
  getNotificationPermissionStatus,
  syncReminders,
} from '../lib/notifications';
import { useReminderSync } from '../lib/useReminderSync';
import { cycleStatus } from '../lib/workoutCycle.mjs';
import { friendlyError } from '../lib/netError.mjs';
import { exportFileName, exportJson, exportCounts, exportDelivery } from '../lib/exportData.mjs';
import { attributionText } from '../lib/foodAttribution.mjs';
import {
  CATEGORIES, CATEGORY_LABELS, NOTIF_TYPES, readPrefs, writeEnabled, writeTime, writeWeekday,
  writeMaster, writeCategory, fmtTime, isQuietTime, isActive,
} from '../lib/notifConfig.mjs';

// The daily activity streak lives on the server (`currentStreak`) and only
// advances when the user actually *does* something — logs a meal, completes
// a workout, or logs sleep — on a new calendar day (see updateStreak in
// server/utils/progression.js). Merely opening the app no longer counts.
//
// These helpers only cache the last server value in localStorage so the
// topbar flame can render instantly on load without waiting for the network
// round-trip; the server remains the source of truth.
const STREAK_CACHE_KEY = 'areto_streak_cache';

function readCachedStreak() {
  try {
    const c = JSON.parse(localStorage.getItem(STREAK_CACHE_KEY) || 'null');
    if (!c || typeof c.count !== 'number') return 0;
    // Show the cached streak only if it was recorded today or yesterday —
    // any older and the streak has almost certainly lapsed, so don't flash a
    // stale number before the server reconciles it.
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const cachedDay = new Date(c.date); cachedDay.setHours(0, 0, 0, 0);
    const diffDays = Math.round((today - cachedDay) / 86400000);
    return diffDays <= 1 ? c.count : 0;
  } catch {
    return 0;
  }
}

function writeCachedStreak(count) {
  try {
    localStorage.setItem(STREAK_CACHE_KEY, JSON.stringify({ count, date: new Date().toISOString() }));
  } catch { /* storage unavailable */ }
}

export default function Dashboard() {
  const { user, logout, api } = useAuth();
  const { t, lang } = useLang();
  const isHe = lang === 'he';
  const { setLanguage } = useLang();
  const location = useLocation();
  // Lets the end of the onboarding flow land directly on a specific tab
  // (e.g. the workout tab) instead of always opening on the overview.
  const [activeTab, setActiveTab] = useState(() => location.state?.tab || 'overview');
  // A field Settings should open straight to, once ('workoutsPerWeek'). Settings
  // clears it as soon as it has opened, so the avatar keeps landing on its home.
  const [settingsFocus, setSettingsFocus] = useState(null);
  // "Update weight & measurements" from a block summary: the same place the weekly
  // body prompt leads (Settings → body), and it counts as having seen that prompt.
  const openBodyUpdate = () => { dismissBodyPrompt(); setSettingsFocus('body'); setActiveTab('settings'); };
  const [profileData, setProfileData] = useState(null);
  const [todayNutrition, setTodayNutrition] = useState(null);
  const [workoutHistory, setWorkoutHistory] = useState(null);
  const [progressionData, setProgressionData] = useState(null);
  // Training day / rest day for today (server-computed, see server/utils/dayType.js)
  const [dayType, setDayType] = useState(null);
  const [dailyStreak, setDailyStreak] = useState(() => readCachedStreak());
  // Journey sub-tab (prototype): 'prog' | 'badges' | 'goals'
  const [journeyView, setJourneyView] = useState('prog');
  const [loading, setLoading] = useState(true);
  const [xpToast, setXpToast] = useState(null);
  const [streakToast, setStreakToast] = useState(null);
  // Tracks the last streak value we've seen so we can detect the exact
  // moment it advances (and celebrate) without firing on the initial load.
  const prevStreakRef = useRef(null);

  const isAdmin = profileData?.isAdmin || false;

  // Keeps local reminders in step with what's already been done today (meals
  // eaten, workout done, streak safe…). Lives here, not in Settings, so it runs
  // on every app open and resume rather than only while Settings is on screen.
  useReminderSync({
    todayNutrition,
    workoutHistory,
    profile: profileData?.profile,
    progressionData,
    isHe,
    restDayToday: dayType ? dayType.type === 'rest' : undefined,
  });
  const tabs = [
    { id: 'overview', label: t.tabOverview },
    { id: 'workout', label: t.tabWorkout },
    { id: 'nutrition', label: t.tabNutrition },
    { id: 'goals', label: t.tabGoals },
    { id: 'xp', label: t.tabProgression },
    { id: 'progress', label: t.tabProgress },
    { id: 'settings', label: t.tabSettings },
    ...(isAdmin ? [{ id: 'admin', label: t.tabAdmin }] : []),
  ];

  const mobileTabs = [
    { id: 'overview',  label: isHe ? 'היום'   : 'Today'   },
    { id: 'workout',   label: isHe ? 'אימון'  : 'Train'   },
    { id: 'nutrition', label: isHe ? 'תזונה' : 'Eat'     },
    { id: 'progress',  label: isHe ? 'מסע'   : 'Journey' },
  ];

  // Settings sits outside the four main tabs: it hides the chrome and owns the
  // whole screen (the admin tab keeps the old in-tab layout).
  const settingsOpen = activeTab === 'settings';

  const goalLabels = {
    bulk: t.goalBulk,
    cut: t.goalCut,
    maintain: t.goalMaintain,
  };

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      // Each call stands on its own: one that fails (say the profile) must not
      // blank the others, and what is still on screen from an earlier load stays.
      // A missing profile means a missing target — the screens then say "target not
      // loaded" instead of showing an invented number.
      const names = ['profile', 'today nutrition', 'workout history', 'progression', 'day type'];
      const results = await Promise.allSettled([
        api('/user/profile'),
        api('/nutrition/today'),
        api('/workout/history'),
        api('/progression/status'),
        api('/nutrition/day-type'),
      ]);
      results.forEach((r, i) => { if (r.status === 'rejected') console.error(`Error loading ${names[i]}:`, r.reason); });
      const [profile, nutrition, workouts, progression, dayInfo] = results.map((r) => (r.status === 'fulfilled' ? r.value : null));
      if (profile) setProfileData(profile);
      if (nutrition) setTodayNutrition(nutrition);
      if (workouts) setWorkoutHistory(workouts);
      if (progression) { setProgressionData(progression); reconcileStreak(progression.currentStreak); }
      if (dayInfo) setDayType(dayInfo);
      if (profile) syncTimezone(profile.profile?.timezone);
    } catch (err) {
      console.error('Error loading data:', err);
    } finally {
      setLoading(false);
    }
  }

  // Sync the topbar flame with the server streak. When the streak grows
  // (i.e. the user just did the first activity of a new day and kept the
  // run alive), surface a short celebratory toast. The very first sync
  // after opening the app only seeds the baseline — it never celebrates.
  function reconcileStreak(serverStreak) {
    if (typeof serverStreak !== 'number') return;
    const prev = prevStreakRef.current;
    setDailyStreak(serverStreak);
    writeCachedStreak(serverStreak);
    if (prev !== null && serverStreak > prev) {
      setStreakToast(serverStreak);
    }
    prevStreakRef.current = serverStreak;
  }

  // If the device's timezone no longer matches what the server has stored
  // (user travelled / changed region), quietly push the new one so streak
  // day-boundaries follow them. Fires at most once per mount, only on a real
  // mismatch, and never blocks the UI.
  const tzSyncedRef = useRef(false);
  function syncTimezone(storedTz) {
    if (tzSyncedRef.current) return;
    let deviceTz;
    try { deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return; }
    if (!deviceTz || deviceTz === storedTz) return;
    tzSyncedRef.current = true;
    api('/user/profile', { method: 'PUT', body: JSON.stringify({ timezone: deviceTz }) }).catch(() => {});
  }

  function showXP(xpEvents) {
    if (!xpEvents) return;
    const events = Array.isArray(xpEvents) ? xpEvents : [xpEvents];
    const meaningful = events.filter(e => e && e.xpGained);
    if (meaningful.length > 0) {
      setXpToast(meaningful);
    }
  }

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" />
      </div>
    );
  }

  const nutrition = profileData?.nutrition;
  // Everything about "today" (ring, bars, menu, progress) uses today's target —
  // the base shifted for a training / rest day. Settings keeps the plain `nutrition`
  // because that is what the user edits.
  const dayNutrition = todaysNutrition(nutrition);
  const goalLabel = goalLabels[profileData?.profile?.goal] || '';

  return (
    <div className="app-layout">
      {xpToast && <XPToast xpEvents={xpToast} onDone={() => setXpToast(null)} />}
      {streakToast && <StreakToast streak={streakToast} onDone={() => setStreakToast(null)} />}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <h2>{t.appName}</h2>
        </div>
        <nav className="sidebar-nav">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={activeTab === tab.id ? 'active' : ''}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="nav-icon"><NavTabIcon id={tab.id} active={activeTab === tab.id} /></span>
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="profile-chip" onClick={() => setActiveTab('settings')}>
            <div className="profile-chip__avatar">
              {(profileData?.name || '?').charAt(0).toUpperCase()}
            </div>
            <div className="profile-chip__info">
              <div className="profile-chip__name">{profileData?.name || (lang === 'he' ? 'משתמש' : 'User')}</div>
              <div className="profile-chip__sub">
                {goalLabel || (lang === 'he' ? 'הגדרות' : 'Settings')}
              </div>
            </div>
            <span style={{ color: 'var(--text-4)', fontSize: 14 }}>›</span>
          </div>
        </div>
      </aside>

      <main className={`main-content${activeTab === 'settings' ? ' main-content--settings' : ''}`}>
        {activeTab === 'overview' && (
          <OverviewTab userName={profileData?.name}
            profile={profileData?.profile}
            nutrition={dayNutrition}
            todayNutrition={todayNutrition}
            workoutHistory={workoutHistory}
            goalLabel={goalLabel}
            updatedAt={profileData?.updatedAt}
            api={api}
            showXP={showXP}
            setActiveTab={setActiveTab}
            progressionData={progressionData}
            dailyStreak={dailyStreak}
          />
        )}

        {activeTab === 'workout' && (
          <WorkoutPlan
            plan={profileData?.workoutPlan}
            profile={profileData?.profile}
            api={api}
            onComplete={loadData}
            workoutHistory={workoutHistory}
            showXP={showXP}
            progressionData={progressionData}
            dailyStreak={dailyStreak}
            userName={profileData?.name}
            userId={profileData?.id}
            program={profileData?.program}
            onUpdateBody={openBodyUpdate}
            onGoHome={() => setActiveTab('overview')}
            onOpenGoalSettings={() => { setSettingsFocus('workoutsPerWeek'); setActiveTab('settings'); }}
          />
        )}

        <div style={{ display: activeTab === 'nutrition' ? 'block' : 'none' }}>
          <NutritionTracker
            targets={dayNutrition}
            todayData={todayNutrition}
            api={api}
            onUpdate={loadData}
            showXP={showXP}
            dayType={dayType}
          />
        </div>

        {activeTab === 'goals' && (
          <BMICard
            bmiAnalysis={profileData?.bmiAnalysis}
            profile={profileData?.profile}
            calorieTarget={dayNutrition?.calorieTarget}
            baseCalorieTarget={dayNutrition?.baseCalorieTarget}
            api={api}
            onUpdate={loadData}
          />
        )}

        {activeTab === 'xp' && (
          <ProgressionPanel api={api} />
        )}

        {activeTab === 'progress' && (
          <>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: 'var(--text-1)' }}>
              {isHe ? 'המסע שלך' : 'Your journey'}
            </h1>
            {/* Sub-tabs (prototype): progress / badges / goals */}
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              {[
                { id: 'prog', label: isHe ? 'התקדמות' : 'Progress' },
                { id: 'badges', label: isHe ? 'תגים' : 'Badges' },
                { id: 'goals', label: isHe ? 'יעדים' : 'Goals' },
              ].map((s) => {
                const on = journeyView === s.id;
                return (
                  <button key={s.id} type="button" onClick={() => setJourneyView(s.id)}
                    style={{
                      fontSize: 13, fontWeight: 600, borderRadius: 999, padding: '7px 16px', cursor: 'pointer',
                      fontFamily: 'inherit', border: '1px solid var(--border-subtle)',
                      color: on ? '#04241B' : '#93A0B4', background: on ? '#2FE3C2' : 'var(--surface)',
                    }}>
                    {s.label}
                  </button>
                );
              })}
            </div>

            {journeyView !== 'goals' && <ProgressionPanel api={api} view={journeyView} />}
            {journeyView === 'goals' && (
              <>
                <BMICard
                  bmiAnalysis={profileData?.bmiAnalysis}
                  profile={profileData?.profile}
                  calorieTarget={dayNutrition?.calorieTarget}
                  baseCalorieTarget={dayNutrition?.baseCalorieTarget}
                  api={api}
                  onUpdate={loadData}
                />
                <Progress
                  nutrition={dayNutrition}
                  todayNutrition={todayNutrition}
                  workoutHistory={workoutHistory}
                  profile={profileData?.profile}
                  api={api}
                  program={profileData?.program}
                  onStartWorkout={() => setActiveTab('workout')}
                  onUpdateBody={openBodyUpdate}
                />
              </>
            )}
          </>
        )}

        {activeTab === 'admin' && isAdmin && (
          <AdminPanel api={api} />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            profile={profileData?.profile}
            userName={profileData?.name}
            nutrition={nutrition}
            workoutHistory={workoutHistory}
            api={api}
            onUpdate={loadData}
            logout={logout}
            level={progressionData?.level}
            onExit={() => setActiveTab('overview')}
            focus={settingsFocus}
            onFocusDone={() => setSettingsFocus(null)}
          />
        )}
      </main>

      {/* Mobile top bar: flame pill (right in RTL) · brand · avatar (left in RTL).
          Settings is a full screen with its own back-arrow header, so the
          topbar and the bottom nav both step aside for it. */}
      {!settingsOpen && (
      <header className="mobile-topbar" aria-label={isHe ? 'שורת עליון' : 'Top bar'}>
        {/* Flame streak pill — first child = rightmost in RTL */}
        {dailyStreak > 0 ? (
          <div className="mobile-topbar__streak" aria-label={streakChip(dailyStreak, isHe)}>
            <img src="/streak-logo.png" alt="" style={{ width: 28, height: 28, objectFit: 'contain', display: 'block' }} />
            <span className="mobile-topbar__streak-count">{dailyStreak}</span>
          </div>
        ) : (
          <span className="mobile-topbar__streak mobile-topbar__streak--empty" aria-hidden="true" />
        )}
        {/* Brand — center */}
        <div className="mobile-topbar__brand">
          <span className="mobile-topbar__brand-text">Areto</span>
        </div>
        {/* Avatar → Settings — last child = leftmost in RTL */}
        <button
          type="button"
          className="mobile-topbar__profile"
          onClick={() => setActiveTab('settings')}
          aria-label={isHe ? 'הגדרות וחשבון' : 'Settings & account'}
        >
          <span className="mobile-topbar__avatar">
            {(profileData?.name || '?').charAt(0).toUpperCase()}
          </span>
        </button>
      </header>
      )}

      {!settingsOpen && (
      <nav className="mobile-nav" aria-label={isHe ? 'ניווט ראשי' : 'Primary navigation'}>
        {mobileTabs.map((tab) => {
          const isActive = tab.id === 'progress'
            ? ['progress', 'goals', 'xp'].includes(activeTab)
            : activeTab === tab.id;
          return (
            <button
              key={tab.id}
              className={isActive ? 'active' : ''}
              onClick={() => setActiveTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="nav-icon" aria-hidden="true">
                <NavTabIcon id={tab.id} active={isActive} />
              </span>
              <span className="nav-label">{tab.label}</span>
            </button>
          );
        })}
      </nav>
      )}
    </div>
  );
}

// ── Bottom-nav SVG icons ──────────────────────────────────────────────
function NavTabIcon({ id, active }) {
  const c = active ? '#2FE3C2' : '#7C8798';
  const s = { fill: 'none', stroke: c, strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (id === 'overview') return (
    <svg width="24" height="24" viewBox="0 0 24 24" {...s}>
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
      <path d="M9 22V12h6v10"/>
    </svg>
  );
  if (id === 'workout') return (
    // Dumbbell: sleeve-plate-bar-plate-sleeve, sized ~18% larger than the
    // other nav icons (28px vs 24px) so it reads clearly at a glance while
    // sharing the same viewBox/stroke style as its siblings.
    <svg width="28" height="28" viewBox="0 0 24 24" {...s}>
      <line x1="2" y1="9" x2="2" y2="15"/>
      <line x1="22" y1="9" x2="22" y2="15"/>
      <rect x="4" y="7" width="4" height="10" rx="1.5"/>
      <rect x="16" y="7" width="4" height="10" rx="1.5"/>
      <line x1="8" y1="12" x2="16" y2="12"/>
    </svg>
  );
  if (id === 'nutrition') return (
    <svg width="24" height="24" viewBox="0 0 24 24" {...s}>
      <path d="M3 2v7c0 1.1.9 2 2 2a2 2 0 0 0 2-2V2"/>
      <path d="M5 2v20"/>
      <path d="M17 2v20"/>
      <path d="M17 8c1.66 0 3-1.79 3-4s-1.34-4-3-4"/>
    </svg>
  );
  if (id === 'progress') return (
    <svg width="24" height="24" viewBox="0 0 24 24" {...s}>
      <path d="M3 3v16a2 2 0 0 0 2 2h16"/>
      <path d="m19 9-5 5-4-4-3 3"/>
    </svg>
  );
  // Desktop sidebar has a few extra tabs the mobile bottom-nav doesn't —
  // same stroke style/size as the four above.
  if (id === 'goals') return (
    <svg width="24" height="24" viewBox="0 0 24 24" {...s}>
      <circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>
    </svg>
  );
  if (id === 'xp') return (
    // Same "spark" glyph used for XP elsewhere in the app (ProgressionPanel).
    <svg width="24" height="24" viewBox="0 0 24 24" {...s}>
      <path d="M12 4l1.7 4.6 4.8 1.7-4.8 1.7L12 16.6l-1.7-4.6-4.8-1.7 4.8-1.7z"/>
    </svg>
  );
  if (id === 'settings') return (
    <svg width="24" height="24" viewBox="0 0 24 24" {...s}>
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </svg>
  );
  if (id === 'admin') return (
    <svg width="24" height="24" viewBox="0 0 24 24" {...s}>
      <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>
    </svg>
  );
  return null;
}

// CSS/SVG flame — emoji-style with round base, side tongues, bright core.
// Streak tier controls size and glow intensity.

function MacroRing({ caloriePct, calorieTarget, calorieProgress, isHe }) {
  const r = 56;
  const c = 2 * Math.PI * r;
  const dash = (Math.min(caloriePct, 100) / 100) * c;
  // Audit P03 + P06: on an empty day, "0%" as the hero is psychologically
  // destructive. We now show *remaining calories* (positive framing) and
  // drop the purple-end of the gradient — staying inside the mint family
  // unifies the dashboard's color story (P06).
  const remaining = Math.max(0, (calorieTarget || 0) - (calorieProgress || 0));
  const showEmpty = !calorieProgress || calorieProgress < 1;
  return (
    <svg width="140" height="140" viewBox="0 0 140 140">
      <circle cx="70" cy="70" r={r} stroke="var(--border-subtle)" strokeWidth="14" fill="none" />
      <circle
        cx="70" cy="70" r={r}
        stroke="url(#ringGrad)" strokeWidth="14" fill="none"
        strokeDasharray={`${dash} ${c}`}
        strokeDashoffset={c / 4}
        strokeLinecap="round"
        transform="rotate(-90 70 70)"
      />
      <defs>
        <linearGradient id="ringGrad" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor="#2FE3C2" />
          <stop offset="100%" stopColor="#5FEDD3" />
        </linearGradient>
      </defs>
      {showEmpty ? (
        <>
          <text x="70" y="68" textAnchor="middle" fontFamily="Heebo" fontSize="22" fontWeight="800" fill="var(--text-1)">
            {(calorieTarget || 0).toLocaleString()}
          </text>
          <text x="70" y="88" textAnchor="middle" fontFamily="Heebo" fontSize="10" fill="var(--text-3)" letterSpacing="0.04em">
            {isHe ? 'יעד היום · התחל' : "Today's target · start"}
          </text>
        </>
      ) : (
        <>
          <text x="70" y="64" textAnchor="middle" fontFamily="Heebo" fontSize="22" fontWeight="800" fill="var(--text-1)">
            {Math.round(remaining).toLocaleString()}
          </text>
          <text x="70" y="86" textAnchor="middle" fontFamily="Heebo" fontSize="10" fill="var(--text-3)">
            {isHe ? 'קלוריות נותרו' : 'kcal left'}
          </text>
        </>
      )}
    </svg>
  );
}

function MacroBar({ label, current, target, unit, color }) {
  const pct = target > 0 ? Math.min((current / target) * 100, 100) : 0;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}>
        <span style={{ color: 'var(--text-2)', fontWeight: 500 }}>{label}</span>
        <span style={{ color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
          {Math.round(current)}/{target}{unit}
        </span>
      </div>
      <div style={{ height: 6, background: 'var(--border-subtle)', borderRadius: 99, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 99, transition: 'width 0.4s ease' }} />
      </div>
    </div>
  );
}

function HeroMacroBar({ label, current, target, color }) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
        <span style={{ color: '#93A0B4' }}>{label}</span>
        <span style={{ color: '#B9C4D2', fontWeight: 500 }}>{target > 0 ? `${Math.round(current)}/${target}g` : `${Math.round(current)}g`}</span>
      </div>
      <div style={{ height: 5, borderRadius: 3, background: 'var(--border-faint)' }}>
        <div style={{ width: `${pct}%`, height: 5, borderRadius: 3, background: color, transition: 'width .6s ease' }} />
      </div>
    </div>
  );
}

function QuickAction({ icon, label, sub, color, onClick }) {
  return (
    <button className="quick-action" onClick={onClick} type="button">
      <div className="quick-action__icon" style={{ background: `${color}1f`, color }}>
        {icon}
      </div>
      <div className="quick-action__body">
        <div className="quick-action__label">{label}</div>
        <div className="quick-action__sub">{sub}</div>
      </div>
      <span className="quick-action__arrow">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
      </span>
    </button>
  );
}

function getGreeting(lang) {
  const h = new Date().getHours();
  if (lang === 'he') {
    if (h < 5)  return 'לילה טוב';
    if (h < 12) return 'בוקר טוב';
    if (h < 17) return 'צהריים טובים';
    if (h < 21) return 'ערב טוב';
    return 'לילה טוב';
  } else {
    if (h < 5)  return 'Good night';
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    if (h < 21) return 'Good evening';
    return 'Good night';
  }
}

function formatDate(lang) {
  const d = new Date();
  if (lang === 'he') {
    const days = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
    const months = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
    return `${days[d.getDay()]}, ${d.getDate()} ב${months[d.getMonth()]}`;
  }
  return d.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
}

const BODY_UPDATE_KEY = 'bodyUpdateLastSeen';
function shouldShowBodyPrompt() {
  const last = localStorage.getItem(BODY_UPDATE_KEY);
  if (!last) {
    localStorage.setItem(BODY_UPDATE_KEY, String(Date.now()));
    return false;
  }
  return (Date.now() - parseInt(last)) >= 7 * 24 * 60 * 60 * 1000;
}
function dismissBodyPrompt() {
  localStorage.setItem(BODY_UPDATE_KEY, String(Date.now()));
}

// First-visit home: a simpler welcome variant instead of the full dashboard
// (calorie ring at 0/target, a week strip of empty cells, a sleep prompt) —
// which reads as clutter/failure on day one rather than a starting point.
// Same one-shot-flag pattern as the body prompt above.
const HOME_INTRO_KEY = 'areto:home-intro-seen';
function shouldShowHomeIntro() {
  return !localStorage.getItem(HOME_INTRO_KEY);
}
function dismissHomeIntro() {
  localStorage.setItem(HOME_INTRO_KEY, '1');
}

function OverviewTab({ profile, nutrition, todayNutrition, workoutHistory, userName, api, showXP, setActiveTab, progressionData, dailyStreak }) {
  const { t, lang } = useLang();
  const isHe = lang === 'he';
  const [showBodyPrompt, setShowBodyPrompt] = useState(() => shouldShowBodyPrompt());

  const calorieProgress = todayNutrition?.totalCalories || 0;
  // Targets are the server's numbers or nothing: no invented 2000 / 150 / 250 / 65.
  // 0 here means "unknown" — the screens below say so instead of showing it.
  const targetKnown = hasTargets(nutrition);
  const calorieTarget = targetKnown ? nutrition.calorieTarget : 0;
  const proteinProgress = todayNutrition?.totalProtein || 0;
  const proteinTarget = targetKnown ? (nutrition.macros?.protein || 0) : 0;
  const carbsProgress = todayNutrition?.totalCarbs || 0;
  const carbsTarget = targetKnown ? (nutrition.macros?.carbs || 0) : 0;
  const fatProgress = todayNutrition?.totalFat || 0;
  const fatTarget = targetKnown ? (nutrition.macros?.fat || 0) : 0;

  const calorieRemaining = Math.max(0, calorieTarget - calorieProgress);
  const caloriePct = calorieTarget > 0 ? Math.min(1, calorieProgress / calorieTarget) : 0;
  // Ring geometry matches the prototype: 124px box, r=55, 11px stroke.
  const R = 55, C = 2 * Math.PI * R;
  const ringOffset = (C * (1 - caloriePct)).toFixed(1);

  // Week strip
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dow = today.getDay();
  const weekStart = new Date(today); weekStart.setDate(today.getDate() - dow);
  const workoutDates = new Set((workoutHistory?.workouts || []).map(w => {
    const dt = new Date(w.date); dt.setHours(0, 0, 0, 0); return dt.getTime();
  }));
  const hasWorkoutToday = workoutDates.has(today.getTime());
  const dayLabels = isHe ? ['א','ב','ג','ד','ה','ו','ש'] : ['S','M','T','W','T','F','S'];
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(weekStart.getDate() + i);
    const ts = d.getTime();
    if (ts > today.getTime()) return { label: dayLabels[i], status: 'future' };
    if (ts === today.getTime()) return { label: dayLabels[i], status: 'today' };
    return { label: dayLabels[i], status: workoutDates.has(ts) ? 'full' : 'miss' };
  });

  // Next step
  const hasLoggedToday = (todayNutrition?.meals || []).length > 0;
  const proteinRemaining = Math.max(0, proteinTarget - proteinProgress);
  // Workout goal reached (same answer as the reminders and the workout tab): when
  // "today's workout is waiting" would be next, the whole card is left out.
  const workoutGoalMet = cycleStatus(workoutHistory, profile?.workoutsPerWeek).met;
  let nextTitle, nextSub, nextAction;
  let showNextStep = true;
  if (!hasLoggedToday) {
    nextTitle = !targetKnown
      ? (isHe ? 'התחל את היום' : 'Start your day')
      : (isHe ? `התחל את היום: ${calorieTarget.toLocaleString()} קלוריות ביעד` : `Start your day: ${calorieTarget.toLocaleString()} kcal target`);
    nextSub = isHe ? 'רשום את הארוחה הראשונה כדי להתחיל לעקוב.' : 'Log your first meal to start tracking.';
    nextAction = () => setActiveTab('nutrition');
  } else if (proteinRemaining > 30) {
    nextTitle = isHe ? `נותרו ${Math.round(proteinRemaining)}g חלבון להיעד` : `${Math.round(proteinRemaining)}g protein left`;
    nextSub = isHe ? 'שייק חלבון, יוגורט יווני או חזה עוף יסגרו את הפער.' : 'A shake, Greek yogurt, or chicken will close the gap.';
    nextAction = () => setActiveTab('nutrition');
  } else if (!hasWorkoutToday && workoutGoalMet) {
    showNextStep = false;
  } else if (!hasWorkoutToday) {
    nextTitle = isHe ? `אימון של היום מחכה לך` : `Today's workout is waiting`;
    nextSub = isHe ? `${profile?.workoutsPerWeek || 4} אימונים השבוע. אל תפספס.` : `${profile?.workoutsPerWeek || 4} workouts this week. Don't miss it.`;
    nextAction = () => setActiveTab('workout');
  } else {
    nextTitle = isHe ? 'כל הכבוד! עמדת ביעדים להיום' : 'Great work! All goals done for today';
    nextSub = isHe ? 'אכלת טוב ואימנת. נח ותתאושש.' : 'You ate well and trained. Rest and recover.';
    nextAction = () => {};
  }

  const streak = dailyStreak || 0;

  // First visit: nothing logged yet anywhere, ever. Show a short "get started"
  // screen instead of the full dashboard — a calorie ring at 0/target and a
  // week strip of empty cells reads as clutter (or failure) on day one, not a
  // starting point. Auto-dismisses the moment there's any real activity, so a
  // returning user is never stuck here past their first action.
  const [showFirstTime, setShowFirstTime] = useState(() => shouldShowHomeIntro());
  const isBrandNew = (workoutHistory?.workouts || []).length === 0 && !hasLoggedToday;
  useEffect(() => {
    if (showFirstTime && !isBrandNew) { dismissHomeIntro(); setShowFirstTime(false); }
  }, [showFirstTime, isBrandNew]);

  if (showFirstTime && isBrandNew) {
    return (
      <div style={{ paddingTop: 8 }}>
        <div style={{ textAlign: 'center', padding: '28px 8px 8px' }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, margin: '0 auto 18px', background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 4l1.7 4.6 4.8 1.7-4.8 1.7L12 16.6l-1.7-4.6-4.8-1.7 4.8-1.7z" />
            </svg>
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text-1)' }}>
            {isHe ? `ברוך הבא, ${userName || ''}` : `Welcome, ${userName || ''}`}
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--text-3)', marginTop: 6 }}>
            {isHe ? 'שני צעדים קטנים כדי להתחיל' : 'Two small steps to get started'}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20 }}>
          <button type="button" onClick={() => setActiveTab('nutrition')} style={{ textAlign: 'start', display: 'flex', alignItems: 'center', gap: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 16, padding: 16, cursor: 'pointer', fontFamily: 'inherit' }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3v18M5 3v4a3 3 0 0 0 6 0V3M17 21V3c-2 .8-3.5 3-3.5 5.5 0 2.3 1.5 4 3.5 4.5" /></svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>{isHe ? 'רשום ארוחה ראשונה' : 'Log your first meal'}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 2 }}>{!targetKnown
                ? (isHe ? 'היעד לא נטען' : 'Target not loaded')
                : (isHe ? `היעד שלך: ${calorieTarget.toLocaleString()} קלוריות ליום` : `Your target: ${calorieTarget.toLocaleString()} kcal/day`)}</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-4)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={isHe ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} /></svg>
          </button>

          <button type="button" onClick={() => setActiveTab('workout')} style={{ textAlign: 'start', display: 'flex', alignItems: 'center', gap: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 16, padding: 16, cursor: 'pointer', fontFamily: 'inherit' }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11" /></svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>{isHe ? 'התחל את האימון הראשון' : 'Start your first workout'}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 2 }}>{isHe ? `${profile?.workoutsPerWeek || 4} אימונים בשבוע בתוכנית שלך` : `${profile?.workoutsPerWeek || 4} workouts/week in your plan`}</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-4)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={isHe ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} /></svg>
          </button>
        </div>

        <button type="button" onClick={() => { dismissHomeIntro(); setShowFirstTime(false); }} style={{ display: 'block', width: '100%', textAlign: 'center', background: 'none', border: 'none', color: 'var(--text-4)', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', marginTop: 22, padding: 8 }}>
          {isHe ? 'דלג, עבור ישר לאפליקציה המלאה' : 'Skip, take me straight to the full app'}
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Weekly body-data prompt — slim inline row (prototype) */}
      {showBodyPrompt && (
        <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 14, padding: '11px 14px' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8F8AF7" strokeWidth="1.8" strokeLinecap="round" style={{ flexShrink: 0 }}>
            <rect x="3" y="9" width="18" height="6" rx="1.5" /><path d="M7 9v3M11 9v3M15 9v3" />
          </svg>
          <span style={{ flex: 1, fontSize: 13, color: '#93A0B4' }}>
            {isHe ? 'זה הזמן לעדכן נתוני גוף שבועיים' : 'Time for your weekly body check-in'}
          </span>
          <button type="button" onClick={() => { dismissBodyPrompt(); setShowBodyPrompt(false); setActiveTab('settings'); }}
            style={{ background: 'none', border: 'none', fontSize: 13, fontWeight: 600, color: '#2FE3C2', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
            {isHe ? 'עדכן' : 'Update'}
          </button>
          <button type="button" onClick={() => { dismissBodyPrompt(); setShowBodyPrompt(false); }} aria-label={isHe ? 'סגור' : 'Dismiss'}
            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 0 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5E6B7E" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}

      {/* Greeting — level pill sits inline next to the name (prototype) */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, color: 'var(--text-1)', margin: 0 }}>
            {userName ? `${getGreeting(lang)}, ${userName}` : (isHe ? 'ברוך שובך' : 'Welcome back')}
          </h1>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: '#8F8AF7', background: 'rgba(143,138,247,.1)', borderRadius: 999, padding: '3px 10px', flexShrink: 0 }}>
            {isHe ? `רמה ${progressionData?.level ?? 1}` : `Level ${progressionData?.level ?? 1}`}
          </span>
        </div>
        <div style={{ fontSize: 13.5, color: '#7C8798', marginTop: 4 }}>{formatDate(lang)}</div>
      </div>

      {/* Calorie ring card */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 22, padding: '22px 20px', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {/* Calorie ring — shows consumed of target (prototype) */}
          <div style={{ position: 'relative', width: 124, height: 124, flexShrink: 0 }}>
            <svg width="124" height="124" viewBox="0 0 128 128" style={{ transform: 'rotate(-90deg)' }}>
              <circle cx="64" cy="64" r="55" fill="none" stroke="var(--border-faint)" strokeWidth="11" />
              <circle cx="64" cy="64" r="55" fill="none" stroke="#2FE3C2" strokeWidth="11" strokeLinecap="round"
                strokeDasharray={C.toFixed(1)} strokeDashoffset={ringOffset}
                style={{ transition: 'stroke-dashoffset .6s ease' }} />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-1)', lineHeight: 1 }}>
                {Math.round(calorieProgress).toLocaleString()}
              </div>
              <div style={{ fontSize: 11, color: '#7C8798', marginTop: 4 }}>
                {!targetKnown
                  ? (isHe ? 'יעד לא נטען' : 'target not loaded')
                  : (isHe ? `מתוך ${calorieTarget.toLocaleString()} קק״ל` : `of ${calorieTarget.toLocaleString()} kcal`)}
              </div>
            </div>
          </div>
          {/* Macro bars */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <HeroMacroBar label={isHe ? 'חלבון' : 'Protein'} current={proteinProgress} target={proteinTarget} color="#F5698C" />
            <HeroMacroBar label={isHe ? 'פחמימות' : 'Carbs'} current={carbsProgress} target={carbsTarget} color="#4D9FFF" />
            <HeroMacroBar label={isHe ? 'שומן' : 'Fat'} current={fatProgress} target={fatTarget} color="#FFB648" />
          </div>
        </div>
        {/* CTA row */}
        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button onClick={() => setActiveTab('nutrition')} style={{ flex: 1.6, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: '#04241B', fontWeight: 700, border: 'none', borderRadius: 14, padding: 14, fontSize: 15.5, fontFamily: 'inherit', cursor: 'pointer' }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#04241B" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
            {isHe ? 'הוסף ארוחה' : 'Add meal'}
          </button>
          <button onClick={() => setActiveTab('workout')} style={{ flex: 1, background: 'var(--fill-faint)', border: '1px solid var(--border)', color: 'var(--text-1)', borderRadius: 14, padding: 14, fontSize: 15, fontFamily: 'inherit', cursor: 'pointer' }}>
            {isHe ? 'אימון' : 'Train'}
          </button>
        </div>
      </div>

      {/* Next Step card — icon beside the copy, single tinted block (prototype) */}
      {showNextStep && (
        <div style={{ marginBottom: 14, background: 'rgba(143,138,247,.07)', border: '1px solid rgba(143,138,247,.16)', borderRadius: 18, padding: '16px 18px', display: 'flex', gap: 13, alignItems: 'flex-start', cursor: 'pointer' }}
          onClick={nextAction} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && nextAction()}>
          <div style={{ width: 34, height: 34, borderRadius: 11, background: 'rgba(143,138,247,.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#8F8AF7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 4.5 13.5H11L9.5 22 18 10.5H12z"/></svg>
          </div>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-1)' }}>{nextTitle}</div>
            <div style={{ fontSize: 13, color: '#93A0B4', marginTop: 3, lineHeight: 1.6 }}>{nextSub}</div>
          </div>
        </div>
      )}

      {/* Week strip */}
      <div style={{ marginBottom: 14, background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 18, padding: '16px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-1)' }}>
            {isHe ? 'השבוע שלך' : 'Your week'}
          </span>
          {streak > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <img src="/streak-logo.png" alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
              <span style={{ fontSize: 12.5, color: 'var(--streak-text)', fontWeight: 500 }}>
                {streakHeadline(streak, isHe)}
              </span>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 7 }}>
          {week.map((day, i) => {
            const done = day.status === 'full';
            const isToday = day.status === 'today';
            return (
              <div key={i} style={{ flex: 1, textAlign: 'center' }}>
                <div style={{
                  height: 38, borderRadius: 11, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: done ? 'rgba(47,227,194,.14)' : isToday ? 'rgba(47,227,194,.05)' : 'var(--fill-ghost)',
                  border: done ? '1px solid rgba(47,227,194,.3)' : isToday ? '1.5px dashed rgba(47,227,194,.5)' : '1px solid var(--border-faint)',
                }}>
                  {done && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2FE3C2" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
                  )}
                </div>
                <div style={{ fontSize: 11, color: isToday ? '#2FE3C2' : '#7C8798', marginTop: 5, fontWeight: isToday ? 600 : 400 }}>{day.label}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sleep — compact row that opens the sleep sheet (prototype) */}
      <SleepTracker api={api} showXP={showXP} />
    </>
  );
}

// ── Settings v2 icons ──────────────────────────────────────────────────────
function StIc({ type, color = '#fff', size = 18 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (type === 'user')    return <svg {...p}><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.2-3 3.8-4.5 7-4.5s5.8 1.5 7 4.5"/></svg>;
  if (type === 'target')  return <svg {...p}><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>;
  if (type === 'flame')    return <svg {...p}><path d="M12 3c1 3.5 5 5.5 5 9.5a5 5 0 0 1-10 0C7 10 8.5 8.5 9.5 7c.5 1.5 1.3 2.4 2.8 3-.8-2.3-.8-4.7-.3-7z"/></svg>;
  if (type === 'dumbbell') return <svg {...p}><path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11"/></svg>;
  if (type === 'mail')    return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>;
  if (type === 'bell')    return <svg {...p}><path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M10.5 20a2 2 0 0 0 3 0"/></svg>;
  if (type === 'display') return <svg {...p}><path d="M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10z"/></svg>;
  if (type === 'globe')   return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 4 5.7 4 9s-1.4 6.4-4 9c-2.6-2.6-4-5.7-4-9s1.4-6.4 4-9z"/></svg>;
  if (type === 'sliders') return <svg {...p}><path d="M5 8h8M17 8h2M5 16h2M11 16h8"/><circle cx="15" cy="8" r="2.2"/><circle cx="9" cy="16" r="2.2"/></svg>;
  if (type === 'lock')    return <svg {...p}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>;
  if (type === 'shield')  return <svg {...p}><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/></svg>;
  if (type === 'logout')  return <svg {...p}><path d="M15 12H4M8 8l-4 4 4 4M15 4h5v16h-5"/></svg>;
  if (type === 'chat')    return <svg {...p}><path d="M4 5h16v11H8l-4 3z"/></svg>;
  return null;
}

function SettingsTab({ profile, nutrition, api, onUpdate, logout, userName, level, onExit, workoutHistory, focus, onFocusDone }) {
  const [adaptOn, setAdaptOn] = useState(() => isAdaptEnabled());
  const { t, lang, setLanguage } = useLang();
  const { theme, setTheme } = useTheme();
  const { openPrivacy, openTerms } = useLegal();
  const { user, refreshSessionWithPassword } = useAuth();
  const isHe = lang === 'he';

  // ── Navigation ───────────────────────────────────────────
  const [screen, setScreen] = useState(() => (focus === 'workoutsPerWeek' || focus === 'body' ? 'body' : 'home'));
  // Opened from the "goal reached" sheet: bring "workouts per week" into view and
  // highlight it for a moment. The goal itself is the user's to change and save.
  const goalFieldRef = useRef(null);
  const [flashGoal, setFlashGoal] = useState(false);
  useEffect(() => {
    if (focus === 'body') { if (onFocusDone) onFocusDone(); return; }
    if (focus !== 'workoutsPerWeek') return;
    setFlashGoal(true);
    if (onFocusDone) onFocusDone();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!flashGoal) return undefined;
    goalFieldRef.current?.scrollIntoView({ block: 'center' });
    const timer = setTimeout(() => setFlashGoal(false), 2600);
    return () => clearTimeout(timer);
  }, [flashGoal]);
  const [sheet,  setSheet]  = useState(null);
  const [toast,  setToast]  = useState('');
  const [search, setSearch] = useState('');
  const toastTimerRef = useRef(null);

  const flashToast = (msg) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = setTimeout(() => setToast(''), 2500);
  };
  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);

  // ── Body data ────────────────────────────────────────────
  const [weight, setWeight] = useState(profile?.weight || '');
  const [height, setHeight] = useState(profile?.height || '');
  const [goal,   setGoal]   = useState(profile?.goal   || 'maintain');
  const [gender, setGender] = useState(profile?.gender || 'male');
  const [workoutsPerWeek, setWorkoutsPerWeek] = useState(profile?.workoutsPerWeek || 3);

  // Account editable fields
  const [name, setName] = useState(userName || '');
  const [age, setAge]   = useState(profile?.age || '');

  // Equipment (Settings → Equipment). Old profiles may hold the coarse legacy
  // values, so go through the same normalisation the swap sheet uses.
  const [equipment, setEquipment] = useState(() => normalizeUserEquipment(profile?.equipment));

  // ── Notification preferences ──────────────────────────────────────
  // Preferences live in localStorage (notifConfig.mjs owns the keys). What is
  // actually scheduled is decided by notifPlan.mjs and applied by
  // useReminderSync at the top of the Dashboard; here we only edit the
  // preferences and ask for a re-sync.
  const [notifPrefs, setNotifPrefs] = useState(() => readPrefs(localStorage));
  // 'granted' | 'denied' | 'prompt' | null (web). Drives the explanation banner.
  const [notifPermStatus, setNotifPermStatus] = useState(null);
  const notifPermDenied = notifPermStatus === 'denied';
  useEffect(() => { getNotificationPermissionStatus().then(setNotifPermStatus).catch(() => null); }, []);

  const applyNotifChange = async (write, { turningOn = false } = {}) => {
    write(localStorage);
    setNotifPrefs(readPrefs(localStorage));
    // Ask for permission only when the user just switched something ON.
    const res = await syncReminders({ isHe, askPermission: turningOn }).catch(() => null);
    if (res?.permission) setNotifPermStatus(res.permission);
    window.dispatchEvent(new Event('areto:notif-prefs'));
    return res;
  };
  // Permission denied → put the switch back, so it never says "on" while nothing fires.
  const revertIfDenied = (res, undo) => {
    if (res && res.ok === false) { undo(localStorage); setNotifPrefs(readPrefs(localStorage)); }
  };
  const setNotifEnabled = async (type, enabled) => {
    const res = await applyNotifChange((st) => writeEnabled(st, type, enabled), { turningOn: enabled });
    if (enabled) revertIfDenied(res, (st) => writeEnabled(st, type, false));
  };
  const setNotifTime = (type, hhmm) => applyNotifChange((st) => writeTime(st, type, hhmm));
  const setNotifWeekday = (type, weekday) => applyNotifChange((st) => writeWeekday(st, type, weekday));
  const setNotifMaster = async (enabled) => {
    const res = await applyNotifChange((st) => writeMaster(st, enabled), { turningOn: enabled });
    if (enabled) revertIfDenied(res, (st) => writeMaster(st, false));
  };
  const setNotifCategory = async (category, enabled) => {
    const res = await applyNotifChange((st) => writeCategory(st, category, enabled), { turningOn: enabled });
    if (enabled) revertIfDenied(res, (st) => writeCategory(st, category, false));
  };
  const recheckNotifPermission = async () => {
    const status = await getNotificationPermissionStatus();
    setNotifPermStatus(status);
    if (status === 'granted') await syncReminders({ isHe }).catch(() => null);
  };

  const [loading, setLoading] = useState(false);
  const [dangerLoading, setDangerLoading] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  // Accessibility prefs — lifted to AccessibilityProvider (main.jsx) so they're
  // active from first paint, not just while this screen happens to be open.
  const { textSize, setTextSize, reduceMotion, setReduceMotion, highContrast, setHighContrast } = useAccessibility();

  // (There used to be a "two-factor auth" toggle here. It only wrote a localStorage flag; the server has no
  // second factor, so it promised protection that did not exist. Removed — QA finding F8b.)

  // Export my data: GET /user/export → a JSON file (share sheet / download / clipboard, by device).
  const [exporting, setExporting] = useState(false);
  async function handleExportData() {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await api('/user/export');
      const text = exportJson(data);
      const name = exportFileName();
      const file = typeof File === 'function' ? new File([text], name, { type: 'application/json' }) : null;
      const how = exportDelivery({
        canShareFile: !!(file && navigator.canShare && navigator.canShare({ files: [file] })),
        isNative: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()),
        isTouch: !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches),
        canCopy: !!(navigator.clipboard && navigator.clipboard.writeText),
      });
      if (how === 'share') {
        await navigator.share({ files: [file], title: name });
      } else if (how === 'clipboard') {
        await navigator.clipboard.writeText(text);
        flashToast(isHe ? 'הנתונים הועתקו ללוח. הדבק אותם בקובץ או בהודעה לעצמך' : 'Your data was copied. Paste it into a file or a note to keep it');
        return;
      } else {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      const c = exportCounts(data);
      flashToast(isHe
        ? `הנתונים יוצאו: ${c.meals} ארוחות, ${c.workouts} אימונים, ${c.sleep} לילות שינה`
        : `Exported: ${c.meals} meals, ${c.workouts} workouts, ${c.sleep} nights of sleep`);
    } catch (err) {
      if (err && err.name === 'AbortError') return; // the user closed the share sheet
      flashToast(friendlyError(err, isHe, isHe ? 'הייצוא נכשל' : 'Export failed'));
    } finally {
      setExporting(false);
    }
  }

  // Password reset (reuses /auth/forgot-password + /auth/reset-password)
  const [pwStep, setPwStep] = useState('idle'); // idle | code-sent | done
  const [pwCode, setPwCode] = useState('');
  const [pwNew,  setPwNew]  = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState('');

  async function handleSendPasswordCode() {
    if (!user?.email) { setPwError(isHe ? 'לא נמצאה כתובת אימייל' : 'No email on file'); return; }
    setPwLoading(true); setPwError('');
    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.message); }
      flashToast(isHe ? 'קוד נשלח לאימייל שלך' : 'Code sent to your email');
      setPwStep('code-sent');
    } catch (err) {
      setPwError(friendlyError(err, isHe, isHe ? 'שגיאה בשליחת הקוד' : 'Failed to send code'));
    } finally { setPwLoading(false); }
  }

  async function handleConfirmPasswordReset() {
    if (pwCode.length < 6) { setPwError(isHe ? 'הקוד חייב 6 ספרות' : 'Code must be 6 digits'); return; }
    if (pwNew.length < 8 || !/\d/.test(pwNew)) {
      setPwError(isHe ? 'הסיסמה חייבת להכיל לפחות 8 תווים וספרה אחת' : 'Password must be at least 8 characters and include a digit');
      return;
    }
    setPwLoading(true); setPwError('');
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: user.email, code: pwCode.trim(), newPassword: pwNew }),
      });
      // A password change ends every session, this one too: sign straight back in with the new
      // password so the user stays where they are. If that fails they land on the sign-in screen.
      try { await refreshSessionWithPassword(pwNew, user.email); } catch { /* next request signs out */ }
      setPwStep('done');
      flashToast(isHe ? 'הסיסמה שונתה' : 'Password changed');
      setPwCode(''); setPwNew('');
      setTimeout(() => setPwStep('idle'), 4000);
    } catch (err) {
      setPwError(friendlyError(err, isHe, isHe ? 'שגיאה באיפוס הסיסמה' : 'Reset failed'));
    } finally { setPwLoading(false); }
  }

  // Sign out of every device (security round 3, task 3): every token issued so far stops working,
  // this device's included, so it ends on the sign-in screen like a normal log out.
  const [logoutAllLoading, setLogoutAllLoading] = useState(false);
  async function handleLogoutAll() {
    if (logoutAllLoading) return;
    setLogoutAllLoading(true);
    try {
      await api('/auth/logout-all', { method: 'POST', body: '{}' });
      logout && logout();
    } catch (err) {
      flashToast(friendlyError(err, isHe, isHe ? 'הניתוק נכשל, נסה שוב' : 'Could not sign out, try again'));
      setLogoutAllLoading(false);
    }
  }

  function cancelPasswordReset() {
    setPwStep('idle'); setPwCode(''); setPwNew(''); setPwError('');
  }

  // ─── Live preview: how do current changes affect calorie target? ──
  // Mifflin-St Jeor (rough), then activity factor + goal adjustment.
  // Replicates the server-side formula closely enough for a preview.
  const liveCalories = useMemo(() => {
    const w = parseFloat(weight) || 0;
    const h = parseFloat(height) || 0;
    const a = profile?.age || 30;
    if (!w || !h) return null;

    const bmr = gender === 'female'
      ? 10 * w + 6.25 * h - 5 * a - 161
      : 10 * w + 6.25 * h - 5 * a + 5;

    const n = parseInt(workoutsPerWeek) || 0;
    const activityFactor = n <= 1 ? 1.2 : n <= 2 ? 1.375 : n <= 4 ? 1.55 : n <= 5 ? 1.725 : 1.9;
    const tdee = bmr * activityFactor;

    let target = tdee;
    if (goal === 'cut') target = tdee - 500;
    else if (goal === 'bulk') target = tdee + 350;

    return Math.round(target / 10) * 10;
  }, [weight, height, gender, workoutsPerWeek, goal, profile?.age]);

  const currentCalories = nutrition?.calorieTarget;
  const calorieDelta = (liveCalories != null && currentCalories) ? liveCalories - currentCalories : 0;

  async function handleSaveBody() {
    setLoading(true);
    try {
      const pw = parseFloat(weight); const ph = parseFloat(height);
      const saved = await api('/user/profile', {
        method: 'PUT',
        body: JSON.stringify({
          weight: isNaN(pw) ? profile?.weight : pw,
          height: isNaN(ph) ? profile?.height : ph,
          goal, gender,
          workoutsPerWeek: parseInt(workoutsPerWeek),
        }),
      });
      // Targets moved (weight ≥1 kg or goal changed): hand the change to the
      // nutrition tab, which shows the banner and rebuilds the menu if it may.
      if (saved?.targetChange) {
        try { localStorage.setItem('nutrition:targetChange', JSON.stringify({ ...saved.targetChange, at: Date.now() })); } catch { /* ignore */ }
        window.dispatchEvent(new Event('areto:targets-changed'));
      }
      onUpdate();
      flashToast(isHe ? 'נשמר ✓' : 'Saved ✓');
    } catch (err) {
      flashToast(err.message || (isHe ? 'שגיאה בשמירה' : 'Save failed'));
    } finally { setLoading(false); }
  }

  async function handleSaveEquipment() {
    if (!equipment.length) return;
    setLoading(true);
    try {
      await api('/user/profile', { method: 'PUT', body: JSON.stringify({ equipment }) });
      onUpdate();
      flashToast(isHe ? 'הציוד נשמר ✓' : 'Equipment saved ✓');
    } catch (err) {
      flashToast(err.message || (isHe ? 'שגיאה בשמירה' : 'Save failed'));
    } finally { setLoading(false); }
  }

  async function handleSaveAccount() {
    const payload = {};
    if (name.trim() && name.trim() !== (userName || '')) payload.name = name.trim();
    if (age && parseInt(age) !== profile?.age) payload.age = parseInt(age);
    if (!Object.keys(payload).length) { flashToast(isHe ? 'לא בוצעו שינויים' : 'No changes'); return; }
    setLoading(true);
    try {
      await api('/user/profile', { method: 'PUT', body: JSON.stringify(payload) });
      onUpdate();
      flashToast(isHe ? 'פרטי החשבון עודכנו ✓' : 'Account updated ✓');
    } catch (err) {
      flashToast(err.message || (isHe ? 'שגיאה בשמירה' : 'Save failed'));
    } finally { setLoading(false); }
  }

  async function handleResetData() {
    setDangerLoading(true);
    try {
      await api('/user/reset-data', { method: 'POST' });
      setSheet(null);
      flashToast(isHe ? 'הנתונים אופסו. טוען מחדש…' : 'Data reset. Reloading…');
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      flashToast(err.message || (isHe ? 'שגיאה באיפוס' : 'Reset failed'));
      setSheet(null);
    } finally { setDangerLoading(false); }
  }

  async function handleDeleteAccount() {
    setDangerLoading(true);
    try {
      await api('/user/account', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE' }) });
      logout && logout();
    } catch (err) {
      flashToast(err.message || (isHe ? 'שגיאה במחיקה' : 'Delete failed'));
      setSheet(null);
      setDangerLoading(false);
    }
  }

  const screenTitles = {
    home:     isHe ? 'הגדרות'          : 'Settings',
    body:     isHe ? 'נתוני גוף'       : 'Body data',
    goal:     isHe ? 'מטרת אימון'      : 'Training goal',
    equipment: isHe ? 'ציוד'           : 'Equipment',
    notif:    isHe ? 'התראות'           : 'Notifications',
    display:  isHe ? 'תצוגה'           : 'Display',
    language: isHe ? 'שפה'             : 'Language',
    access:   isHe ? 'נגישות'          : 'Accessibility',
    account:  isHe ? 'חשבון'           : 'Account',
    security: isHe ? 'אבטחה'           : 'Security',
    privacy:  isHe ? 'פרטיות ונתונים'  : 'Privacy & data',
  };

  const allItems = [
    { screen: 'body',     label: isHe ? 'משקל וגובה'   : 'Weight & height' },
    { screen: 'body',     label: isHe ? 'מגדר'          : 'Gender' },
    { screen: 'goal',     label: isHe ? 'חיטוב'   : 'Cut' },
    { screen: 'goal',     label: isHe ? 'עלייה במסה'    : 'Bulk' },
    { screen: 'equipment', label: isHe ? 'ציוד זמין'     : 'Available equipment' },
    { screen: 'equipment', label: isHe ? 'חדר כושר'      : 'Gym' },
    { screen: 'notif',    label: isHe ? 'תזכורת אימון'  : 'Workout reminder' },
    { screen: 'notif',    label: isHe ? 'תזכורת ארוחת בוקר'    : 'Breakfast reminder' },
    { screen: 'notif',    label: isHe ? 'תזכורת ארוחת צהריים'  : 'Lunch reminder' },
    { screen: 'notif',    label: isHe ? 'תזכורת ארוחת ערב'     : 'Dinner reminder' },
    { screen: 'notif',    label: isHe ? 'תזכורת שינה'   : 'Sleep reminder' },
    { screen: 'notif',    label: isHe ? 'התראת רצף'     : 'Streak alert' },
    { screen: 'notif',    label: isHe ? 'סיכום שבועי'   : 'Weekly recap' },
    { screen: 'notif',    label: isHe ? 'שעת התראה'     : 'Reminder time' },
    { screen: 'display',  label: isHe ? 'ערכת צבעים'    : 'Theme' },
    { screen: 'access',   label: isHe ? 'גודל טקסט'     : 'Text size' },
    { screen: 'account',  label: isHe ? 'שם פרטי'       : 'First name' },
    { screen: 'security', label: isHe ? 'סיסמה'         : 'Password' },
    { screen: 'privacy',  label: isHe ? 'מחיקת חשבון'   : 'Delete account' },
  ];

  const goalLabels = {
    cut:      isHe ? 'חיטוב'  : 'Cut',
    bulk:     isHe ? 'מסה'    : 'Bulk',
    maintain: isHe ? 'שמירה'  : 'Maintain',
  };
  const enabledNotifs = notifPrefs.master
    ? Object.keys(NOTIF_TYPES).filter((t) => NOTIF_TYPES[t].derivedFrom == null && isActive(notifPrefs, t)).length
    : 0;

  const sections = [
    { id: 'body',     icon: 'user',    label: isHe ? 'נתוני גוף'      : 'Body data',      sub: isHe ? 'משקל, גובה, מגדר'       : 'Weight, height, gender',
      value: weight && height ? (isHe ? `${weight} ק״ג · ${height}` : `${weight} kg · ${height}`) : null },
    { id: 'goal',     icon: 'target',  label: isHe ? 'מטרת אימון'     : 'Training goal',  sub: isHe ? 'חיטוב, עלייה במסה, שמירה'     : 'Cut, bulk, maintain',
      value: goalLabels[goal] || null },
    { id: 'equipment', icon: 'dumbbell', label: isHe ? 'ציוד'          : 'Equipment',      sub: isHe ? 'מה זמין לך, להחלפת תרגילים' : 'What you have, for exercise swaps',
      value: equipment.length ? (isHe ? `${equipment.length} נבחרו` : `${equipment.length} selected`) : null },
    { id: 'account',  icon: 'mail',    label: isHe ? 'חשבון'           : 'Account',        sub: isHe ? 'שם וגיל'                 : 'Name and age' },
    { id: 'notif',    icon: 'bell',    label: isHe ? 'התראות'          : 'Notifications',  sub: isHe ? 'תזכורות יומיות'          : 'Daily reminders',
      value: enabledNotifs ? (isHe ? `${enabledNotifs} פעילות` : `${enabledNotifs} on`) : (isHe ? 'כבוי' : 'Off') },
    { id: 'display',  icon: 'display', label: isHe ? 'תצוגה'          : 'Display',        sub: isHe ? 'ערכת צבעים'                : 'Theme',
      value: theme === 'dark' ? (isHe ? 'כהה' : 'Dark') : (isHe ? 'בהיר' : 'Light') },
    { id: 'language', icon: 'globe',   label: isHe ? 'שפה'             : 'Language',       sub: 'עברית / English',
      value: lang === 'he' ? 'עברית' : 'English' },
    { id: 'access',   icon: 'sliders', label: isHe ? 'נגישות'          : 'Accessibility',  sub: isHe ? 'גודל טקסט, ניגודיות'    : 'Text size, contrast' },
    { id: 'security', icon: 'lock',    label: isHe ? 'אבטחה'           : 'Security',       sub: isHe ? 'סיסמה ואימות'            : 'Password and auth' },
    { id: 'privacy',  icon: 'shield',  label: isHe ? 'פרטיות ונתונים'  : 'Privacy & data', sub: isHe ? 'ייצוא, איפוס, מחיקה'    : 'Export, reset, delete' },
  ];

  // The prototype groups the eight sections under three headers.
  const navGroups = [
    { label: isHe ? 'פרופיל'          : 'Profile',            ids: ['body', 'goal', 'equipment', 'account'] },
    { label: isHe ? 'העדפות'          : 'Preferences',        ids: ['notif', 'display', 'language', 'access'] },
    { label: isHe ? 'פרטיות ואבטחה'   : 'Privacy & security', ids: ['security', 'privacy'] },
  ];

  // Results render inside <SettingsSearch/>; here we only need to know whether
  // to hide the section nav list (2-char threshold matches the component).
  const searchActive = search.trim().length >= 2;

  // Searchable corpus: the leaf settings (title only) plus each section's
  // name + description (as body), so searching a category name like "מטרה"
  // or "notifications" surfaces the right screen even with no exact leaf.
  const searchItems = [
    ...allItems,
    ...sections.map(s => ({ screen: s.id, label: s.label, body: s.sub })),
  ];

  const displayName = userName || (isHe ? 'משתמש' : 'User');
  const initials = displayName.split(' ').map(w => w[0]).filter(Boolean).join('').slice(0, 2).toUpperCase();

  const inputStyle = {
    width: '100%', padding: '12px 14px',
    background: 'var(--bg-input)', border: '1px solid var(--border-subtle)',
    borderRadius: 'var(--r-md)', color: 'var(--text-1)', fontSize: 15,
    outline: 'none', boxSizing: 'border-box',
  };

  const chipStyle = (active) => ({
    padding: '10px 14px', borderRadius: 'var(--r-md)',
    border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
    background: active ? 'var(--accent-glow)' : 'var(--bg-input)',
    cursor: 'pointer', textAlign: 'center',
    color: active ? 'var(--accent)' : 'var(--text-2)',
    fontWeight: active ? 600 : 500, fontSize: 13, transition: 'all 0.15s',
  });

  function NavItem({ sectionId, icon, label, value }) {
    return (
      <button type="button" className="st2-nav-item" onClick={() => setScreen(sectionId)}>
        <span className="st2-nav-icon"><StIc type={icon} color="var(--accent)" size={19} /></span>
        <span className="st2-nav-text">
          <span className="st2-nav-label">{label}</span>
        </span>
        {value && <span className="st2-nav-value">{value}</span>}
        <span className="st2-nav-chevron" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={isHe ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} />
          </svg>
        </span>
      </button>
    );
  }

  function ToggleRow({ label, sub, value, onChange }) {
    return (
      <div className="st2-toggle-row">
        <div>
          <div className="st2-toggle-label">{label}</div>
          {sub && <div className="st2-toggle-sub">{sub}</div>}
        </div>
        <button
          type="button"
          className={`st2-toggle${value ? ' st2-toggle--on' : ''}`}
          onClick={() => onChange(!value)}
          aria-pressed={value}
        >
          <span className="st2-toggle-knob" />
        </button>
      </div>
    );
  }

  // One reminder: its switch, then (while on) its time and, for the weekly
  // recap, the weekday. A late-night/early-morning time gets a gentle warning.
  const WEEKDAYS = isHe
    ? ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
    : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function NotifRow({ type, label, sub }) {
    const item = notifPrefs.items[type];
    const quiet = isQuietTime(item.time);
    return (
      <div className="st2-notif-row">
        <ToggleRow label={label} sub={sub} value={item.enabled} onChange={(v) => setNotifEnabled(type, v)} />
        {item.enabled && (
          <div className="st2-notif-time">
            {NOTIF_TYPES[type].kind === 'weekly' && (
              <select
                className="st2-time-input"
                aria-label={isHe ? 'יום בשבוע' : 'Day of the week'}
                value={item.weekday}
                onChange={(e) => setNotifWeekday(type, Number(e.target.value))}
              >
                {WEEKDAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
              </select>
            )}
            <span className="st2-notif-time-label">{isHe ? 'שעה' : 'Time'}</span>
            <input
              type="time"
              className="st2-time-input"
              value={fmtTime(item.time)}
              onChange={(e) => e.target.value && setNotifTime(type, e.target.value)}
            />
          </div>
        )}
        {item.enabled && quiet && (
          <div className="st2-notif-hint">
            {isHe ? 'השעה הזאת, בין 23:00 ל-06:00, עלולה להעיר אותך. אפשר לבחור שעה אחרת.' : 'This time, between 11 pm and 6 am, may wake you. Pick another time if you like.'}
          </div>
        )}
      </div>
    );
  }

  // A category header with its own switch; its rows dim while it (or the
  // master switch) is off.
  function NotifGroup({ category, children }) {
    const on = notifPrefs.master && notifPrefs.categories[category];
    return (
      <div className={`st2-notif-group${on ? '' : ' st2-notif-group--off'}`}>
        <div className="st2-notif-group__head">
          <span>{isHe ? CATEGORY_LABELS[category].he : CATEGORY_LABELS[category].en}</span>
          <button
            type="button"
            className={`st2-toggle st2-toggle--sm${notifPrefs.categories[category] ? ' st2-toggle--on' : ''}`}
            onClick={() => setNotifCategory(category, !notifPrefs.categories[category])}
            aria-pressed={notifPrefs.categories[category]}
            aria-label={isHe ? CATEGORY_LABELS[category].he : CATEGORY_LABELS[category].en}
          >
            <span className="st2-toggle-knob" />
          </button>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="st2-root" dir={isHe ? 'rtl' : 'ltr'}>

      {/* ── Header: back arrow + title, inline (prototype) ──── */}
      <div className="st2-topbar">
        <button
          className="st2-back"
          onClick={() => (screen === 'home' ? onExit && onExit() : setScreen('home'))}
          aria-label={isHe ? 'חזרה' : 'Back'}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={isHe ? 'M4 12h16M14 6l6 6-6 6' : 'M20 12H4M10 6l-6 6 6 6'} />
          </svg>
        </button>
        <h1 className="st2-topbar-title">{screenTitles[screen] ?? screenTitles.home}</h1>
      </div>

      {/* ── Home ─────────────────────────────────────────────── */}
      {screen === 'home' && (
        <div className="st2-screen">
          <div className="st2-profile-card">
            <div className="st2-avatar">{initials}</div>
            <div className="st2-profile-text">
              <div className="st2-profile-name">{displayName}</div>
              <div className="st2-profile-email">{user?.email || ''}</div>
            </div>
            {level != null && (
              <span className="st2-profile-level">{isHe ? `רמה ${level}` : `Level ${level}`}</span>
            )}
          </div>

          <SettingsSearch
            items={searchItems}
            sections={sections}
            query={search}
            setQuery={setSearch}
            onNavigate={(screen) => setScreen(screen)}
            isHe={isHe}
          />

          {!searchActive && (
            <>
              {navGroups.map(g => (
                <div className="st2-nav-list" key={g.label}>
                  <div className="st2-nav-group-label">{g.label}</div>
                  <div className="st2-nav-group">
                    {g.ids.map(id => {
                      const s = sections.find(x => x.id === id);
                      return <NavItem key={id} sectionId={id} icon={s.icon} label={s.label} value={s.value} />;
                    })}
                  </div>
                </div>
              ))}

              <button type="button" className="st2-logout-row" onClick={() => setSheet('logout')}>
                <StIc type="logout" color="var(--c-protein)" size={18} />
                <span>{isHe ? 'התנתק' : 'Log out'}</span>
              </button>
            </>
          )}

          <div className="st2-version">{`Areto v${__APP_VERSION__}`}</div>
        </div>
      )}

      {/* ── Body data ─────────────────────────────────────────── */}
      {screen === 'body' && (
        <div className="st2-screen">
          <p className="st2-section-desc">
            {isHe ? 'משקל וגובה משפיעים ישירות על יעד הקלוריות שלך.' : 'Weight and height directly affect your calorie target.'}
          </p>
          <div className="st2-field-row">
            <div className="st2-field">
              <label className="st2-label">{t.weightLabel}</label>
              <input type="number" value={weight} onChange={e => setWeight(e.target.value)} min="30" max="300" step="0.1" style={inputStyle} />
            </div>
            <div className="st2-field">
              <label className="st2-label">{t.heightLabel}</label>
              <input type="number" value={height} onChange={e => setHeight(e.target.value)} min="100" max="250" step="0.1" style={inputStyle} />
            </div>
          </div>

          <label className="st2-label">{t.genderLabel}</label>
          <div className="st2-chip-row">
            {[{ value: 'male', label: t.male }, { value: 'female', label: t.female }].map(g => (
              <div key={g.value} onClick={() => setGender(g.value)} style={chipStyle(gender === g.value)}>{g.label}</div>
            ))}
          </div>

          <div ref={goalFieldRef} className={`st2-goal-field${flashGoal ? ' st2-goal-field--flash' : ''}`}>
            <label className="st2-label">{t.workoutsPerWeek}</label>
            <div className="st2-chip-row">
              {[1,2,3,4,5,6,7].map(n => (
                <div key={n} onClick={() => setWorkoutsPerWeek(n)} style={{ ...chipStyle(workoutsPerWeek == n), flex: 1, padding: '10px 4px' }}>{n}</div>
              ))}
            </div>
          </div>

          {liveCalories != null && (
            <div className="st2-live-preview">
              <span style={{ display: 'flex' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--violet, #8F8AF7)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4l1.7 4.6 4.8 1.7-4.8 1.7L12 16.6l-1.7-4.6-4.8-1.7 4.8-1.7z" /></svg>
              </span>
              <span>
                {isHe
                  ? <>יעד קלוריות: <strong>{liveCalories.toLocaleString()}</strong></>
                  : <>Calorie target: <strong>{liveCalories.toLocaleString()}</strong></>}
                {calorieDelta !== 0 && (
                  <span className={`st2-delta${calorieDelta > 0 ? ' st2-delta--up' : ' st2-delta--down'}`}>
                    {calorieDelta > 0 ? '+' : ''}{calorieDelta}
                  </span>
                )}
              </span>
            </div>
          )}

          <ToggleRow
            label={isHe ? 'התאמת אימונים להתקדמות' : 'Adapt workouts to my progress'}
            sub={isHe ? 'באימון חי: הצעה למשקל ולחזרות לפי מה שביצעת בפעמים הקודמות, עם הסבר. אפשר לכבות.' : 'In a live workout: a weight and rep suggestion based on your last sessions, with the reason. You can turn it off.'}
            value={adaptOn}
            onChange={(v) => { setAdaptEnabled(v); setAdaptOn(v); }}
          />
          <button className="btn btn-primary st2-save-btn" disabled={loading} onClick={handleSaveBody}>
            {loading ? t.saving : t.saveChanges}
          </button>
        </div>
      )}

      {/* ── Equipment ─────────────────────────────────────────── */}
      {screen === 'equipment' && (
        <div className="st2-screen">
          <p className="st2-section-desc">
            {isHe
              ? 'סמן מה יש לך זמין. החלפות התרגילים יוצעו לפי הציוד הזה. התוכנית השבועית עצמה לא משתנה.'
              : 'Tick what you have. Exercise swaps are matched to this equipment. Your weekly plan itself does not change.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <div
              role="button" tabIndex={0} aria-pressed={isGymKitOn(equipment)}
              onClick={() => setEquipment((prev) => toggleGymKit(prev))}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEquipment((prev) => toggleGymKit(prev)); } }}
              style={chipStyle(isGymKitOn(equipment))}
            >
              {isGymKitOn(equipment) ? '✓ ' : ''}{isHe ? GYM_LABEL.he : GYM_LABEL.en}
            </div>
            {EQUIPMENT_OPTIONS.map((eq) => {
              const on = equipment.includes(eq.value);
              return (
                <div
                  key={eq.value}
                  role="button" tabIndex={0} aria-pressed={on}
                  onClick={() => setEquipment((prev) => toggleEquipment(prev, eq.value))}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEquipment((prev) => toggleEquipment(prev, eq.value)); } }}
                  style={chipStyle(on)}
                >
                  {on ? '✓ ' : ''}{isHe ? eq.he : eq.en}
                </div>
              );
            })}
          </div>
          <div className="st2-section-desc" style={{ marginTop: 14 }}>
            {equipment.length > 0
              ? (isHe ? `נבחרו ${equipment.length}` : `${equipment.length} selected`)
              : (isHe ? 'בחר לפחות פריט אחד, או "בלי ציוד"' : 'Pick at least one, or "No equipment"')}
          </div>
          <button className="btn btn-primary st2-save-btn" disabled={loading || equipment.length === 0} onClick={handleSaveEquipment}>
            {loading ? t.saving : t.saveChanges}
          </button>
        </div>
      )}

      {/* ── Goal ─────────────────────────────────────────────── */}
      {screen === 'goal' && (
        <div className="st2-screen">
          <p className="st2-section-desc">
            {isHe ? 'קובע את חלוקת המאקרו ואת הגירעון / עודף הקלוריות.' : 'Sets macro split and calorie deficit/surplus.'}
          </p>
          <div className="st2-goal-grid">
            {[
              { value: 'cut',      icon: 'flame',    color: 'var(--streak, #FF9A4D)', label: t.goalCut,      desc: t.goalCutDesc },
              { value: 'bulk',     icon: 'dumbbell', color: 'var(--accent)',          label: t.goalBulk,     desc: t.goalBulkDesc },
              { value: 'maintain', icon: 'target',   color: 'var(--violet, #8F8AF7)', label: t.goalMaintain, desc: t.goalMaintainDesc },
            ].map(g => (
              <button key={g.value} type="button" className={`goal-option${goal === g.value ? ' selected' : ''}`} onClick={() => setGoal(g.value)}>
                <div className="goal-icon"><StIc type={g.icon} color={g.color} size={22} /></div>
                <div className="goal-label">{g.label}</div>
                <div className="goal-desc">{g.desc}</div>
              </button>
            ))}
          </div>
          {liveCalories != null && (
            <div className="st2-live-preview">
              <span style={{ display: 'flex' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4l1.7 4.6 4.8 1.7-4.8 1.7L12 16.6l-1.7-4.6-4.8-1.7 4.8-1.7z" /></svg>
              </span>
              <span>
                {isHe ? <>יעד יומי: <strong>{liveCalories.toLocaleString()} קק״ל</strong></> : <>Daily target: <strong>{liveCalories.toLocaleString()} kcal</strong></>}
              </span>
            </div>
          )}
          <button className="btn btn-primary st2-save-btn" disabled={loading} onClick={handleSaveBody}>
            {loading ? t.saving : t.saveChanges}
          </button>
        </div>
      )}

      {/* ── Notifications ─────────────────────────────────────── */}
      {screen === 'notif' && (
        <div className="st2-screen">
          {notifPermDenied && (
            <div className="st2-warn-banner">
              <div>
                {isHe
                  ? 'ההתראות חסומות במכשיר, ולכן התזכורות לא יישלחו. כדי לאפשר: הגדרות הטלפון ← אפליקציות ← Areto ← התראות ← אפשר. אחר כך חזור לכאן ולחץ "בדוק שוב".'
                  : 'Notifications are blocked on this device, so reminders can’t be sent. To allow them: Phone Settings → Apps → Areto → Notifications → Allow. Then come back and tap “Check again”.'}
              </div>
              <button type="button" className="st2-warn-banner__btn" onClick={recheckNotifPermission}>
                {isHe ? 'בדוק שוב' : 'Check again'}
              </button>
            </div>
          )}
          <ToggleRow
            label={isHe ? 'כל ההתראות' : 'All notifications'}
            sub={isHe ? 'מתג ראשי לכל התזכורות' : 'Master switch for every reminder'}
            value={notifPrefs.master}
            onChange={setNotifMaster}
          />
          <NotifGroup category="workout">
            <NotifRow type="workout" label={isHe ? 'תזכורת אימון' : 'Workout reminder'}
              sub={isHe ? 'לא נשלחת אחרי היעד השבועי, או אחרי שכבר התאמנת היום' : 'Skipped once you hit your weekly goal or already trained today'} />
          </NotifGroup>
          <NotifGroup category="nutrition">
            <NotifRow type="meal_morning" label={isHe ? 'ארוחת בוקר' : 'Breakfast'}
              sub={isHe ? 'לא נשלחת אם הארוחה כבר סומנה או נרשמה' : 'Skipped if the meal is already ticked or logged'} />
            <NotifRow type="meal_afternoon" label={isHe ? 'ארוחת צהריים' : 'Lunch'}
              sub={isHe ? 'לא נשלחת אם הארוחה כבר סומנה או נרשמה' : 'Skipped if the meal is already ticked or logged'} />
            <NotifRow type="meal_evening" label={isHe ? 'ארוחת ערב' : 'Dinner'}
              sub={isHe ? 'לא נשלחת אם הארוחה כבר סומנה או נרשמה' : 'Skipped if the meal is already ticked or logged'} />
          </NotifGroup>
          <NotifGroup category="streak">
            <NotifRow type="streak" label={isHe ? 'התראת רצף' : 'Streak alert'}
              sub={isHe ? 'לא נשלחת אם כבר פעלת היום' : 'Skipped if you already did something today'} />
          </NotifGroup>
          <NotifGroup category="sleep">
            <NotifRow type="sleep_prompt" label={isHe ? 'תזכורת שינה' : 'Sleep reminder'}
              sub={isHe ? 'בבוקר, ותזכורת נוספת אחרי שעתיים, עד שמעדכנים' : 'In the morning, plus one follow-up 2 hours later, until you log it'} />
          </NotifGroup>
          <NotifGroup category="weekly">
            <NotifRow type="weekly" label={isHe ? 'סיכום שבועי' : 'Weekly recap'}
              sub={isHe ? 'פעם בשבוע, ביום שתבחר' : 'Once a week, on the day you choose'} />
          </NotifGroup>
        </div>
      )}

      {/* ── Language ─────────────────────────────────────────── */}
      {screen === 'language' && (
        <div className="st2-screen">
          <label className="st2-label">{t.language}</label>
          <div className="st2-chip-row">
            {[{ value: 'he', label: t.hebrew }, { value: 'en', label: t.english }].map(l => (
              <div key={l.value} onClick={() => setLanguage(l.value)} style={chipStyle(lang === l.value)}>{l.label}</div>
            ))}
          </div>
        </div>
      )}

      {/* ── Display ──────────────────────────────────────────── */}
      {screen === 'display' && (
        <div className="st2-screen">
          <label className="st2-label">{isHe ? 'ערכת צבעים' : 'Theme'}</label>
          <div className="st2-chip-row">
            <div onClick={() => setTheme('dark')} style={chipStyle(theme === 'dark')}>{isHe ? 'כהה' : 'Dark'}</div>
            <div onClick={() => setTheme('light')} style={chipStyle(theme === 'light')}>{isHe ? 'בהיר' : 'Light'}</div>
          </div>
        </div>
      )}

      {/* ── Accessibility ─────────────────────────────────────── */}
      {screen === 'access' && (
        <div className="st2-screen">
          <label className="st2-label">{isHe ? 'גודל טקסט' : 'Text size'}</label>
          <div className="st2-chip-row">
            {[
              { value: 'small',  label: isHe ? 'קטן'  : 'Small' },
              { value: 'normal', label: isHe ? 'רגיל' : 'Normal' },
              { value: 'large',  label: isHe ? 'גדול' : 'Large' },
            ].map(s => (
              <div key={s.value} onClick={() => setTextSize(s.value)} style={chipStyle(textSize === s.value)}>{s.label}</div>
            ))}
          </div>
          <div style={{ marginTop: 20 }}>
            <ToggleRow label={isHe ? 'הפחת תנועה' : 'Reduce motion'} sub={isHe ? 'פחות אנימציות' : 'Fewer animations'} value={reduceMotion} onChange={setReduceMotion} />
            <ToggleRow label={isHe ? 'ניגודיות גבוהה' : 'High contrast'} sub={isHe ? 'קווי מתאר בולטים יותר' : 'Stronger outlines'} value={highContrast} onChange={setHighContrast} />
          </div>
        </div>
      )}

      {/* ── Account ───────────────────────────────────────────── */}
      {screen === 'account' && (
        <div className="st2-screen">
          <div className="st2-field">
            <label className="st2-label">{isHe ? 'שם פרטי' : 'Name'}</label>
            <input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={50} placeholder={isHe ? 'שם פרטי' : 'First name'} style={inputStyle} />
          </div>
          <div className="st2-field" style={{ marginTop: 14 }}>
            <label className="st2-label">{isHe ? 'גיל' : 'Age'}</label>
            <input type="number" value={age} onChange={e => setAge(e.target.value)} min="13" max="120" style={inputStyle} />
          </div>
          <button className="btn btn-primary st2-save-btn" disabled={loading} onClick={handleSaveAccount}>
            {loading ? t.saving : t.saveChanges}
          </button>
        </div>
      )}

      {/* ── Security ──────────────────────────────────────────── */}
      {screen === 'security' && (
        <div className="st2-screen">
          {!user?.googleId && (
            <div className="st2-section-block">
              <div className="st2-block-title">{isHe ? 'איפוס סיסמה' : 'Reset password'}</div>
              <div className="st2-block-sub">
                {pwStep === 'idle'
                  ? (isHe ? `נשלח קוד לכתובת ${user?.email || '—'}.` : `We'll send a code to ${user?.email || '—'}.`)
                  : pwStep === 'code-sent'
                  ? (isHe ? 'הזן את הקוד ובחר סיסמה חדשה.' : 'Enter the code and choose a new password.')
                  : (isHe ? 'הסיסמה עודכנה.' : 'Password updated.')}
              </div>
              {pwStep === 'idle' && (
                <button className="st2-action-btn" disabled={pwLoading} onClick={handleSendPasswordCode}>
                  {pwLoading ? (isHe ? 'שולח…' : 'Sending…') : (isHe ? 'שלח קוד' : 'Send code')}
                </button>
              )}
              {pwStep === 'code-sent' && (
                <div className="st2-pw-form">
                  <label className="st2-label">{isHe ? 'קוד אימות (6 ספרות)' : 'Verification code (6 digits)'}</label>
                  <input
                    type="text" inputMode="numeric"
                    value={pwCode} onChange={e => setPwCode(e.target.value.replace(/\D/g,'').slice(0,6))}
                    placeholder="000000"
                    style={{ ...inputStyle, direction: 'ltr', textAlign: 'center', fontSize: 22, letterSpacing: 8, fontWeight: 700, marginBottom: 10 }}
                    autoComplete="one-time-code"
                  />
                  <label className="st2-label">{isHe ? 'סיסמה חדשה' : 'New password'}</label>
                  <input
                    type="password" value={pwNew} onChange={e => setPwNew(e.target.value)}
                    placeholder={isHe ? 'לפחות 8 תווים, כולל ספרה אחת' : 'At least 8 characters, including a digit'}
                    style={{ ...inputStyle, direction: 'ltr', marginBottom: 10 }}
                    autoComplete="new-password"
                  />
                  {pwError && <div className="error-message" style={{ marginBottom: 10 }}>{pwError}</div>}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="st2-action-btn" disabled={pwLoading || pwCode.length < 6 || pwNew.length < 8} onClick={handleConfirmPasswordReset}>
                      {pwLoading ? (isHe ? 'מאפס…' : 'Resetting…') : (isHe ? 'אפס סיסמה' : 'Reset password')}
                    </button>
                    <button className="st2-cancel-btn" onClick={cancelPasswordReset}>{isHe ? 'ביטול' : 'Cancel'}</button>
                  </div>
                  <button className="st2-resend-btn" onClick={handleSendPasswordCode} disabled={pwLoading}>
                    {isHe ? 'שלח קוד מחדש' : 'Resend code'}
                  </button>
                </div>
              )}
              {pwStep === 'done' && (
                <div style={{ color: 'var(--success, #22c55e)', fontSize: 16, marginTop: 10, fontWeight: 600 }}>
                  ✓ {isHe ? 'הסיסמה שונתה' : 'Password changed'}
                </div>
              )}
              {pwStep === 'idle' && pwError && <div className="error-message" style={{ marginTop: 10 }}>{pwError}</div>}
            </div>
          )}
        </div>
      )}

      {/* ── Privacy & Data ────────────────────────────────────── */}
      {screen === 'privacy' && (
        <div className="st2-screen">
          <p className="st2-section-desc">
            {isHe
              ? 'הנתונים שלך נשמרים מוצפנים ומשמשים רק לחישוב יעדים אישיים. אנחנו לא מוכרים מידע.'
              : 'Your data is encrypted and used only to compute personal targets. We never sell data.'}
          </p>
          <div className="st2-links">
            <button className="st2-link-btn" onClick={openPrivacy}>{isHe ? '› מדיניות פרטיות' : '› Privacy policy'}</button>
            <button className="st2-link-btn" onClick={openTerms}>{isHe ? '› תנאי שימוש' : '› Terms of service'}</button>
          </div>

          {/* The one place the food databases are credited (lib/foodAttribution.mjs, docs/food-sources.md §8–9). */}
          {(() => {
            const a = attributionText(isHe);
            return (
              <div className="st2-section-desc" style={{ marginTop: 16 }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>{a.title}</div>
                <div style={{ marginBottom: 6 }}>{a.intro}</div>
                <ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 4 }}>
                  {a.sources.map((s) => (
                    <li key={s.text} dir="auto">
                      {s.text}
                      {s.license && <> · <a href={s.license} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>{a.licenseLabel}</a></>}
                    </li>
                  ))}
                </ul>
                <div style={{ marginTop: 6 }}>{a.note}</div>
              </div>
            );
          })()}

          <div className="st2-danger-section">
            <div className="st2-danger-title">{isHe ? 'פעולות מסוכנות' : 'Danger zone'}</div>


            <div className="st2-danger-row">
              <div>
                <div className="st2-danger-label">{isHe ? 'ייצוא נתונים' : 'Export data'}</div>
                <div className="st2-danger-sub">{isHe ? 'הורדת הנתונים כ-JSON.' : 'Download your data as JSON.'}</div>
              </div>
              <button className="st2-danger-btn" onClick={handleExportData} disabled={exporting}>
                {exporting ? (isHe ? 'מייצא…' : 'Exporting…') : (isHe ? 'ייצוא' : 'Export')}
              </button>
            </div>

            <div className="st2-danger-row">
              <div>
                <div className="st2-danger-label">{isHe ? 'איפוס נתונים' : 'Reset all data'}</div>
                <div className="st2-danger-sub">{isHe ? 'מחיקת אימונים, ארוחות ומדידות. החשבון נשמר.' : 'Wipe workouts, meals, and measurements. Your account stays.'}</div>
              </div>
              <button className="st2-danger-btn st2-danger-btn--red" onClick={() => { setConfirmText(''); setSheet('reset'); }}>
                {isHe ? 'אפס' : 'Reset'}
              </button>
            </div>

            <div className="st2-danger-row">
              <div>
                <div className="st2-danger-label">{isHe ? 'מחיקת חשבון' : 'Delete account'}</div>
                <div className="st2-danger-sub">{isHe ? 'הסרה מוחלטת. לא ניתן לבטל.' : 'Permanent removal. Cannot be undone.'}</div>
              </div>
              <button className="st2-danger-btn st2-danger-btn--red" onClick={() => { setConfirmText(''); setSheet('delete'); }}>
                {isHe ? 'מחק' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bottom sheets ─────────────────────────────────────── */}
      {sheet && (
        <>
          <div className="st2-overlay" onClick={() => setSheet(null)} />
          <div className="st2-sheet">
            <div className="st2-sheet-handle" aria-hidden="true" />
            {sheet === 'logout' && (
              <>
                <div className="st2-sheet-icon"><StIc type="logout" color="var(--c-protein)" size={24} /></div>
                <div className="st2-sheet-title">{isHe ? 'להתנתק מהחשבון?' : 'Log out?'}</div>
                <div className="st2-sheet-sub">{isHe ? 'הנתונים שלך שמורים. אפשר להתחבר שוב בכל רגע.' : 'Your data is saved. You can log back in any time.'}</div>
                <button className="st2-sheet-confirm-btn" onClick={() => logout && logout()}>{t.logout}</button>
                <button className="st2-sheet-cancel-btn" onClick={handleLogoutAll} disabled={logoutAllLoading}>
                  {logoutAllLoading ? (isHe ? 'מנתק…' : 'Signing out…') : (isHe ? 'התנתק מכל המכשירים' : 'Log out of all devices')}
                </button>
                <div className="st2-sheet-sub" style={{ fontSize: 12.5, marginTop: 8, marginBottom: 0 }}>
                  {isHe ? 'לשימוש אם הטלפון אבד או שמישהו אחר נכנס לחשבון: כל מכשיר מחובר יצטרך להתחבר מחדש.' : 'Use it if a phone was lost or someone else got in: every signed-in device will need to sign in again.'}
                </div>
                <button className="st2-sheet-cancel-btn" onClick={() => setSheet(null)}>{isHe ? 'ביטול' : 'Cancel'}</button>
              </>
            )}
            {sheet === 'reset' && (
              <>
                <div className="st2-sheet-title">{isHe ? 'איפוס נתונים?' : 'Reset all data?'}</div>
                <div className="st2-sheet-sub">{isHe ? <span>הקלד <strong>RESET</strong> לאישור.</span> : <span>Type <strong>RESET</strong> to confirm.</span>}</div>
                <input
                  type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)}
                  placeholder="RESET" style={{ ...inputStyle, direction: 'ltr', marginBottom: 12 }} autoFocus
                />
                <button
                  className="st2-sheet-confirm-btn st2-sheet-confirm-btn--red"
                  disabled={dangerLoading || confirmText !== 'RESET'}
                  onClick={handleResetData}
                >
                  {dangerLoading ? (isHe ? 'מאפס…' : 'Resetting…') : (isHe ? 'אישור' : 'Confirm')}
                </button>
                <button className="st2-sheet-cancel-btn" onClick={() => setSheet(null)}>{isHe ? 'ביטול' : 'Cancel'}</button>
              </>
            )}
            {sheet === 'delete' && (
              <>
                <div className="st2-sheet-title">{isHe ? 'מחיקת חשבון?' : 'Delete account?'}</div>
                <div className="st2-sheet-sub">{isHe ? <span>פעולה זו מוחקת הכל לצמיתות. הקלד <strong>DELETE</strong> לאישור.</span> : <span>This permanently deletes everything. Type <strong>DELETE</strong> to confirm.</span>}</div>
                <input
                  type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)}
                  placeholder="DELETE" style={{ ...inputStyle, direction: 'ltr', marginBottom: 12 }} autoFocus
                />
                <button
                  className="st2-sheet-confirm-btn st2-sheet-confirm-btn--red"
                  disabled={dangerLoading || confirmText !== 'DELETE'}
                  onClick={handleDeleteAccount}
                >
                  {dangerLoading ? (isHe ? 'מוחק…' : 'Deleting…') : (isHe ? 'מחק לצמיתות' : 'Delete forever')}
                </button>
                <button className="st2-sheet-cancel-btn" onClick={() => setSheet(null)}>{isHe ? 'ביטול' : 'Cancel'}</button>
              </>
            )}
          </div>
        </>
      )}

      {/* ── Toast ─────────────────────────────────────────────── */}
      {toast && <div className="st2-toast">{toast}</div>}
    </div>
  );
}
