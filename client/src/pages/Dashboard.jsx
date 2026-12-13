import { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';
import AppIcon from '../components/AppIcon';
import LineIcon from '../components/LineIcon';
import { fmtDate, fmtNumber } from '../lib/format.mjs';
import { useTheme } from '../context/ThemeContext';
import { useLegal } from '../context/LegalContext';
import { useAccessibility } from '../context/AccessibilityContext';
import WorkoutPlan from '../components/WorkoutPlan';
import NutritionTracker from '../components/NutritionTracker';
import { isAdaptEnabled, setAdaptEnabled } from '../lib/workoutAdapt.mjs';
import { EQUIPMENT_OPTIONS, GYM_LABEL_KEY, toggleEquipment, toggleGymKit, isGymKitOn } from '../lib/equipmentPick.mjs';
import { weekLetters, weekdayName } from '../lib/weekdays.mjs';
import Bold from '../components/Bold';
import { normalizeUserEquipment } from '../lib/exerciseLibrary.mjs';
import { todaysNutrition, hasTargets } from '../lib/dayTarget.mjs';
import Progress from '../components/Progress';
import BMICard from '../components/BMICard';
import AdminPanel from '../components/AdminPanel';
import ProgressionPanel from '../components/ProgressionPanel';
import RewardCard from '../components/RewardCard';
import Leaderboard, { LeaderboardSettings } from '../components/Leaderboard';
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
import { buildExportReport, exportReportJobName } from '../lib/exportReport.mjs';
import { printHtml, PrintError, printErrorMessage } from '../lib/printHtml.js';
import { attributionText } from '../lib/foodAttribution.mjs';
import { scrollToTop } from '../lib/scrollTop.mjs';
import { pushTab, popTab, backRegistry } from '../lib/backStack.mjs';
import { useBackHandler, useBackGuard } from '../lib/useBackStack';
import { useRatePrompt } from '../lib/useRatePrompt';
import { useKeyboardClass } from '../lib/useKeyboardClass';
import RatePromptSheet from '../components/RatePromptSheet';
import { useAds } from '../lib/useAds';
import AdFreeOffer from '../components/AdFreeOffer';
import RemoveAdsScreen from '../components/RemoveAdsScreen';
import PremiumScreen from '../components/PremiumScreen';
import RemoveAdsOfferSheet from '../components/RemoveAdsOfferSheet';
import { useRemoveAdsOffer } from '../lib/useRemoveAdsOffer';
import LeagueJoinSheet from '../components/LeagueJoinSheet';
import { heldLeagueCode, holdLeagueCode, onLeagueLink } from '../lib/leagueLink.mjs';
import { adsSupported, getAdSettings, getEntitledUntil } from '../lib/ads';
import LanguagePicker from '../components/LanguagePicker';
import UnitsSettings from '../components/UnitsSettings';
import { BodyWeightField, HeightField, useFieldLabels } from '../components/UnitFields';
import { useUnits } from '../context/UnitsContext';
import { LANGUAGES, getLanguage, languageSettingsSearchText } from '../lib/locale.mjs';
import {
  CATEGORIES, CATEGORY_KEYS, NOTIF_TYPES, readPrefs, writeEnabled, writeTime, writeWeekday,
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
  const { t, lang, tr } = useLang();
  const isHe = lang === 'he';
  const { setLanguage } = useLang();
  const location = useLocation();
  // Lets the end of the onboarding flow land directly on a specific tab
  // (e.g. the workout tab) instead of always opening on the overview.
  const [activeTab, setActiveTabState] = useState(() => location.state?.tab || 'overview');
  // The tabs the user came through, so the phone's back button (and Settings' own back arrow) can
  // return to the previous one. Every tab change goes through setActiveTab below; see lib/backStack.mjs.
  const activeTabRef = useRef(activeTab);
  const tabTrailRef = useRef([]);
  const setActiveTab = (next) => {
    const current = activeTabRef.current;
    if (next === current) return;
    tabTrailRef.current = pushTab(tabTrailRef.current, current, next);
    activeTabRef.current = next;
    setActiveTabState(next);
  };
  // One step back along the trail; false when there is nowhere to go (on Today with nothing open).
  const goBackOneTab = () => {
    const r = popTab(tabTrailRef.current, activeTabRef.current);
    if (!r) return false;
    tabTrailRef.current = r.trail;
    activeTabRef.current = r.tab;
    setActiveTabState(r.tab);
    return true;
  };
  // Registered first (Dashboard mounts before any sheet), so every sheet and Settings sub-screen
  // opened later is asked before this and closes first. Browser back (web) uses the same layers.
  useBackHandler(true, goBackOneTab);
  useBackGuard();
  // Keeps the bottom bar from riding up on top of the on-screen keyboard.
  useKeyboardClass();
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
  // Journey sub-tab (prototype): 'prog' | 'badges' | 'board' | 'goals'
  const [journeyView, setJourneyView] = useState('prog');
  const [loading, setLoading] = useState(true);
  // XP just earned and a streak that just grew share one card: { events: [], streak: number|null }
  const [reward, setReward] = useState(null);
  // Tracks the last streak value we've seen so we can detect the exact
  // moment it advances (and celebrate) without firing on the initial load.
  const prevStreakRef = useRef(null);

  const isAdmin = profileData?.isAdmin || false;

  // "Rate Areto on Google Play" after 15 minutes of use (Android app only; rules in lib/ratePrompt.mjs).
  // Calm = the data has loaded, no reward card is up, and no sheet, dialog, live workout or Settings
  // sub-screen is open: each of those registers a back-button layer, so the only layer left is this
  // component's own tab handler above (1). If another always-on layer is ever added, raise that number,
  // otherwise the ask would never find a calm moment (it fails safe: it just never shows).
  const rate = useRatePrompt({
    isCalm: () => !loading && !reward && backRegistry.size <= 1,
  });

  // Once in 10 days, for someone who sees ads: "Remove the ads?". The same calm moment as above, and
  // not while the keyboard is up (rules in lib/removeAdsOffer.mjs).
  const adOffer = useRemoveAdsOffer({
    isCalm: () => !loading && !reward && !rate.open && backRegistry.size <= 1
      && !document.documentElement.classList.contains('kb-open'),
  });
  const openRemoveAds = () => { adOffer.close(); setSettingsFocus('adfree'); setActiveTab('settings'); };
  // From the photo scan's "you used the free scans" sheet.
  const openPremium = () => { setSettingsFocus('premium'); setActiveTab('settings'); };

  // A league link that was opened (App.jsx keeps its code until now): ask "join?" once the screen is
  // ready. `openLeague` is the league the board should show.
  const [leagueCode, setLeagueCode] = useState(() => heldLeagueCode(localStorage));
  const [badLeagueLink, setBadLeagueLink] = useState(() => !!location.state?.badLeagueLink);
  const [openLeague, setOpenLeague] = useState(null); // { code, at }
  useEffect(() => onLeagueLink(() => setLeagueCode(heldLeagueCode(localStorage))), []);
  const askLeague = !loading && !reward && !rate.open && !adOffer.open && (!!leagueCode || badLeagueLink);
  const closeLeagueAsk = () => { holdLeagueCode(localStorage, ''); setLeagueCode(''); setBadLeagueLink(false); };
  const showLeague = (code) => {
    closeLeagueAsk();
    setOpenLeague({ code, at: Date.now() });
    setJourneyView('board');
    setActiveTab('progress');
  };

  // Ads (Android app only; what is shown and how often is set on the admin screen).
  useAds({
    api,
    tab: activeTab,
    covered: loading || !!reward || rate.open || adOffer.open || askLeague,
    mealCount: todayNutrition?.meals?.length,
  });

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
    { id: 'overview',  label: tr('common.today')   },
    { id: 'workout',   label: tr('dashboard.train')   },
    { id: 'nutrition', label: tr('dashboard.eat')     },
    { id: 'progress',  label: tr('dashboard.journey') },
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

  // A tab always opens at its top. The page (not the tab) owns the scroll position, so without
  // this a long "Today" scrolled to the bottom carried over into "Train" / "Eat". It runs only
  // when the tab itself changes — closing a sheet or re-rendering leaves the position alone.
  useEffect(() => { scrollToTop(); }, [activeTab]);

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
  // run alive), say so on the reward card. The very first sync after opening
  // the app only seeds the baseline — it never says anything.
  function reconcileStreak(serverStreak) {
    if (typeof serverStreak !== 'number') return;
    const prev = prevStreakRef.current;
    setDailyStreak(serverStreak);
    writeCachedStreak(serverStreak);
    if (prev !== null && serverStreak > prev) {
      setReward((cur) => ({ events: cur?.events || [], streak: serverStreak }));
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
      // added to what is already on the card: a sleep log can bring two events one after the other
      setReward((cur) => ({ events: [...(cur?.events || []), ...meaningful], streak: cur?.streak ?? null }));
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
      {reward && <RewardCard events={reward.events} streak={reward.streak} onDone={() => setReward(null)} />}
      {rate.open && <RatePromptSheet onAnswer={rate.answer} />}
      {adOffer.open && <RemoveAdsOfferSheet onOpen={openRemoveAds} onClose={adOffer.close} />}
      {askLeague && <LeagueJoinSheet api={api} code={leagueCode} onJoined={showLeague} onClose={closeLeagueAsk} />}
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
              <div className="profile-chip__name">{profileData?.name || tr('dashboard.user')}</div>
              <div className="profile-chip__sub">
                {goalLabel || tr('t.settings')}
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
            onUpdateBody={openBodyUpdate}
            onSleepSaved={loadData}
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
            active={activeTab === 'nutrition'}
            onOpenPremium={openPremium}
            canBuyPremium={adsSupported()}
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
              {tr('t.progressionTitle')}
            </h1>
            {/* Sub-tabs (prototype): progress / badges / weekly leaders / goals */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
              {[
                { id: 'prog', label: tr('t.tabProgress') },
                { id: 'badges', label: tr('dashboard.badges') },
                { id: 'board', label: tr('leaderboard.tab') },
                { id: 'goals', label: tr('t.tabGoals') },
              ].map((s) => {
                const on = journeyView === s.id;
                return (
                  <button key={s.id} type="button" onClick={() => setJourneyView(s.id)}
                    style={{
                      fontSize: 13, fontWeight: 600, borderRadius: 999, padding: '7px 13px', cursor: 'pointer',
                      fontFamily: 'inherit', border: '1px solid var(--border-subtle)',
                      color: on ? '#04241B' : '#93A0B4', background: on ? '#2FE3C2' : 'var(--surface)',
                    }}>
                    {s.label}
                  </button>
                );
              })}
            </div>

            {(journeyView === 'prog' || journeyView === 'badges') && <ProgressionPanel api={api} view={journeyView} />}
            {journeyView === 'board' && (
              <Leaderboard key={openLeague?.at || 0} api={api} openLeague={openLeague?.code}
                onManage={() => { setSettingsFocus('privacy'); setActiveTab('settings'); }} />
            )}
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
          <div className="allow-select">{/* admins copy emails / ids out of this panel */}
            <AdminPanel api={api} />
          </div>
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
            onExit={() => { if (!goBackOneTab()) setActiveTab('overview'); }}
            focus={settingsFocus}
            onFocusDone={() => setSettingsFocus(null)}
          />
        )}
      </main>

      {/* Mobile top bar: flame pill (right in RTL) · brand · avatar (left in RTL).
          Settings is a full screen with its own back-arrow header, so the
          topbar and the bottom nav both step aside for it. */}
      {!settingsOpen && (
      <header className="mobile-topbar" aria-label={tr('dashboard.topBar')}>
        {/* Flame streak pill — first child = rightmost in RTL */}
        {dailyStreak > 0 ? (
          <div className="mobile-topbar__streak" aria-label={streakChip(dailyStreak, tr)}>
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
          aria-label={tr('dashboard.settingsAccount')}
        >
          <span className="mobile-topbar__avatar">
            {(profileData?.name || '?').charAt(0).toUpperCase()}
          </span>
        </button>
      </header>
      )}

      {!settingsOpen && (
      <nav className="mobile-nav" aria-label={tr('dashboard.primaryNavigation')}>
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
  const { tr } = useLang();
  const u = useUnits();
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
            {fmtNumber((calorieTarget || 0))}
          </text>
          <text x="70" y="88" textAnchor="middle" fontFamily="Heebo" fontSize="10" fill="var(--text-3)" letterSpacing="0.04em">
            {tr('dashboard.todaySTargetStart')}
          </text>
        </>
      ) : (
        <>
          <text x="70" y="64" textAnchor="middle" fontFamily="Heebo" fontSize="22" fontWeight="800" fill="var(--text-1)">
            {u.energy(Math.round(remaining), { withUnit: false })}
          </text>
          <text x="70" y="86" textAnchor="middle" fontFamily="Heebo" fontSize="10" fill="var(--text-3)">
            {tr('dashboard.left', { energyLabelLong: u.energyLabelLong, energyLabel: u.energyLabel })}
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
  const { tr } = useLang();
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
        <span style={{ color: '#93A0B4' }}>{label}</span>
        <span style={{ color: '#B9C4D2', fontWeight: 500 }}>{tr('common.gramsShort', { n: target > 0 ? `${Math.round(current)}/${target}` : Math.round(current) })}</span>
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

function getGreeting(tr) {
  const h = new Date().getHours();
  if (h < 5)  return tr('dashboard.goodNight');
  if (h < 12) return tr('dashboard.goodMorning');
  if (h < 17) return tr('dashboard.goodAfternoon');
  if (h < 21) return tr('dashboard.goodEvening');
  return tr('dashboard.goodNight');
}

function formatDate(lang) {
  const d = new Date();
  if (lang === 'he') {
    const days = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
    const months = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
    return `${days[d.getDay()]}, ${d.getDate()} ב${months[d.getMonth()]}`;
  }
  return fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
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

function OverviewTab({ profile, nutrition, todayNutrition, workoutHistory, userName, api, showXP, setActiveTab, onUpdateBody, onSleepSaved, progressionData, dailyStreak }) {
  const { t, lang, isRtl, tr } = useLang();
  const u = useUnits();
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
  const dayLabels = weekLetters(isHe);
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
      ? (tr('dashboard.startYourDay'))
      : (tr('dashboard.startYourDayTarget', { v1: u.energy(calorieTarget, { long: true }), v2: u.energy(calorieTarget) }));
    nextSub = tr('dashboard.logYourFirstMealTo');
    nextAction = () => setActiveTab('nutrition');
  } else if (proteinRemaining > 30) {
    nextTitle = tr('dashboard.gProteinLeft', { v1: Math.round(proteinRemaining) });
    nextSub = tr('dashboard.aShakeGreekYogurtOr');
    nextAction = () => setActiveTab('nutrition');
  } else if (!hasWorkoutToday && workoutGoalMet) {
    showNextStep = false;
  } else if (!hasWorkoutToday) {
    nextTitle = tr('dashboard.todaySWorkoutIsWaiting');
    nextSub = tr('dashboard.workoutsThisWeekDonT', { v1: profile?.workoutsPerWeek || 4 });
    nextAction = () => setActiveTab('workout');
  } else {
    nextTitle = tr('dashboard.greatWorkAllGoalsDone');
    nextSub = tr('dashboard.youAteWellAndTrained');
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
            <AppIcon name="bullseye" size={38} />
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text-1)' }}>
            {tr('dashboard.welcome', { v1: userName || '' })}
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--text-3)', marginTop: 6 }}>
            {tr('dashboard.twoSmallStepsToGet')}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 20 }}>
          <button type="button" onClick={() => setActiveTab('nutrition')} style={{ textAlign: 'start', display: 'flex', alignItems: 'center', gap: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 16, padding: 16, cursor: 'pointer', fontFamily: 'inherit' }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <AppIcon name="plate" size={26} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>{tr('dashboard.logYourFirstMeal')}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 2 }}>{!targetKnown
                ? (tr('dashboard.targetNotLoaded'))
                : (tr('dashboard.yourTargetDay', { v1: u.energy(calorieTarget, { long: true }), v2: u.energy(calorieTarget) }))}</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-4)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={isRtl ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} /></svg>
          </button>

          <button type="button" onClick={() => setActiveTab('workout')} style={{ textAlign: 'start', display: 'flex', alignItems: 'center', gap: 14, background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 16, padding: 16, cursor: 'pointer', fontFamily: 'inherit' }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <AppIcon name="dumbbell" size={26} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>{tr('dashboard.startYourFirstWorkout')}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 2 }}>{tr('dashboard.workoutsWeekInYourPlan', { v1: profile?.workoutsPerWeek || 4 })}</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-4)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={isRtl ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} /></svg>
          </button>
        </div>

        <button type="button" onClick={() => { dismissHomeIntro(); setShowFirstTime(false); }} style={{ display: 'block', width: '100%', textAlign: 'center', background: 'none', border: 'none', color: 'var(--text-4)', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer', marginTop: 22, padding: 8 }}>
          {tr('dashboard.skipTakeMeStraightTo')}
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Weekly body-data prompt — slim inline row (prototype) */}
      {showBodyPrompt && (
        <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 14, padding: '11px 14px' }}>
          <AppIcon name="scale" size={22} />
          <span style={{ flex: 1, fontSize: 13, color: '#93A0B4' }}>
            {tr('dashboard.timeForYourWeeklyBody')}
          </span>
          {/* Straight to Settings → "weight & height" (openBodyUpdate also marks the prompt as seen). */}
          <button type="button" onClick={() => { dismissBodyPrompt(); setShowBodyPrompt(false); onUpdateBody(); }}
            style={{ background: 'none', border: 'none', fontSize: 13, fontWeight: 600, color: '#2FE3C2', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
            {tr('dashboard.update')}
          </button>
          <button type="button" onClick={() => { dismissBodyPrompt(); setShowBodyPrompt(false); }} aria-label={tr('common.dismiss')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 0 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5E6B7E" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}

      {/* Greeting — level pill sits inline next to the name (prototype) */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, color: 'var(--text-1)', margin: 0 }}>
            {userName ? `${getGreeting(tr)}, ${userName}` : (tr('common.welcomeBack'))}
          </h1>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: '#8F8AF7', background: 'rgba(143,138,247,.1)', borderRadius: 999, padding: '3px 10px', flexShrink: 0 }}>
            {tr('dashboard.level', { v1: progressionData?.level ?? 1 })}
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
                {u.energy(Math.round(calorieProgress), { withUnit: false })}
              </div>
              <div style={{ fontSize: 11, color: '#7C8798', marginTop: 4 }}>
                {!targetKnown
                  ? (tr('dashboard.targetNotLoaded2'))
                  : (tr('dashboard.of', { v1: u.energy(calorieTarget, { brackets: false }) }))}
              </div>
            </div>
          </div>
          {/* Macro bars */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <HeroMacroBar label={tr('t.protein')} current={proteinProgress} target={proteinTarget} color="#F5698C" />
            <HeroMacroBar label={tr('t.carbs')} current={carbsProgress} target={carbsTarget} color="#4D9FFF" />
            <HeroMacroBar label={tr('t.fat')} current={fatProgress} target={fatTarget} color="#FFB648" />
          </div>
        </div>
        {/* CTA row */}
        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button onClick={() => setActiveTab('nutrition')} style={{ flex: 1.6, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: '#04241B', fontWeight: 700, border: 'none', borderRadius: 14, padding: 14, fontSize: 15.5, fontFamily: 'inherit', cursor: 'pointer' }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#04241B" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
            {tr('t.addMeal')}
          </button>
          {/* Already trained today (one workout a day): the quick "Train" shortcut steps aside
              and "Add meal" takes the whole row. While history is still loading, both show. */}
          {!hasWorkoutToday && (
            <button onClick={() => setActiveTab('workout')} style={{ flex: 1, background: 'var(--fill-faint)', border: '1px solid var(--border)', color: 'var(--text-1)', borderRadius: 14, padding: 14, fontSize: 15, fontFamily: 'inherit', cursor: 'pointer' }}>
              {tr('dashboard.train')}
            </button>
          )}
        </div>
      </div>

      {/* Next Step card — icon beside the copy, single tinted block (prototype) */}
      {showNextStep && (
        <div style={{ marginBottom: 14, background: 'rgba(143,138,247,.07)', border: '1px solid rgba(143,138,247,.16)', borderRadius: 18, padding: '16px 18px', display: 'flex', gap: 13, alignItems: 'flex-start', cursor: 'pointer' }}
          onClick={nextAction} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && nextAction()}>
          <div style={{ width: 34, height: 34, borderRadius: 11, background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <span className="line-accent"><LineIcon name="bolt" size={22} /></span>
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
            {tr('dashboard.yourWeek')}
          </span>
          {streak > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <img src="/streak-logo.png" alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
              <span style={{ fontSize: 12.5, color: 'var(--streak-text)', fontWeight: 500 }}>
                {streakHeadline(streak, tr)}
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
                    <AppIcon name="check" size={18} />
                  )}
                </div>
                <div style={{ fontSize: 11, color: isToday ? '#2FE3C2' : '#7C8798', marginTop: 5, fontWeight: isToday ? 600 : 400 }}>{day.label}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sleep — compact row that opens the sleep sheet (prototype) */}
      <SleepTracker api={api} showXP={showXP} onSaved={onSleepSaved} />

      <AdFreeOffer />
    </>
  );
}

function SettingsTab({ profile, nutrition, api, onUpdate, logout, userName, level, onExit, workoutHistory, focus, onFocusDone }) {
  const [adaptOn, setAdaptOn] = useState(() => isAdaptEnabled());
  const { t, lang, variant, setLanguage, intlLocale, isRtl, tr } = useLang();
  const u = useUnits();
  const fieldLabels = useFieldLabels();
  const { theme, setTheme } = useTheme();
  const { openPrivacy, openTerms } = useLegal();
  const { user, refreshSessionWithPassword } = useAuth();
  const isHe = lang === 'he';

  // ── Navigation ───────────────────────────────────────────
  const [screen, setScreen] = useState(() => {
    if (focus === 'privacy') return 'privacy'; // from Journey → Leaders: nickname / leave
    if (focus === 'adfree') return 'adfree'; // from the "Remove the ads?" window
    if (focus === 'premium') return 'premium'; // from the photo scan's limit sheet
    return focus === 'workoutsPerWeek' || focus === 'body' ? 'body' : 'home';
  });
  // That window can also appear while Settings is already on screen.
  useEffect(() => {
    if (focus !== 'adfree' && focus !== 'premium') return;
    setScreen(focus);
    if (onFocusDone) onFocusDone();
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each Settings sub-screen opens at its top (the page scroll would otherwise carry over from
  // the previous sub-screen). Declared before the "goal reached" effect below on purpose: that
  // one scrolls a field into view afterwards and must win.
  useEffect(() => { scrollToTop(); }, [screen]);
  // Opened from the "goal reached" sheet: bring "workouts per week" into view and
  // highlight it for a moment. The goal itself is the user's to change and save.
  const goalFieldRef = useRef(null);
  const [flashGoal, setFlashGoal] = useState(false);
  useEffect(() => {
    if (focus === 'body' || focus === 'privacy') { if (onFocusDone) onFocusDone(); return; }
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
  const [toast,  setToast]  = useState({ msg: '', ok: false });
  const [search, setSearch] = useState('');
  // Phone / browser back: an open sheet closes first, then a sub-screen returns to the Settings
  // list (the on-screen arrow does the same), then Dashboard takes the user back a tab.
  useBackHandler(!!sheet, () => { setSheet(null); });
  useBackHandler(screen !== 'home', () => { setScreen('home'); });
  const toastTimerRef = useRef(null);

  // ok = a save that worked: the toast gets the green mark
  const flashToast = (msg, ms = 2500, ok = false) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ msg, ok });
    toastTimerRef.current = setTimeout(() => setToast({ msg: '', ok: false }), ms);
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

  // Export my data: GET /user/export, delivered two ways (the same call, the same re-auth step):
  //   'pdf'  — a readable report (lib/exportReport.mjs) through the shared print helper → "Save as PDF";
  //   'json' — the complete machine-readable file (share sheet / download / clipboard, by device), for
  //            moving the data to another service.
  const [exporting, setExporting] = useState(null); // null | 'pdf' | 'json'
  const [readyReport, setReadyReport] = useState(null); // { html, jobName } when the browser blocked the new tab

  // The data is fetched BEFORE the report tab is opened on purpose: the session re-check dialog
  // (REAUTH_REQUIRED) and the 429 message show in this window, which a freshly opened tab would hide.
  // A browser only lets a tab open within a few seconds of the tap, so when the server is slow (it wakes
  // up from sleep) the tab is blocked: the finished report is then offered behind a second button.
  async function handleExportReport() {
    if (exporting) return;
    setExporting('pdf');
    setReadyReport(null);
    try {
      const data = await api('/user/export');
      // (the report's own texts follow the language in 2ו; its dates already follow the variant)
      const page = {
        html: buildExportReport(data, isHe, { locale: intlLocale, units: u.units, lang, tr, rtl: isRtl }),
        jobName: exportReportJobName(new Date(), tr),
      };
      try {
        await printHtml(page.html, { jobName: page.jobName });
      } catch (err) {
        if (err?.code !== 'POPUP_BLOCKED') throw err;
        setReadyReport(page);
      }
    } catch (err) {
      flashToast(err instanceof PrintError
        ? printErrorMessage(err, tr)
        : friendlyError(err, tr, tr('dashboard.exportFailed')), 6000);
    } finally {
      setExporting(null);
    }
  }

  // Straight from the tap, with nothing awaited first, so the browser allows the tab this time.
  function openReadyReport() {
    printHtml(readyReport.html, { jobName: readyReport.jobName })
      .then(() => setReadyReport(null))
      .catch((err) => flashToast(printErrorMessage(err, tr), 6000));
  }

  async function handleExportData() {
    if (exporting) return;
    setExporting('json');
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
        flashToast(tr('dashboard.yourDataWasCopiedPaste'), 6000);
        return;
      } else {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      const c = exportCounts(data);
      flashToast(tr('dashboard.exportedMealsWorkoutsNightsOf', { meals: c.meals, workouts: c.workouts, sleep: c.sleep }));
    } catch (err) {
      if (err && err.name === 'AbortError') return; // the user closed the share sheet
      flashToast(friendlyError(err, tr, tr('dashboard.exportFailed')), 6000);
    } finally {
      setExporting(null);
    }
  }

  // Password reset (reuses /auth/forgot-password + /auth/reset-password)
  const [pwStep, setPwStep] = useState('idle'); // idle | code-sent | done
  const [pwCode, setPwCode] = useState('');
  const [pwNew,  setPwNew]  = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState('');

  async function handleSendPasswordCode() {
    if (!user?.email) { setPwError(tr('dashboard.noEmailOnFile')); return; }
    setPwLoading(true); setPwError('');
    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.message); }
      flashToast(tr('t.codeSent'));
      setPwStep('code-sent');
    } catch (err) {
      setPwError(friendlyError(err, tr, tr('dashboard.failedToSendCode')));
    } finally { setPwLoading(false); }
  }

  async function handleConfirmPasswordReset() {
    if (pwCode.length < 6) { setPwError(tr('dashboard.codeMustBeDigits')); return; }
    if (pwNew.length < 8 || !/\d/.test(pwNew)) {
      setPwError(tr('t.passwordMin'));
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
      flashToast(tr('dashboard.passwordChanged'));
      setPwCode(''); setPwNew('');
      setTimeout(() => setPwStep('idle'), 4000);
    } catch (err) {
      setPwError(friendlyError(err, tr, tr('dashboard.resetFailed')));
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
      flashToast(friendlyError(err, tr, tr('dashboard.couldNotSignOutTry')));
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
      dismissBodyPrompt(); // the weight was just confirmed: the weekly "update it" card waits another week
      // Targets moved (weight ≥1 kg or goal changed): hand the change to the
      // nutrition tab, which shows the banner and rebuilds the menu if it may.
      if (saved?.targetChange) {
        try { localStorage.setItem('nutrition:targetChange', JSON.stringify({ ...saved.targetChange, at: Date.now() })); } catch { /* ignore */ }
        window.dispatchEvent(new Event('areto:targets-changed'));
      }
      onUpdate();
      flashToast(tr('dashboard.saved'), 2500, true);
    } catch (err) {
      flashToast(err.message || (tr('dashboard.saveFailed')));
    } finally { setLoading(false); }
  }

  async function handleSaveEquipment() {
    if (!equipment.length) return;
    setLoading(true);
    try {
      await api('/user/profile', { method: 'PUT', body: JSON.stringify({ equipment }) });
      onUpdate();
      flashToast(tr('dashboard.equipmentSaved'), 2500, true);
    } catch (err) {
      flashToast(err.message || (tr('dashboard.saveFailed')));
    } finally { setLoading(false); }
  }

  async function handleSaveAccount() {
    const payload = {};
    if (name.trim() && name.trim() !== (userName || '')) payload.name = name.trim();
    if (age && parseInt(age) !== profile?.age) payload.age = parseInt(age);
    if (!Object.keys(payload).length) { flashToast(tr('dashboard.noChanges')); return; }
    setLoading(true);
    try {
      await api('/user/profile', { method: 'PUT', body: JSON.stringify(payload) });
      onUpdate();
      flashToast(tr('dashboard.accountUpdated'), 2500, true);
    } catch (err) {
      flashToast(err.message || (tr('dashboard.saveFailed')));
    } finally { setLoading(false); }
  }

  async function handleResetData() {
    setDangerLoading(true);
    try {
      await api('/user/reset-data', { method: 'POST' });
      setSheet(null);
      flashToast(tr('dashboard.dataResetReloading'));
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      flashToast(err.message || (tr('dashboard.resetFailed2')));
      setSheet(null);
    } finally { setDangerLoading(false); }
  }

  async function handleDeleteAccount() {
    setDangerLoading(true);
    try {
      await api('/user/account', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE' }) });
      logout && logout();
    } catch (err) {
      flashToast(err.message || (tr('dashboard.deleteFailed')));
      setSheet(null);
      setDangerLoading(false);
    }
  }

  const screenTitles = {
    home:     tr('t.tabSettings'),
    body:     tr('dashboard.bodyData'),
    goal:     tr('dashboard.trainingGoal'),
    equipment: tr('dashboard.equipment'),
    notif:    tr('dashboard.notifications'),
    display:  tr('dashboard.display'),
    language: tr('dashboard.languageRegion'),
    access:   tr('dashboard.accessibility'),
    account:  tr('dashboard.account'),
    security: tr('dashboard.security'),
    privacy:  tr('dashboard.privacyData'),
    adfree:   tr('removeAds.title'),
    premium:  tr('premium.title'),
  };

  // Only where there are ads to remove: the Android app, with ads switched on (or an account that
  // already paid or invited, so it can still see and manage what it has).
  const showRemoveAds = adsSupported() && (!!getAdSettings()?.enabled || getEntitledUntil() > Date.now());

  const allItems = [
    { screen: 'body',     label: tr('dashboard.weightHeight') },
    { screen: 'body',     label: tr('dashboard.gender') },
    { screen: 'goal',     label: tr('t.goalCut') },
    { screen: 'goal',     label: tr('t.goalBulk') },
    { screen: 'equipment', label: tr('dashboard.availableEquipment') },
    { screen: 'equipment', label: tr('t.gymWorkout') },
    { screen: 'notif',    label: tr('dashboard.workoutReminder') },
    { screen: 'notif',    label: tr('dashboard.breakfastReminder') },
    { screen: 'notif',    label: tr('dashboard.lunchReminder') },
    { screen: 'notif',    label: tr('dashboard.dinnerReminder') },
    { screen: 'notif',    label: tr('dashboard.sleepReminder') },
    { screen: 'notif',    label: tr('dashboard.streakAlert') },
    { screen: 'notif',    label: tr('dashboard.weeklyRecap') },
    { screen: 'notif',    label: tr('dashboard.reminderTime') },
    { screen: 'display',  label: tr('dashboard.theme') },
    { screen: 'access',   label: tr('dashboard.textSize') },
    { screen: 'language', label: tr('common.units'), body: 'kg lb st cm kcal kJ ק״ג פאונד ס״מ קק״ל קלוריות' },
    { screen: 'account',  label: tr('t.namePlaceholder') },
    { screen: 'security', label: tr('t.password') },
    { screen: 'privacy',  label: tr('dashboard.deleteAccount') },
    { screen: 'privacy',  label: tr('dashboard.foodDataSources') },
    { screen: 'privacy',  label: tr('leaderboard.title') },
    ...(showRemoveAds ? [{ screen: 'adfree', label: tr('removeAds.inviteTitle') }] : []),
    { screen: 'premium', label: tr('premium.title'), body: tr('premium.sub') },
  ];

  const goalLabels = {
    cut:      tr('t.goalCut'),
    bulk:     tr('dashboard.bulk'),
    maintain: tr('t.goalMaintain'),
  };
  const enabledNotifs = notifPrefs.master
    ? Object.keys(NOTIF_TYPES).filter((t) => NOTIF_TYPES[t].derivedFrom == null && isActive(notifPrefs, t)).length
    : 0;

  const sections = [
    { id: 'premium', icon: 'crown', label: tr('premium.title'), sub: tr('premium.sub') },
    ...(showRemoveAds ? [{ id: 'adfree', icon: 'shield', label: tr('removeAds.title'), sub: tr('removeAds.sub') }] : []),
    { id: 'body',     icon: 'user',    label: tr('dashboard.bodyData'),      sub: tr('dashboard.weightHeightGender'),
      value: weight && height ? `${u.bodyWeight(parseFloat(weight))} · ${u.height(parseFloat(height))}` : null },
    { id: 'goal',     icon: 'target',  label: tr('dashboard.trainingGoal'),  sub: tr('dashboard.cutBulkMaintain'),
      value: goalLabels[goal] || null },
    { id: 'equipment', icon: 'dumbbell', label: tr('dashboard.equipment'),      sub: tr('dashboard.whatYouHaveForExercise'),
      value: equipment.length ? (tr('dashboard.selected', { length: equipment.length })) : null },
    { id: 'account',  icon: 'mail',    label: tr('dashboard.account'),        sub: tr('dashboard.nameAndAge') },
    { id: 'notif',    icon: 'bell',    label: tr('dashboard.notifications'),  sub: tr('dashboard.dailyReminders'),
      value: enabledNotifs ? (tr('dashboard.on', { enabledNotifs })) : (tr('dashboard.off')) },
    { id: 'display',  icon: 'moon', label: tr('dashboard.display'),        sub: tr('dashboard.theme'),
      value: theme === 'dark' ? (tr('dashboard.dark')) : (tr('dashboard.light')) },
    { id: 'language', icon: 'globe',   label: tr('dashboard.languageRegion'), sub: tr('dashboard.languageDatesAndUnits'),
      value: getLanguage(variant).label },
    { id: 'access',   icon: 'sliders', label: tr('dashboard.accessibility'),  sub: tr('dashboard.textSizeContrast') },
    { id: 'security', icon: 'lock',    label: tr('dashboard.security'),       sub: tr('dashboard.passwordAndAuth') },
    { id: 'privacy',  icon: 'shieldCheck', label: tr('dashboard.privacyData'), sub: tr('dashboard.exportResetDelete') },
  ];

  // The prototype groups the eight sections under three headers.
  const navGroups = [
    { label: tr('dashboard.profile'),            ids: ['body', 'goal', 'equipment', 'account'] },
    { label: tr('dashboard.preferences'),        ids: ['premium', ...(showRemoveAds ? ['adfree'] : []), 'notif', 'display', 'language', 'access'] },
    { label: tr('dashboard.privacySecurity'), ids: ['security', 'privacy'] },
  ];

  // Results render inside <SettingsSearch/>; here we only need to know whether
  // to hide the section nav list (2-char threshold matches the component).
  const searchActive = search.trim().length >= 2;

  // Searchable corpus: the leaf settings (title only) plus each section's
  // name + description (as body), so searching a category name like "מטרה"
  // or "notifications" surfaces the right screen even with no exact leaf.
  // The language screen also answers to the name of every language (in itself, in English and in Hebrew) and
  // to the words "language / region / units" in every language, so a person stuck in a language they cannot
  // read can type their own and find the way back (lib/locale.mjs).
  const searchItems = [
    ...allItems,
    ...sections.map(s => ({ screen: s.id, label: s.label, body: s.id === 'language' ? `${s.sub} ${languageSettingsSearchText()}` : s.sub })),
    ...LANGUAGES.map(l => ({ screen: 'language', label: l.label, body: l.search })),
  ];

  const displayName = userName || (tr('dashboard.user'));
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
        <span className="st2-nav-icon"><LineIcon name={icon} size={icon === 'dumbbell' ? 28 : 24} /></span>
        <span className="st2-nav-text">
          <span className="st2-nav-label">{label}</span>
        </span>
        {value && <span className="st2-nav-value">{value}</span>}
        <span className="st2-nav-chevron" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={isRtl ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} />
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
    : Array.from({ length: 7 }, (_, d) => weekdayName(d));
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
                aria-label={tr('dashboard.dayOfTheWeek')}
                value={item.weekday}
                onChange={(e) => setNotifWeekday(type, Number(e.target.value))}
              >
                {WEEKDAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
              </select>
            )}
            <span className="st2-notif-time-label">{tr('dashboard.time')}</span>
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
            {tr('dashboard.thisTimeBetweenPmAnd')}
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
          <span>{tr(CATEGORY_KEYS[category])}</span>
          <button
            type="button"
            className={`st2-toggle st2-toggle--sm${notifPrefs.categories[category] ? ' st2-toggle--on' : ''}`}
            onClick={() => setNotifCategory(category, !notifPrefs.categories[category])}
            aria-pressed={notifPrefs.categories[category]}
            aria-label={tr(CATEGORY_KEYS[category])}
          >
            <span className="st2-toggle-knob" />
          </button>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="st2-root" dir={isRtl ? 'rtl' : 'ltr'}>

      {/* ── Header: back arrow + title, inline (prototype) ──── */}
      <div className="st2-topbar">
        <button
          className="st2-back"
          onClick={() => (screen === 'home' ? onExit && onExit() : setScreen('home'))}
          aria-label={tr('common.back')}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={isRtl ? 'M4 12h16M14 6l6 6-6 6' : 'M20 12H4M10 6l-6 6 6 6'} />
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
              <span className="st2-profile-level">{tr('dashboard.level2', { level })}</span>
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
                <LineIcon name="logout" size={22} />
                <span>{tr('dashboard.logOut')}</span>
              </button>
            </>
          )}

          <div className="st2-version">{`Areto v${__APP_VERSION__}`}</div>
        </div>
      )}

      {screen === 'adfree' && <RemoveAdsScreen api={api} />}
      {screen === 'premium' && <PremiumScreen api={api} />}

      {/* ── Body data ─────────────────────────────────────────── */}
      {screen === 'body' && (
        <div className="st2-screen">
          <p className="st2-section-desc">
            {tr('dashboard.weightAndHeightDirectlyAffect')}
          </p>
          <div className="st2-field-row">
            <div className="st2-field">
              <label className="st2-label">{fieldLabels.weight(t.weightName)}</label>
              <BodyWeightField valueKg={weight} onChangeKg={setWeight} style={inputStyle} ariaLabel={t.weightName} />
            </div>
            <div className="st2-field">
              <label className="st2-label">{fieldLabels.height(t.heightName)}</label>
              <HeightField valueCm={height} onChangeCm={setHeight} style={inputStyle} ariaLabel={t.heightName} />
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
                <LineIcon name="flame" size={20} />
              </span>
              <span>
                {tr(u.units.energy === 'kj' ? 'dashboard.dailyTargetLine' : 'dashboard.calorieTargetLine')} <strong>{u.energy(liveCalories, { withUnit: u.units.energy === 'kj' })}</strong>
                {calorieDelta !== 0 && (
                  <span className={`st2-delta${calorieDelta > 0 ? ' st2-delta--up' : ' st2-delta--down'}`}>
                    {calorieDelta > 0 ? '+' : ''}{calorieDelta}
                  </span>
                )}
              </span>
            </div>
          )}

          <ToggleRow
            label={tr('dashboard.adaptWorkoutsToMyProgress')}
            sub={tr('dashboard.inALiveWorkoutA')}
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
            {tr('dashboard.tickWhatYouHaveExercise')}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <div
              role="button" tabIndex={0} aria-pressed={isGymKitOn(equipment)}
              onClick={() => setEquipment((prev) => toggleGymKit(prev))}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEquipment((prev) => toggleGymKit(prev)); } }}
              style={{ ...chipStyle(isGymKitOn(equipment)), display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {isGymKitOn(equipment) && <LineIcon name="check" size={16} />}{tr(GYM_LABEL_KEY)}
            </div>
            {EQUIPMENT_OPTIONS.map((eq) => {
              const on = equipment.includes(eq.value);
              return (
                <div
                  key={eq.value}
                  role="button" tabIndex={0} aria-pressed={on}
                  onClick={() => setEquipment((prev) => toggleEquipment(prev, eq.value))}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEquipment((prev) => toggleEquipment(prev, eq.value)); } }}
                  style={{ ...chipStyle(on), display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  {on && <LineIcon name="check" size={16} />}{eq.key ? tr(eq.key) : eq.label}
                </div>
              );
            })}
          </div>
          <div className="st2-section-desc" style={{ marginTop: 14 }}>
            {equipment.length > 0
              ? (tr('dashboard.selected2', { length: equipment.length }))
              : (tr('dashboard.pickAtLeastOneOr'))}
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
            {tr('dashboard.setsMacroSplitAndCalorie')}
          </p>
          <div className="st2-goal-grid">
            {[
              { value: 'cut',      icon: 'flame',    label: t.goalCut,      desc: t.goalCutDesc },
              { value: 'bulk',     icon: 'dumbbell', label: t.goalBulk,     desc: t.goalBulkDesc },
              { value: 'maintain', icon: 'target',   label: t.goalMaintain, desc: t.goalMaintainDesc },
            ].map(g => (
              <button key={g.value} type="button" className={`goal-option${goal === g.value ? ' selected' : ''}`} onClick={() => setGoal(g.value)}>
                <div className="goal-icon"><LineIcon name={g.icon} size={30} /></div>
                <div className="goal-label">{g.label}</div>
                <div className="goal-desc">{g.desc}</div>
              </button>
            ))}
          </div>
          {liveCalories != null && (
            <div className="st2-live-preview">
              <span style={{ display: 'flex' }}>
                <LineIcon name="flame" size={20} />
              </span>
              <span>
                {tr('dashboard.dailyTargetLine')} <strong>{u.energy(liveCalories, { brackets: false })}</strong>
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
                {tr('dashboard.notificationsAreBlockedOnThis')}
              </div>
              <button type="button" className="st2-warn-banner__btn" onClick={recheckNotifPermission}>
                {tr('dashboard.checkAgain')}
              </button>
            </div>
          )}
          <ToggleRow
            label={tr('dashboard.allNotifications')}
            sub={tr('dashboard.masterSwitchForEveryReminder')}
            value={notifPrefs.master}
            onChange={setNotifMaster}
          />
          <NotifGroup category="workout">
            <NotifRow type="workout" label={tr('dashboard.workoutReminder')}
              sub={tr('dashboard.skippedOnceYouHitYour')} />
          </NotifGroup>
          <NotifGroup category="nutrition">
            <NotifRow type="meal_morning" label={tr('t.menuBreakfast')}
              sub={tr('dashboard.skippedIfTheMealIs')} />
            <NotifRow type="meal_afternoon" label={tr('t.menuLunch')}
              sub={tr('dashboard.skippedIfTheMealIs')} />
            <NotifRow type="meal_evening" label={tr('t.menuDinner')}
              sub={tr('dashboard.skippedIfTheMealIs')} />
          </NotifGroup>
          <NotifGroup category="streak">
            <NotifRow type="streak" label={tr('dashboard.streakAlert')}
              sub={tr('dashboard.skippedIfYouAlreadyDid')} />
          </NotifGroup>
          <NotifGroup category="sleep">
            <NotifRow type="sleep_prompt" label={tr('dashboard.sleepReminder')}
              sub={tr('dashboard.inTheMorningPlusOne')} />
          </NotifGroup>
          <NotifGroup category="weekly">
            <NotifRow type="weekly" label={tr('dashboard.weeklyRecap')}
              sub={tr('dashboard.onceAWeekOnThe')} />
          </NotifGroup>
        </div>
      )}

      {/* ── Language ─────────────────────────────────────────── */}
      {screen === 'language' && (
        <div className="st2-screen">
          <label className="st2-label">{t.language}</label>
          <LanguagePicker value={variant} onSelect={setLanguage} lineIcons />
          <UnitsSettings />
        </div>
      )}

      {/* ── Display ──────────────────────────────────────────── */}
      {screen === 'display' && (
        <div className="st2-screen">
          <label className="st2-label">{tr('dashboard.theme')}</label>
          <div className="st2-chip-row">
            <div onClick={() => setTheme('dark')} style={chipStyle(theme === 'dark')}>{tr('dashboard.dark')}</div>
            <div onClick={() => setTheme('light')} style={chipStyle(theme === 'light')}>{tr('dashboard.light')}</div>
          </div>
        </div>
      )}

      {/* ── Accessibility ─────────────────────────────────────── */}
      {screen === 'access' && (
        <div className="st2-screen">
          <label className="st2-label">{tr('dashboard.textSize')}</label>
          <div className="st2-chip-row">
            {[
              { value: 'small',  label: tr('dashboard.small') },
              { value: 'normal', label: tr('dashboard.normal') },
              { value: 'large',  label: tr('dashboard.large') },
            ].map(s => (
              <div key={s.value} onClick={() => setTextSize(s.value)} style={chipStyle(textSize === s.value)}>{s.label}</div>
            ))}
          </div>
          <div style={{ marginTop: 20 }}>
            <ToggleRow label={tr('dashboard.reduceMotion')} sub={tr('dashboard.fewerAnimations')} value={reduceMotion} onChange={setReduceMotion} />
            <ToggleRow label={tr('dashboard.highContrast')} sub={tr('dashboard.strongerOutlines')} value={highContrast} onChange={setHighContrast} />
          </div>
        </div>
      )}

      {/* ── Account ───────────────────────────────────────────── */}
      {screen === 'account' && (
        <div className="st2-screen">
          <div className="st2-field">
            <label className="st2-label">{tr('dashboard.name')}</label>
            <input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={50} placeholder={tr('t.namePlaceholder')} style={inputStyle} />
          </div>
          <div className="st2-field" style={{ marginTop: 14 }}>
            <label className="st2-label">{tr('t.age')}</label>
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
              <div className="st2-block-title">{tr('t.resetPassword')}</div>
              <div className="st2-block-sub">
                {pwStep === 'idle'
                  ? (tr('dashboard.weLlSendACode', { v1: user?.email || '—' }))
                  : pwStep === 'code-sent'
                  ? (tr('dashboard.enterTheCodeAndChoose'))
                  : (tr('dashboard.passwordUpdated'))}
              </div>
              {pwStep === 'idle' && (
                <button className="st2-action-btn" disabled={pwLoading} onClick={handleSendPasswordCode}>
                  {pwLoading ? (tr('t.sendingCode')) : (tr('t.sendCode'))}
                </button>
              )}
              {pwStep === 'code-sent' && (
                <div className="st2-pw-form">
                  <label className="st2-label">{tr('dashboard.verificationCodeDigits')}</label>
                  <input
                    type="text" inputMode="numeric"
                    value={pwCode} onChange={e => setPwCode(e.target.value.replace(/\D/g,'').slice(0,6))}
                    placeholder="000000"
                    style={{ ...inputStyle, direction: 'ltr', textAlign: 'center', fontSize: 22, letterSpacing: 8, fontWeight: 700, marginBottom: 10 }}
                    autoComplete="one-time-code"
                  />
                  <label className="st2-label">{tr('t.newPassword')}</label>
                  <input
                    type="password" value={pwNew} onChange={e => setPwNew(e.target.value)}
                    placeholder={tr('common.atLeastCharactersIncludingA')}
                    style={{ ...inputStyle, direction: 'ltr', marginBottom: 10 }}
                    autoComplete="new-password"
                  />
                  {pwError && <div className="error-message" style={{ marginBottom: 10 }}>{pwError}</div>}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="st2-action-btn" disabled={pwLoading || pwCode.length < 6 || pwNew.length < 8} onClick={handleConfirmPasswordReset}>
                      {pwLoading ? (tr('t.resetting')) : (tr('t.resetBtn'))}
                    </button>
                    <button className="st2-cancel-btn" onClick={cancelPasswordReset}>{tr('t.cancel')}</button>
                  </div>
                  <button className="st2-resend-btn" onClick={handleSendPasswordCode} disabled={pwLoading}>
                    {tr('dashboard.resendCode')}
                  </button>
                </div>
              )}
              {pwStep === 'done' && (
                <div style={{ color: 'var(--success, #22c55e)', fontSize: 16, marginTop: 10, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <LineIcon name="check" size={20} />{tr('dashboard.passwordChanged')}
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
            {tr('dashboard.yourDataIsEncryptedAnd')}
          </p>
          <div className="st2-links">
            <button className="st2-link-btn" onClick={openPrivacy}>{tr('dashboard.privacyPolicy')}</button>
            <button className="st2-link-btn" onClick={openTerms}>{tr('dashboard.termsOfService')}</button>
          </div>

          <LeaderboardSettings api={api} />

          {/* The one place the food databases are credited (lib/foodAttribution.mjs, docs/food-sources.md §8–9).
              Collapsed by default to keep the screen short; opening it shows the full credit text and every
              licence link, so nothing the licences require is dropped. */}
          {(() => {
            const a = attributionText({ tr, isHe });
            return (
              <details className="st2-fold">
                <summary className="st2-fold__summary">
                  <span>{tr('dashboard.foodDataSources')}</span>
                  <svg className="st2-fold__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                </summary>
                <div className="st2-section-desc st2-fold__body">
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
              </details>
            );
          })()}

          <div className="st2-danger-section">
            <div className="st2-danger-title">{tr('dashboard.dataAccount')}</div>


            <div className="st2-danger-row st2-danger-row--stack">
              <div>
                <div className="st2-danger-label">{tr('dashboard.exportData')}</div>
                <div className="st2-danger-sub">
                  {tr('dashboard.aReadableReportOfAll')}
                </div>
              </div>
              <div className="st2-danger-actions">
                {readyReport ? (
                  <button className="st2-danger-btn" onClick={openReadyReport}>{tr('dashboard.openReport')}</button>
                ) : (
                  <button className="st2-danger-btn" onClick={handleExportReport} disabled={!!exporting}>
                    {exporting === 'pdf' ? (tr('dashboard.preparing')) : (tr('dashboard.readableReportPdf'))}
                  </button>
                )}
                <button className="st2-danger-btn" onClick={handleExportData} disabled={!!exporting}>
                  {exporting === 'json' ? (tr('dashboard.exporting')) : (tr('dashboard.jsonFile'))}
                </button>
              </div>
            </div>

            <div className="st2-danger-row">
              <div>
                <div className="st2-danger-label">{tr('dashboard.resetAllData')}</div>
                <div className="st2-danger-sub">{tr('dashboard.wipeWorkoutsMealsAndMeasurements')}</div>
              </div>
              <button className="st2-danger-btn st2-danger-btn--red" onClick={() => { setConfirmText(''); setSheet('reset'); }}>
                {tr('dashboard.reset')}
              </button>
            </div>

            <div className="st2-danger-row">
              <div>
                <div className="st2-danger-label">{tr('dashboard.deleteAccount')}</div>
                <div className="st2-danger-sub">{tr('dashboard.permanentRemovalCannotBeUndone')}</div>
              </div>
              <button className="st2-danger-btn st2-danger-btn--red" onClick={() => { setConfirmText(''); setSheet('delete'); }}>
                {tr('t.deleteWorkout')}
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
                <div className="st2-sheet-icon"><LineIcon name="logout" size={28} /></div>
                <div className="st2-sheet-title">{tr('dashboard.logOut2')}</div>
                <div className="st2-sheet-sub">{tr('dashboard.yourDataIsSavedYou')}</div>
                <button className="st2-sheet-confirm-btn" onClick={() => logout && logout()}>{t.logout}</button>
                <button className="st2-sheet-cancel-btn" onClick={handleLogoutAll} disabled={logoutAllLoading}>
                  {logoutAllLoading ? (tr('dashboard.signingOut')) : (tr('dashboard.logOutOfAllDevices'))}
                </button>
                <div className="st2-sheet-sub" style={{ fontSize: 12.5, marginTop: 8, marginBottom: 0 }}>
                  {tr('dashboard.useItIfAPhone')}
                </div>
                <button className="st2-sheet-cancel-btn" onClick={() => setSheet(null)}>{tr('t.cancel')}</button>
              </>
            )}
            {sheet === 'reset' && (
              <>
                <div className="st2-sheet-title">{tr('dashboard.resetAllData2')}</div>
                <div className="st2-sheet-sub"><span><Bold text={tr('dashboard.typeResetToConfirm')} /></span></div>
                <input
                  type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)}
                  placeholder="RESET" style={{ ...inputStyle, direction: 'ltr', marginBottom: 12 }} autoFocus
                />
                <button
                  className="st2-sheet-confirm-btn st2-sheet-confirm-btn--red"
                  disabled={dangerLoading || confirmText !== 'RESET'}
                  onClick={handleResetData}
                >
                  {dangerLoading ? (tr('t.resetting')) : (tr('t.confirm'))}
                </button>
                <button className="st2-sheet-cancel-btn" onClick={() => setSheet(null)}>{tr('t.cancel')}</button>
              </>
            )}
            {sheet === 'delete' && (
              <>
                <div className="st2-sheet-title">{tr('dashboard.deleteAccount2')}</div>
                <div className="st2-sheet-sub"><span><Bold text={tr('dashboard.typeDeleteToConfirm')} /></span></div>
                <input
                  type="text" value={confirmText} onChange={e => setConfirmText(e.target.value)}
                  placeholder="DELETE" style={{ ...inputStyle, direction: 'ltr', marginBottom: 12 }} autoFocus
                />
                <button
                  className="st2-sheet-confirm-btn st2-sheet-confirm-btn--red"
                  disabled={dangerLoading || confirmText !== 'DELETE'}
                  onClick={handleDeleteAccount}
                >
                  {dangerLoading ? (tr('dashboard.deleting')) : (tr('dashboard.deleteForever'))}
                </button>
                <button className="st2-sheet-cancel-btn" onClick={() => setSheet(null)}>{tr('t.cancel')}</button>
              </>
            )}
          </div>
        </>
      )}

      {/* ── Toast ─────────────────────────────────────────────── */}
      {toast.msg && <div className="st2-toast">{toast.ok && <LineIcon name="check" size={18} />}{toast.msg}</div>}
    </div>
  );
}
