import { useState, useEffect, useMemo, useRef } from 'react';
import { useLang } from '../context/LanguageContext';
import AppIcon from './AppIcon';
import LineIcon from './LineIcon';
import { useUnits } from '../context/UnitsContext';
import { fmtDate, fmtNumber } from '../lib/format.mjs';
import { mealTimes, chronologicalOrder, nextMealIndex } from '../lib/mealTimes.mjs';
import MealEditor, { MealItemsList } from './MealEditor';
import { applyMealToMenu, logValuesOf, menuHasUserState } from '../lib/mealEdit.mjs';
import { menuStaleReason, sumMeals, menuVsTarget, nextSeen } from '../lib/menuFresh.mjs';
import { isNetworkError, networkMessage } from '../lib/netError.mjs';
import { hasTargets } from '../lib/dayTarget.mjs';
import ManualMealForm from './ManualMealForm';
import PhotoScanSheet from './PhotoScanSheet';
import { describeLogResult, remainingLine, restoreValuesOf } from '../lib/logFeedback.mjs';
import { defaultGrams, parseGrams, portionNumbers, shareOfTarget, pickPayload, capSuggestions, unitChoices, gramsForUnit, stepCount, countText } from '../lib/foodPick.mjs';
import useSleepAdvice from '../lib/useSleepAdvice';
import { nutritionNote } from '../lib/sleepAdvice.mjs';
import { dayTypeNote } from '../lib/dayTypeNote.mjs';
import { mealLine, tagMeal, tagMeals, foodName, needsLocalText } from '../lib/mealLine.mjs';
import { useBackHandler } from '../lib/useBackStack';
import { printHtml, escapeHtml, printErrorMessage } from '../lib/printHtml.js';

// The menu's total against the target it is meant to meet (calories + protein), so
// every menu, daily or weekly, shows where it stands — and, when no menu really
// fits the target, says it is only the closest one.
function MenuTargetSummary({ meals, target, isHe, label, approximate }) {
  const { isRtl, tr } = useLang();
  const u = useUnits();
  const cal = menuVsTarget(sumMeals(meals, 'calories'), target?.calories);
  const prot = menuVsTarget(sumMeals(meals, 'protein'), target?.protein);
  const total = Math.round(sumMeals(meals, 'calories'));
  const levelColor = { close: 'var(--success)', near: '#FFB648', far: 'var(--danger)' };
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±');
  return (
    <div style={{ marginTop: 16, background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 14, padding: '13px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontSize: 13.5, color: '#93A0B4' }}>{label}</span>
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)', fontVariantNumeric: 'tabular-nums' }}>
          {u.energy(total, { brackets: false })}
          {cal && <span style={{ color: '#7C8798', fontWeight: 400 }}> {tr('nutritionTracker.of')} {u.energy(cal.target, { withUnit: false })}</span>}
        </span>
      </div>
      {cal && (
        <div style={{ marginTop: 4, fontSize: 12.5, color: levelColor[cal.level], textAlign: isRtl ? 'left' : 'right' }}>
          {cal.gap === 0
            ? (tr('nutritionTracker.exactlyOnTarget'))
            : `${sign(cal.gap)}${u.energy(Math.abs(cal.gap), { brackets: false })} ${cal.over ? (tr('nutritionTracker.overTarget')) : (tr('nutritionTracker.underTarget'))}`}
        </div>
      )}
      {prot && (
        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
          <span>{tr('t.protein')}</span>
          <span>{tr('common.gramsShort', { n: prot.total })} {tr('nutritionTracker.of')} {tr('common.gramsShort', { n: prot.target })}</span>
        </div>
      )}
      {approximate && (
        <div style={{ marginTop: 8, fontSize: 12.5, color: '#FFB648', lineHeight: 1.5 }}>
          {tr('nutritionTracker.noMenuMatchesYourTarget')}
        </div>
      )}
    </div>
  );
}

// Meal times come from lib/mealTimes.mjs (by slot in the day, so the two
// snacks of a plan get different hours).
function PlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CheckIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function MacroRingSmall({ pct = 0 }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const dash = (Math.min(pct, 100) / 100) * c;
  return (
    <svg width="48" height="48" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r={r} stroke="rgba(255,255,255,0.06)" strokeWidth="5" fill="none" />
      <circle
        cx="24" cy="24" r={r}
        stroke="#2FE3C2" strokeWidth="5" fill="none"
        strokeDasharray={`${dash} ${c}`}
        strokeLinecap="round"
        transform="rotate(-90 24 24)"
      />
    </svg>
  );
}


function MealRow({ time, emoji, name, desc, cal, p, c, f, status, onLog, onDelete, onSwap, swapping, isHe, t }) {
  const { isRtl, tr } = useLang();
  const u = useUnits();
  // Audit P10: macros used to render on every meal card — 5 cards × 3
  // numbers = 15 macro chips in a single scroll. We now expand macros by
  // default only on the *current* meal ("now"); past/planned rows show
  // the kcal + a tiny disclosure that reveals macros on tap.
  const [expanded, setExpanded] = useState(status === 'now');
  return (
    <div className={`meal-row meal-row--${status}`}>
      <div className="meal-row__time-block">
        <div className="meal-row__icon" role="img" aria-label={name}>
          {status === 'done' ? <CheckIcon size={18} /> : emoji}
        </div>
        <div>
          <div className="meal-row__time">{time}</div>
          <div className="meal-row__status">
            {status === 'done' ? (tr('common.done'))
              : status === 'now' ? (tr('nutritionTracker.upNext'))
              : (tr('nutritionTracker.planned'))}
          </div>
        </div>
      </div>
      <div>
        <div className="meal-row__name">{name}</div>
        {desc && <div className="meal-row__desc">{desc}</div>}
        {expanded ? (
          <div className="meal-row__macros">
            {p > 0 && <span className="m-p">{tr('common.gramsShort', { n: Math.round(p) })} {tr('common.protein')}</span>}
            {c > 0 && <span className="m-c">{tr('common.gramsShort', { n: Math.round(c) })} {tr('t.carbsShort')}</span>}
            {f > 0 && <span className="m-f">{tr('common.gramsShort', { n: Math.round(f) })} {tr('common.fat')}</span>}
          </div>
        ) : (p > 0 || c > 0 || f > 0) && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setExpanded(true); }}
            style={{
              marginTop: 4,
              padding: '8px 0',
              minHeight: 44,
              background: 'none',
              border: 'none',
              color: 'var(--text-3)',
              fontSize: 11,
              cursor: 'pointer',
              fontFamily: 'inherit',
              textAlign: isRtl ? 'right' : 'left',
            }}
          >
            {tr('nutritionTracker.showMacros')}
          </button>
        )}
      </div>
      <div className="meal-row__right">
        <div>
          <span className="meal-row__cal">{u.energy(Math.round(cal), { withUnit: false })}</span>
          <span className="meal-row__cal-unit">{u.energyLabelLong}</span>
        </div>
        {status === 'done' && onDelete && (
          <button className="meal-row__cta" onClick={onDelete} type="button">
            {tr('t.deleteWorkout')}
          </button>
        )}
        {status !== 'done' && onLog && (
          <button
            className="meal-row__cta meal-row__cta--primary"
            onClick={onLog}
            type="button"
          >
            {tr('nutritionTracker.markEaten')}
          </button>
        )}
        {status !== 'done' && onSwap && (
          <button
            className="meal-row__swap"
            onClick={onSwap}
            disabled={swapping}
            type="button"
            title={tr('t.swapMeal')}
            aria-label={tr('t.swapMeal')}
          >
            {swapping ? '…' : (
              <>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-2px', marginInlineEnd: 4 }}>
                  <path d="M7 8h11l-3-3M17 16H6l3 3" />
                </svg>
                {tr('nutritionTracker.swap')}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

// Condensed single-line row for already-eaten meals (audit: the previous
// MealRow layout — icon block + name + desc + cal column — read as too
// heavy for a list of things you've already logged. Tap the row to reveal
// macros + delete instead of always showing them.
function LoggedMealRow({ meal, t, onDelete }) {
  const { isRtl, lang, tr } = useLang();
  const u = useUnits();
  const [expanded, setExpanded] = useState(false);
  // an English reader gets the English name of a Hebrew entry; everyone else reads the words as they were logged
  const name = lang === 'en' ? (meal.englishName || meal.description) : meal.description;
  // AI-estimated / rough-default source tags — small stroke icons instead of
  // emoji, matching the app's nav-icon style.
  const tag = meal.source === 'ai'
    ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--text-4)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" title={tr('nutritionTracker.aiEstimate')}><rect x="5" y="8" width="14" height="10" rx="2" /><path d="M9 8V6a3 3 0 0 1 6 0v2M9 13h.01M15 13h.01" /></svg>
    : meal.source === 'default'
    // Old records only: before the engine stopped guessing, an unknown food was saved as a rough placeholder.
    ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FFB648" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" title={tr('nutritionTracker.roughEstimate')}><path d="M12 9v4M12 16.5v.5" /><circle cx="12" cy="12" r="9" /></svg>
    : meal.source === 'manual'
    ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--text-4)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" title={tr('nutritionTracker.enteredByHand')}><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" /></svg>
    : null;
  return (
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 16,
      overflow: 'hidden',
      display: 'flex',
      alignItems: 'stretch',
    }}>
      <div style={{ width: 4, background: '#2FE3C2', flexShrink: 0, borderRadius: '99px 0 0 99px' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 14px',
          background: 'none',
          border: 'none',
          color: 'var(--text-1)',
          fontFamily: 'inherit',
          textAlign: isRtl ? 'right' : 'left',
          cursor: 'pointer',
        }}
      >
        <span style={{ color: 'var(--success)', flexShrink: 0, display: 'flex' }}>
          <AppIcon name="check" size={16} />
        </span>
        <span style={{ flex: 1, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {name} {tag}
        </span>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-2)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
          {u.energy(Math.round(meal.calories), { brackets: false, long: true })}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-4)', transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', flexShrink: 0 }}>
          ▾
        </span>
      </button>
      {expanded && (
        <div style={{
          padding: '0 14px 12px',
          borderTop: '1px solid var(--border-subtle)',
        }}>
          {/* The header row truncates the name to one line — show it in full
              here, since that's the whole point of expanding. */}
          <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5, paddingTop: 10 }}>
            {name}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 10, paddingTop: 8, fontSize: 12, color: 'var(--text-3)' }}>
            <span className="m-p">{tr('common.gramsShort', { n: Math.round(meal.protein) })} {tr('common.protein')}</span>
            <span className="m-c">{tr('common.gramsShort', { n: Math.round(meal.carbs) })} {tr('t.carbsShort')}</span>
            <span className="m-f">{tr('common.gramsShort', { n: Math.round(meal.fat) })} {tr('common.fat')}</span>
          </div>
          {onDelete && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              style={{
                marginTop: 10,
                padding: '4px 12px',
                borderRadius: 8,
                border: '1px solid rgba(255,92,124,.25)',
                background: 'rgba(255,92,124,.10)',
                color: '#F5698C',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {tr('t.deleteWorkout')}
            </button>
          )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

export default function NutritionTracker({ targets, todayData, api, onUpdate, showXP, dayType, active = true, onOpenPremium, canBuyPremium = false }) {
  const { t, lang, isRtl, tr } = useLang();
  const u = useUnits();
  const fmtE = (n) => u.energy(n, { brackets: false });
  const isHe = lang === 'he';
  // A short night (≤ 6 h, logged today) gets one contextual line. It never changes the target.
  const sleepNote = nutritionNote(useSleepAdvice(api, dayType?.type === 'training').advice, tr, fmtE);

  const [foodInput, setFoodInput] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  // A message that is a failure ("we couldn't find that food") is drawn as one.
  const [errorMessage, setErrorMessage] = useState('');
  function flashError(text, ms = 5000) {
    clearTimeout(toastTimer.current);
    setWarnMessage('');
    setErrorMessage(text);
    setMessage(text);
    toastTimer.current = setTimeout(() => { setMessage(''); setErrorMessage(''); }, ms);
  }
  // A failed "Download PDF" is told right under the button: the toast above lives in the log view,
  // which is hidden while the menu is open.
  const [pdfError, setPdfError] = useState('');
  const pdfErrorTimer = useRef(null);
  // The food the user typed that the database does not know: { text, manual } — `manual`
  // is true once they opened the hand-typed form. Nothing is logged for it until they
  // either pick a result from the list or save their own numbers.
  const [notFound, setNotFound] = useState(null);
  const [manualBusy, setManualBusy] = useState(false);
  const [scanOpen, setScanOpen] = useState(false); // the Premium photo scan sheet
  // Photo scans left this month, written on the button: { left, premium }, or null while unknown.
  const [scanQuota, setScanQuota] = useState(null);
  // Asked again each time the tab is opened: Premium may have been bought in Settings meanwhile.
  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    api('/user/premium')
      .then((s) => { if (!cancelled && typeof s?.scansLeft === 'number') setScanQuota({ left: s.scansLeft, premium: !!s.active }); })
      .catch(() => { /* the button just shows no number */ });
    return () => { cancelled = true; };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const [manualError, setManualError] = useState('');
  // A food chosen from the search list, waiting for the user to set the amount:
  // { food, gramsText }. Nothing is logged until they confirm.
  const [pick, setPick] = useState(null);
  // Right after a suggestion is tapped and logged in one go: { id, food, grams, text } — the toast then
  // offers "change amount" and "undo" for exactly that entry. `text` ties it to the toast it belongs to.
  const [justAdded, setJustAdded] = useState(null);
  const quickBusy = useRef(false);
  // The toast after a log is drawn amber when the engine had to assume something.
  const [warnMessage, setWarnMessage] = useState('');
  // "N kcal left today" shown next to the delete toast.
  const [deleteNote, setDeleteNote] = useState('');
  // One toast timer at a time, so an older message cannot clear a newer one early.
  const toastTimer = useRef(null);
  // The standard confirmation after a meal is saved, whichever path saved it: what was
  // added and, if anything was left out or guessed, a second short line (lib/logFeedback.mjs).
  function showLogged(result, ms) {
    const { text, hasNotes } = describeLogResult(result, { tr, isHe }, fmtE);
    clearTimeout(toastTimer.current);
    setJustAdded(null);
    setErrorMessage('');
    setWarnMessage(hasNotes ? text : '');
    setMessage(text);
    toastTimer.current = setTimeout(() => { setMessage(''); setWarnMessage(''); }, ms || 5000);
  }
  const [deletingId, setDeletingId] = useState(null);
  const [lastDeletedMeal, setLastDeletedMeal] = useState(null);
  // Menu state persists to localStorage so navigating away and back (or
  // restarting the app) doesn't wipe a loaded daily/weekly menu.
  const MENU_STORAGE_KEY = 'nutrition:menuState';
  const [menuOpen, setMenuOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const [menuCalTarget, setMenuCalTarget] = useState(null);
  const [menuDate, setMenuDate] = useState(null); // local day the daily menu was built on
  const [weeklyDate, setWeeklyDate] = useState(null); // …and the weekly one (day i = that day + i)
  const [menuMode, setMenuMode] = useState('daily'); // 'daily' | 'weekly'
  const [weeklyMenu, setWeeklyMenu] = useState(null); // array of 7 day-menus
  const [weeklyDayIdx, setWeeklyDayIdx] = useState(0);
  const [menuLoading, setMenuLoading] = useState(false);
  // "change menu": the ids shown so far, a failure to load, and the question before the user's own marks are lost
  const [menuSeen, setMenuSeen] = useState({ daily: [], weekly: [] });
  const [menuError, setMenuError] = useState('');
  const menuErrorTimer = useRef(null);
  const [confirmChange, setConfirmChange] = useState(false);
  const [swappingIdx, setSwappingIdx] = useState(null);
  const [loggingIdx, setLoggingIdx] = useState(null);
  const [expandedMenuIdx, setExpandedMenuIdx] = useState(null);
  const [editingIdx, setEditingIdx] = useState(null); // menu row being edited at food level
  const [weeklyOpenKey, setWeeklyOpenKey] = useState(null); // "day-meal" whose foods are shown
  const [history, setHistory] = useState([]);
  const [hydrated, setHydrated] = useState(false);
  // Phone / browser back. This tab stays mounted (hidden) while other tabs are open, so its layers
  // only count while it is the visible one. Newest first: an editor or the amount panel closes
  // before the recommended menu does.
  useBackHandler(active && menuOpen, () => { setMenuOpen(false); });
  useBackHandler(active && confirmChange, () => { setConfirmChange(false); });
  useBackHandler(active && editingIdx !== null, () => { setEditingIdx(null); });
  useBackHandler(active && !!notFound, () => { setNotFound(null); setManualError(''); });
  useBackHandler(active && !!pick, () => { setPick(null); });
  // Which daily-menu rows the user has ticked "eaten" today. Kept per
  // calendar day so a new day starts fresh. This is what makes the
  // "סמן שאכלתי" button flip to "done" and stay that way.
  const todayKey = new Date().toDateString();
  const [menuLogged, setMenuLogged] = useState({ date: todayKey, idxs: [] });
  const loggedMenuSet = new Set(menuLogged.date === todayKey ? menuLogged.idxs : []);

  // Restore any previously loaded menu once on mount.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(MENU_STORAGE_KEY) || 'null');
      if (saved) {
        setMenuOpen(!!saved.menuOpen);
        setMenu(saved.menu || null);
        setMenuCalTarget(saved.menuCalTarget || null);
        setMenuDate(saved.menuDate || null);
        setWeeklyDate(saved.weeklyDate || null);
        setMenuMode(saved.menuMode || 'daily');
        setWeeklyMenu(saved.weeklyMenu || null);
        setWeeklyDayIdx(saved.weeklyDayIdx || 0);
        setMenuSeen({ daily: saved.menuSeen?.daily || [], weekly: saved.menuSeen?.weekly || [] });
        // Only restore ticked-eaten rows if they belong to today.
        if (saved.menuLogged && saved.menuLogged.date === todayKey) {
          setMenuLogged(saved.menuLogged);
        }
      }
    } catch { /* ignore corrupt storage */ }
    setHydrated(true);
  }, []);

  // Persist on every change (after initial hydration, so we don't
  // immediately overwrite saved state with the pre-hydration defaults).
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(MENU_STORAGE_KEY, JSON.stringify({
        menuOpen, menu, menuCalTarget, menuDate, weeklyDate, menuMode, weeklyMenu, weeklyDayIdx, menuLogged, menuSeen,
      }));
      // Tell the reminder scheduler: a ticked meal must stop today's reminder
      // for it (and an un-tick brings it back). See useReminderSync.js.
      window.dispatchEvent(new Event('areto:menu-logged'));
    } catch { /* storage full / unavailable */ }
  }, [hydrated, menuOpen, menu, menuCalTarget, menuDate, weeklyDate, menuMode, weeklyMenu, weeklyDayIdx, menuLogged, menuSeen]);

  // Pull last 30 days of nutrition logs once. Today's meals come live
  // from the `todayData` prop so they react to immediate add/delete.
  useEffect(() => {
    if (!api) return;
    api('/nutrition/history').then(setHistory).catch(() => {});
  }, []); // eslint-disable-line

  // Today's targets are the server's numbers or nothing: no invented 2000 / 150 /
  // 250 / 65 / 30. 0 means "not loaded" — the screen says so and shows no percentage.
  const targetKnown = hasTargets(targets);
  const calorieTarget = targetKnown ? targets.calorieTarget : 0;
  const proteinTarget = targetKnown ? (targets.macros?.protein || 0) : 0;
  const carbsTarget = targetKnown ? (targets.macros?.carbs || 0) : 0;
  const fatTarget = targetKnown ? (targets.macros?.fat || 0) : 0;
  const fiberTarget = targetKnown ? (targets.macros?.fiberTarget || 0) : 0;

  const calorieProgress = todayData?.totalCalories || 0;
  const proteinProgress = todayData?.totalProtein || 0;
  const carbsProgress = todayData?.totalCarbs || 0;
  const fatProgress = todayData?.totalFat || 0;
  const fiberProgress = todayData?.totalFiber || 0;
  const caloriePct = calorieTarget > 0 ? (calorieProgress / calorieTarget) * 100 : 0;


  // a menu that did not load: say so, and leave the one on screen as it is
  function showMenuError(err) {
    clearTimeout(menuErrorTimer.current);
    setMenuError(isNetworkError(err) ? networkMessage(tr) : t.menuError);
    menuErrorTimer.current = setTimeout(() => setMenuError(''), 7000);
  }

  async function fetchMenu(excludeId = null) {
    setMenuLoading(true);
    setMenuError('');
    try {
      const params = new URLSearchParams();
      if (excludeId) params.set('excludeId', String(excludeId));
      const seen = nextSeen(menuSeen.daily, [excludeId]);
      if (seen.length) params.set('seen', seen.join(','));
      if (needsLocalText(lang)) params.set('lang', lang);
      const res = await api(`/nutrition/daily-menu${params.size ? `?${params}` : ''}`);
      setMenu(res.menu && { ...res.menu, meals: tagMeals(res.menu.meals, lang) });
      setMenuSeen((prev) => ({ ...prev, daily: nextSeen(seen, [res.menu?.id], res.newRound) }));
      setMenuCalTarget(res.calorieTarget);
      setMenuDate(todayKey);
      setMenuMode('daily');
      setWeeklyMenu(null);
      setMenuOpen(true);
      // Fresh menu → nothing eaten from it yet.
      setMenuLogged({ date: new Date().toDateString(), idxs: [] });
    } catch (err) {
      console.error('Menu fetch error:', err);
      showMenuError(err);
    } finally {
      setMenuLoading(false);
    }
  }

  // Targets changed (weight or goal edited in Settings): show what moved and
  // rebuild the menu, unless today's menu already has the user's own state in it.
  const [targetChange, setTargetChange] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nutrition:targetChange') || 'null'); } catch { return null; }
  });
  const [menuKept, setMenuKept] = useState(false);
  // Applies a pending change once (remembered by its timestamp), whether the
  // event arrived while this tab was open or the change was saved while it was
  // unmounted (Settings) and we only see it on the next mount.
  const applyTargetChange = () => {
    let tc = null; let appliedAt = null;
    try {
      tc = JSON.parse(localStorage.getItem('nutrition:targetChange') || 'null');
      appliedAt = localStorage.getItem('nutrition:targetChangeApplied');
    } catch { /* ignore */ }
    setTargetChange(tc);
    if (!tc || String(tc.at) === appliedAt) return;
    try { localStorage.setItem('nutrition:targetChangeApplied', String(tc.at)); } catch { /* ignore */ }
    const weeklyMeals = Array.isArray(weeklyMenu) ? weeklyMenu.flatMap((d) => d.meals || []) : [];
    const pseudo = menuMode === 'weekly' ? { meals: weeklyMeals } : menu;
    if (!pseudo) return; // no menu open: the next one is built with the new target
    if (menuHasUserState(pseudo, menuLogged, todayKey)) { setMenuKept(true); return; }
    setMenuKept(false);
    if (menuMode === 'weekly') fetchWeeklyMenu(); else fetchMenu();
  };
  useEffect(() => {
    if (hydrated) applyTargetChange();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);
  useEffect(() => {
    window.addEventListener('areto:targets-changed', applyTargetChange);
    return () => window.removeEventListener('areto:targets-changed', applyTargetChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu, weeklyMenu, menuLogged, menuMode, todayKey]);
  // A menu is built for one day and one target. A saved menu from another day —
  // or sized for a target that no longer applies today (a workout turned a rest
  // day into a training day, a new weight) — is dropped, or rebuilt when it is
  // the one on screen. The user's own menu (ticked or edited) is kept: its
  // footer shows how far it is from the new target.
  const staleRefetch = useRef('');
  useEffect(() => {
    if (!hydrated) return;
    const liveTarget = targets?.calorieTarget; // not the 2000 display fallback: unknown stays unknown
    // The weekly menu is "the day it was built on + i": a new day invalidates all of it.
    if (weeklyMenu && weeklyDate !== todayKey) {
      setWeeklyMenu(null);
      if (menuOpen && menuMode === 'weekly') fetchWeeklyMenu();
      return;
    }
    if (menu) {
      const builtFor = menu.target?.calories ?? menuCalTarget;
      const reason = menuStaleReason({ savedDate: menuDate, today: todayKey, menuTarget: builtFor, currentTarget: liveTarget });
      if (!reason) return;
      if (reason === 'target' && menuHasUserState(menu, menuLogged, todayKey)) return;
      const key = `${todayKey}|${reason}|${builtFor}|${liveTarget}`;
      if (staleRefetch.current === key) return; // one rebuild per situation, never a loop
      staleRefetch.current = key;
      if (menuOpen && menuMode === 'daily') fetchMenu(); else setMenu(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, menu, menuDate, menuCalTarget, weeklyMenu, weeklyDate, menuOpen, menuMode, targets?.calorieTarget, todayKey]);
  const dismissTargetChange = () => {
    try { localStorage.removeItem('nutrition:targetChange'); } catch { /* ignore */ }
    setTargetChange(null); setMenuKept(false);
  };

  async function fetchWeeklyMenu({ keepDay = false } = {}) {
    setMenuLoading(true);
    setMenuError('');
    try {
      const params = new URLSearchParams();
      const seen = nextSeen(menuSeen.weekly, (weeklyMenu || []).map((d) => d.id));
      if (seen.length) params.set('seen', seen.join(','));
      if (needsLocalText(lang)) params.set('lang', lang);
      const res = await api(`/nutrition/weekly-menu${params.size ? `?${params}` : ''}`);
      setWeeklyMenu(res.days.map((d) => ({ ...d, meals: tagMeals(d.meals, lang) })));
      setMenuSeen((prev) => ({ ...prev, weekly: nextSeen(seen, res.days.map((d) => d.id), res.newRound) }));
      if (!keepDay) setWeeklyDayIdx(0);
      setMenuCalTarget(res.calorieTarget);
      setWeeklyDate(todayKey);
      setMenuMode('weekly');
      setMenu(null);
      setMenuOpen(true);
    } catch (err) {
      console.error('Weekly menu fetch error:', err);
      showMenuError(err);
    } finally {
      setMenuLoading(false);
    }
  }

  // "Change menu": the day (or the whole week) is replaced at once. Only when meals were ticked as eaten or edited
  // is there a short question first. The food log is never touched.
  function changeMenu() {
    setConfirmChange(false);
    setEditingIdx(null);
    setExpandedMenuIdx(null);
    setWeeklyOpenKey(null);
    if (menuMode === 'weekly') fetchWeeklyMenu({ keepDay: true }); else fetchMenu(menu?.id);
  }
  function requestMenuChange() {
    const own = menuMode === 'weekly'
      ? (weeklyMenu || []).some((d) => (d.meals || []).some((m) => m.edited))
      : menuHasUserState(menu, menuLogged, todayKey);
    if (own) setConfirmChange(true); else changeMenu();
  }

  // ─── Generate styled PDF / printable HTML for the menu ───────
  function generateMenuHTML() {
    const typeLabel = (type) => ({ breakfast: tr('t.menuBreakfast'), snack: tr('meal.snack'), lunch: tr('t.menuLunch'), dinner: tr('t.menuDinner') }[type] || type);
    const dateStr = fmtDate(new Date(), { year: 'numeric', month: 'long', day: 'numeric' });

    // Menu text is written into an HTML page: escape it, so a quote or an angle bracket in a meal name can
    // never turn into markup (audit S14).
    const esc = escapeHtml;

    function renderDayHTML(dayMenu, title) {
      const meals = dayMenu.meals.map(m => `
        <div class="meal-card">
          <div class="meal-type">${esc(typeLabel(m.type))}</div>
          <div class="meal-name">${esc(mealLine(m, lang))}</div>
          <div class="meal-macros">
            <span class="m-cal">${esc(u.energy(m.calories, { brackets: false }))}</span>
            <span class="m-p">${tr('common.protein')} ${esc(tr('common.gramsShort', { n: m.protein }))}</span>
            <span class="m-c">${tr('t.carbsShort')} ${esc(tr('common.gramsShort', { n: m.carbs }))}</span>
            <span class="m-f">${tr('common.fat')} ${esc(tr('common.gramsShort', { n: m.fat }))}</span>
          </div>
        </div>`).join('');
      // One <section> per day, kept whole on a printed page (a day is only a handful of cards).
      return `<section class="day"><div class="day-title">${esc(title)}</div>${meals}
        <div class="day-total">
          <span>${tr('t.menuTotal')}: ${esc(u.energy(dayMenu.totalCalories, { brackets: false }))}</span>
          <span>${tr('t.protein')}: ${esc(tr('common.gramsShort', { n: dayMenu.totalProtein }))}</span>
        </div></section>`;
    }

    let content = '';
    let pageTitle = '';
    if (menuMode === 'weekly' && weeklyMenu) {
      pageTitle = tr('nutritionTracker.myWeeklyMenu');
      const hebrewDays = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
      content = weeklyMenu.map((d, i) => renderDayHTML(d, tr('nutritionTracker.menuDay', { name: hebrewDays[i], n: i + 1 }))).join('');
    } else if (menu) {
      pageTitle = tr('nutritionTracker.myDailyMenu');
      content = renderDayHTML(menu, tr('t.todayMeals'));
    }
    if (!content) return null;

    return `<!DOCTYPE html>
<html dir="${isRtl ? 'rtl' : 'ltr'}" lang="${tr('common.en')}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pageTitle)} | Areto</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Segoe UI',Arial,sans-serif;background:#080C13;color:#e2e8f0;padding:24px;max-width:700px;margin:0 auto;direction:${isRtl ? 'rtl' : 'ltr'}}
.header{text-align:center;margin-bottom:28px;padding:22px;background:linear-gradient(135deg,rgba(47,227,194,.12),rgba(143,138,247,.08));border-radius:20px;border:1px solid rgba(47,227,194,.2)}
.logo{font-size:30px;font-weight:900;background:linear-gradient(135deg,#2FE3C2,#8F8AF7);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
.subtitle{font-size:13px;color:#94a3b8;margin-top:4px}
.day-title{font-size:18px;font-weight:800;color:#2FE3C2;margin:24px 0 12px;display:flex;align-items:center;gap:10px}
.day-title::before{content:"";display:block;width:4px;height:22px;background:linear-gradient(#2FE3C2,#8F8AF7);border-radius:99px;flex-shrink:0}
.meal-card{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:14px 18px;margin-bottom:9px}
.meal-type{font-size:11px;font-weight:700;color:#2FE3C2;letter-spacing:.6px;text-transform:uppercase;margin-bottom:5px}
.meal-name{font-size:15px;font-weight:600;color:#f1f5f9;margin-bottom:9px;line-height:1.4}
.meal-macros{display:flex;gap:12px;font-size:12px;font-weight:600;flex-wrap:wrap}
.m-cal{color:#FFB648}.m-p{color:#F5698C}.m-c{color:#4D9FFF}.m-f{color:#c084fc}
.day-total{background:rgba(47,227,194,.1);border:1px solid rgba(47,227,194,.35);border-radius:12px;padding:11px 15px;margin-top:4px;margin-bottom:6px;display:flex;gap:20px;font-size:14px;font-weight:700;color:#2FE3C2}
.print-btn{position:fixed;bottom:20px;inset-inline-end:20px;background:linear-gradient(135deg,#2FE3C2,#1EC0A2);color:#04241B;border:none;border-radius:50px;padding:13px 26px;font-size:14px;font-weight:800;cursor:pointer;box-shadow:0 8px 24px rgba(47,227,194,.45);font-family:inherit}
.back-btn{position:fixed;bottom:20px;inset-inline-start:20px;background:rgba(255,255,255,.08);color:#e2e8f0;border:1px solid rgba(255,255,255,.16);border-radius:50px;padding:13px 22px;font-size:14px;font-weight:700;cursor:pointer;font-family:inherit}
.back-hint{text-align:center;font-size:12px;color:#64748b;margin-top:18px;padding-bottom:70px}
/* Print / PDF overrides — placed LAST so they win over the screen rules above
   (equal specificity → later source order wins). */
@page{size:A4;margin:12mm}
@media print{body{background:#fff;color:#111;padding:0;max-width:none}.day,.meal-card,.day-total{break-inside:avoid;page-break-inside:avoid}.day-title{break-after:avoid;page-break-after:avoid}.no-print{display:none!important}.header{background:#f0fdfa;border-color:#99f6e4}.logo{-webkit-text-fill-color:#0d1224;background:none;color:#0d1224}.subtitle{color:#64748b}.day-title{color:#1EC0A2}.meal-card{background:#f8f9fa;border-color:#dee2e6}.meal-type{color:#1EC0A2}.meal-name{color:#1a1a2e}.m-cal{color:#b45309}.m-p{color:#dc2626}.m-c{color:#2563eb}.m-f{color:#9333ea}.day-total{background:#e8f8f5;border-color:#2FE3C2;color:#0d6e60}}
</style>
</head>
<body>
<div class="header">
  <div class="logo">Areto</div>
  <div class="subtitle">${esc(pageTitle)} · ${esc(dateStr)}</div>
</div>
${content}
<div class="back-hint no-print">${tr('nutritionTracker.youCanAlsoJustClose')}</div>
<button type="button" class="back-btn no-print" data-action="close">${tr('nutritionTracker.backToApp')}</button>
<button type="button" class="print-btn no-print" data-action="print">${tr('nutritionTracker.saveAsPdf')}</button>
</body>
</html>`;
  }


  // "Download PDF": the menu page goes through the shared HTML → print/PDF helper (lib/printHtml.js):
  // on the phone it opens Android's print dialog (PrintPdfPlugin.java), in a browser a new tab with
  // a "Save as PDF" button. A failure says so, in the user's language, instead of doing nothing.
  async function handleDownloadMenu() {
    const html = generateMenuHTML();
    if (!html) return;
    clearTimeout(pdfErrorTimer.current);
    setPdfError('');
    try {
      await printHtml(html, { jobName: tr('nutritionTracker.myMenu') });
    } catch (err) {
      console.error('Download menu error:', err);
      setPdfError(printErrorMessage(err, tr));
      pdfErrorTimer.current = setTimeout(() => setPdfError(''), 7000);
    }
  }

  async function swapMealAtIndex(idx) {
    const current = menu?.meals?.[idx];
    if (!current) return;
    setSwappingIdx(idx);
    try {
      const params = new URLSearchParams({
        type: current.type,
        calories: String(current.calories),
        excludeText: current.he,
      });
      // Tell the server where the day stands, so the replacement keeps it near the target.
      const dayTarget = menu.target?.calories ?? menuCalTarget ?? targets?.calorieTarget;
      const dayTotal = sumMeals(menu.meals, 'calories');
      if (dayTarget > 0 && dayTotal > 0) {
        params.set('dayTotal', String(Math.round(dayTotal)));
        params.set('target', String(Math.round(dayTarget)));
      }
      if (needsLocalText(lang)) params.set('lang', lang);
      const res = await api(`/nutrition/swap-meal?${params.toString()}`);
      const newMeal = tagMeal(res.meal, lang);
      setMenu(prev => {
        if (!prev) return prev;
        const newMeals = prev.meals.map((m, i) => (i === idx ? newMeal : m));
        const sum = (key) => newMeals.reduce((acc, m) => acc + (m[key] || 0), 0);
        return {
          ...prev,
          meals: newMeals,
          totalCalories: sum('calories'),
          totalProtein: sum('protein'),
          totalCarbs: sum('carbs'),
          totalFat: sum('fat'),
        };
      });
    } catch (err) {
      console.error('Swap meal error:', err);
      setMessage(err.message || t.menuError);
      setTimeout(() => setMessage(''), 4000);
    } finally {
      setSwappingIdx(null);
    }
  }

  async function swapWeeklyMealAt(dayIdx, mealIdx) {
    const day = weeklyMenu?.[dayIdx];
    const current = day?.meals?.[mealIdx];
    if (!current) return;
    const key = `${dayIdx}-${mealIdx}`;
    setSwappingIdx(key);
    try {
      const params = new URLSearchParams({
        type: current.type,
        calories: String(current.calories),
        excludeText: current.he,
      });
      const dayTarget = day.dayTarget?.calories;
      const dayTotal = sumMeals(day.meals, 'calories');
      if (dayTarget > 0 && dayTotal > 0) {
        params.set('dayTotal', String(Math.round(dayTotal)));
        params.set('target', String(Math.round(dayTarget)));
      }
      if (needsLocalText(lang)) params.set('lang', lang);
      const res = await api(`/nutrition/swap-meal?${params.toString()}`);
      const newMeal = tagMeal(res.meal, lang);
      setWeeklyMenu(prev => {
        if (!prev) return prev;
        return prev.map((d, di) => {
          if (di !== dayIdx) return d;
          const newMeals = d.meals.map((m, mi) => (mi === mealIdx ? newMeal : m));
          const sum = (k) => newMeals.reduce((acc, m) => acc + (m[k] || 0), 0);
          return { ...d, meals: newMeals, totalCalories: sum('calories'), totalProtein: sum('protein'), totalCarbs: sum('carbs'), totalFat: sum('fat') };
        });
      });
    } catch (err) {
      console.error('Weekly swap error:', err);
      setMessage(err.message || t.menuError);
      setTimeout(() => setMessage(''), 4000);
    } finally {
      setSwappingIdx(null);
    }
  }

  async function logMenuMeal(idx) {
    const meal = menu?.meals?.[idx];
    if (!meal) return;
    setLoggingIdx(idx);
    try {
      const description = mealLine(meal, lang);
      const result = await api('/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ description, nutrition: logValuesOf(meal) }),
      });
      if (showXP && result?.xp) showXP(result.xp);
      // Mark this menu row as eaten so its button flips to "done".
      setMenuLogged(prev => {
        const base = prev.date === todayKey ? prev.idxs : [];
        return { date: todayKey, idxs: base.includes(idx) ? base : [...base, idx] };
      });
      showLogged(result);
      onUpdate();
    } catch (err) {
      flashError(err.message || t.errorSaving);
    } finally {
      setLoggingIdx(null);
    }
  }

  // The inverse of logMenuMeal: find the today's-log entry that matches this
  // menu row's description and delete it, so "mark eaten" is fully reversible
  // from the menu itself (mirrors the description-match un-mark that already
  // happens when deleting from the log — see handleDeleteMeal).
  async function unmarkMenuMeal(idx) {
    const meal = menu?.meals?.[idx];
    if (!meal) return;
    const wantedHe = (meal.he || '').trim().toLowerCase();
    const wantedEn = (meal.en || '').trim().toLowerCase();
    const wantedShown = mealLine(meal, lang).trim().toLowerCase();
    const match = (todayData?.meals || []).find((m) => {
      const d = (m.description || '').trim().toLowerCase();
      return d === wantedHe || d === wantedEn || d === wantedShown;
    });
    if (!match) {
      // No matching log entry to undo (e.g. it was already deleted elsewhere) —
      // still clear the local checkmark so the UI isn't stuck showing "done".
      setMenuLogged((prev) => ({ ...prev, idxs: (prev.idxs || []).filter((i) => i !== idx) }));
      return;
    }
    setLoggingIdx(idx);
    try {
      await api(`/nutrition/meal/${match._id}`, { method: 'DELETE' });
      setMenuLogged((prev) => ({ ...prev, idxs: (prev.idxs || []).filter((i) => i !== idx) }));
      onUpdate();
    } catch (err) {
      setMessage(err.message || t.errorDeleting);
      setTimeout(() => setMessage(''), 3000);
    } finally {
      setLoggingIdx(null);
    }
  }

  async function handleAddFood(e) {
    e.preventDefault();
    if (!foodInput.trim()) return;
    setLoading(true);
    setMessage('');
    setNotFound(null);
    try {
      const result = await api('/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ description: foodInput.trim() }),
      });
      setFoodInput('');
      setPick(null);
      if (showXP && result?.xp) showXP(result.xp);
      showLogged(result);
      onUpdate();
    } catch (err) {
      if (err.code === 'FOOD_NOT_FOUND') {
        // Not in the database: nothing was logged. Keep the text so the user can fix it,
        // pick from the list, or type the numbers (see ManualMealForm).
        setNotFound({ text: foodInput.trim(), manual: false });
      } else {
        flashError(err.message || t.errorSaving);
      }
    } finally {
      setLoading(false);
    }
  }

  // Save a meal whose numbers the user typed (the "not found" flow). The server checks
  // the ranges again and stores it with source 'manual'.
  async function handleManualSave({ description, nutrition }) {
    setManualBusy(true);
    setManualError('');
    try {
      const result = await api('/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ description, nutrition }),
      });
      setNotFound(null);
      setFoodInput('');
      if (showXP && result?.xp) showXP(result.xp);
      showLogged(result);
      onUpdate();
    } catch (err) {
      setManualError(err.message || t.errorSaving);
    } finally {
      setManualBusy(false);
    }
  }

  // A "recent" chip logs that meal again WITH ITS OWN STORED VALUES. It used to send
  // only the text, so the server re-read it: a hand-typed meal was not found, and (the
  // emoji strip below used to cut the first digit off "200 גרם …", turning it into
  // "00 גרם …") the quantity could be lost.
  async function handleQuickChip(meal) {
    setLoading(true);
    setMessage('');
    try {
      const result = await api('/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ description: meal.description, nutrition: restoreValuesOf(meal) }),
      });
      if (showXP && result?.xp) showXP(result.xp);
      showLogged(result);
      onUpdate();
    } catch (err) {
      flashError(err.message || t.errorSaving);
    } finally {
      setLoading(false);
    }
  }

  // Search-as-you-type against FOOD_DB. Debounced; a stale response can't
  // overwrite a newer one because we drop it if the query moved on.
  useEffect(() => {
    const q = foodInput.trim();
    if (menuOpen || q.length < 2) { setSearchResults([]); return; }
    let cancelled = false;
    const id = setTimeout(async () => {
      try {
        // strong=1: only names that start with what was typed (or have a word that does), curated foods
        // first, at most five — an empty list is the right answer when nothing matches well.
        const res = await api(`/nutrition/search?q=${encodeURIComponent(q)}&limit=5&strong=1&lang=${lang}`);
        if (!cancelled) setSearchResults(capSuggestions(res.results));
      } catch { if (!cancelled) setSearchResults([]); }
    }, 250);
    return () => { cancelled = true; clearTimeout(id); };
  }, [foodInput, menuOpen]); // eslint-disable-line

  // Tapping a suggestion adds ONE reasonable portion right away (one serving when the food has one,
  // else 100 g): nothing to type. The confirmation then offers "change amount" and "undo" for exactly
  // that entry (justAdded). What is saved is the numbers of that portion (pickPayload).
  async function quickAddFood(food) {
    if (quickBusy.current || loading) return;
    quickBusy.current = true;
    const grams = defaultGrams(food);
    setSearchResults([]);
    setNotFound(null);
    setPick(null);
    setMessage('');
    setLoading(true);
    try {
      const result = await api('/nutrition/log', {
        method: 'POST',
        body: JSON.stringify(pickPayload(food, grams, { tr, isHe })),
      });
      setFoodInput('');
      if (showXP && result?.xp) showXP(result.xp);
      showLogged(result, 10000);
      // Without the saved entry's id (an older server) the toast stays a plain confirmation.
      if (result?.meal?._id) setJustAdded({ id: result.meal._id, food, grams, text: describeLogResult(result, { tr, isHe }, fmtE).text });
      onUpdate();
    } catch (err) {
      flashError(err.message || t.errorSaving);
    } finally {
      quickBusy.current = false;
      setLoading(false);
    }
  }

  // "Undo": takes that entry back out of today.
  async function undoJustAdded() {
    const ja = justAdded;
    if (!ja) return;
    clearTimeout(toastTimer.current);
    setJustAdded(null);
    setMessage('');
    setLoading(true);
    try {
      await api(`/nutrition/meal/${ja.id}`, { method: 'DELETE' });
      onUpdate();
      setMessage(tr('nutritionTracker.removedFromToday'));
      toastTimer.current = setTimeout(() => setMessage(''), 2500);
    } catch (err) {
      flashError(err.message || t.errorDeleting);
    } finally {
      setLoading(false);
    }
  }

  // "Change amount": the amount picker opens on that food at the amount just logged; confirming swaps
  // the entry (confirmPick takes the old one out first), cancelling leaves what was logged as it is.
  function changeJustAdded() {
    const ja = justAdded;
    if (!ja) return;
    clearTimeout(toastTimer.current);
    setJustAdded(null);
    setMessage('');
    setPick({ food: ja.food, gramsText: String(ja.grams), unitKey: null, count: 1, replace: { id: ja.id, grams: ja.grams } });
  }

  async function confirmPick() {
    const grams = pick && parseGrams(pick.gramsText);
    if (!grams) return;
    const replace = pick.replace || null;
    setLoading(true);
    setMessage('');
    try {
      // Changing the amount of an entry just added: it is taken out first, so the "left today" line of the
      // new one is right. If saving the new one then fails, the old one is put back as it was.
      if (replace) await api(`/nutrition/meal/${replace.id}`, { method: 'DELETE' });
      let result;
      try {
        result = await api('/nutrition/log', {
          method: 'POST',
          body: JSON.stringify(pickPayload(pick.food, grams, { tr, isHe })),
        });
      } catch (err) {
        if (replace) {
          try {
            await api('/nutrition/log', { method: 'POST', body: JSON.stringify(pickPayload(pick.food, replace.grams, { tr, isHe })) });
          } catch { /* best effort */ }
          onUpdate();
        }
        throw err;
      }
      setPick(null);
      setFoodInput('');
      if (showXP && result?.xp) showXP(result.xp);
      showLogged(result);
      onUpdate();
    } catch (err) {
      flashError(err.message || t.errorSaving);
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteMeal(mealId) {
    const meal = todayData?.meals?.find(m => m._id === mealId);
    setDeletingId(mealId);
    try {
      const res = await api(`/nutrition/meal/${mealId}`, { method: 'DELETE' });
      if (meal) {
        setLastDeletedMeal(meal);
        setDeleteNote(remainingLine(res, { tr, isHe }, fmtE) || '');
        clearTimeout(toastTimer.current);
        setWarnMessage('');
        setMessage('__MEAL_DELETED__');
        toastTimer.current = setTimeout(() => { setMessage(''); setLastDeletedMeal(null); setDeleteNote(''); }, 8000);
        // Un-mark the matching menu row so the button flips back to "סמן שאכלתי"
        const mealDesc = (meal.description || '').trim().toLowerCase();
        const matchedIdx = (menu?.meals || []).findIndex(m => {
          return [m.he, m.en, mealLine(m, lang)].some((line) => (line || '').trim().toLowerCase() === mealDesc);
        });
        if (matchedIdx >= 0) {
          setMenuLogged(prev => ({ ...prev, idxs: prev.idxs.filter(i => i !== matchedIdx) }));
        }
      } else {
        setMessage(t.mealDeleted);
        setTimeout(() => setMessage(''), 3000);
      }
      onUpdate();
    } catch (err) {
      setMessage(t.errorDeleting);
      setTimeout(() => setMessage(''), 3000);
    } finally {
      setDeletingId(null);
    }
  }

  // Undo of a delete puts the meal back EXACTLY as it was (its stored values), instead of
  // re-reading the description — which could give different numbers or, for a meal the
  // user typed by hand, not find it at all.
  async function handleUndoMeal() {
    if (!lastDeletedMeal) return;
    try {
      const result = await api('/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ description: lastDeletedMeal.description, nutrition: restoreValuesOf(lastDeletedMeal) }),
      });
      setLastDeletedMeal(null);
      setDeleteNote('');
      showLogged(result);
      onUpdate();
    } catch (err) {
      flashError(err.message || t.errorSaving);
    }
  }

  // Build the timeline: logged meals (done) + planned menu meals (now/upcoming)
  const loggedMeals = todayData?.meals || [];
  const menuMeals = menu?.meals || [];
  const weeklyDayMeals = weeklyMenu?.[weeklyDayIdx]?.meals || [];

  // "now" = the first menu row the user hasn't yet ticked as eaten.
  // Rows in loggedMenuSet are 'done'; the earliest remaining one is 'now';
  // the rest are 'upcoming'. Driven by explicit taps (loggedMenuSet) rather
  // than a raw logged-meal count, so marking a meal actually sticks.
  // -1 when every meal is eaten (the menu view then shows the "done" state
  // instead of repeating meal 0 as "up next").
  const nowIdx = menuMeals.length > 0 ? nextMealIndex(menuMeals, loggedMenuSet) : -1;
  const menuTimes = mealTimes(menuMeals);
  const weeklyTimes = mealTimes(weeklyDayMeals);
  function menuMealStatus(idx) {
    if (loggedMenuSet.has(idx)) return 'done';
    return idx === nowIdx ? 'now' : 'upcoming';
  }

  const isMealUndo = message === '__MEAL_DELETED__';
  // The toast of a one-tap add carries "change amount" / "undo" while it is still the one on screen.
  const isQuickAdd = !!justAdded && message === justAdded.text;
  const isError = (!!errorMessage && message === errorMessage) || message === t.errorSaving || message === t.errorDeleting;
  const isWarn = !isError && !!warnMessage && message === warnMessage;

  // Quick-add chips: derived from the user's own recent meals.
  // We merge today's live log with the last-30-day history, dedupe by
  // description (case-insensitive, normalized), keep the most recent
  // occurrence, and take the top 6. If the user has never logged a meal,
  // the chips section is hidden entirely.
  const quickChips = useMemo(() => {
    const seen = new Set();
    const out = [];
    const all = [
      ...(todayData?.meals || []),
      ...history.flatMap(h => h.meals || []),
    ];
    // Sort newest first by `time` (or createdAt) when available
    all.sort((a, b) => {
      const ta = new Date(a.time || a.createdAt || 0).getTime();
      const tb = new Date(b.time || b.createdAt || 0).getTime();
      return tb - ta;
    });
    for (const m of all) {
      const desc = (m.description || '').trim();
      if (!desc) continue;
      // An old made-up placeholder meal (source 'default') is not offered again as a chip.
      if (m.source === 'default') continue;
      const key = desc.toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(m); // the whole meal: a chip logs it again with its own stored values
      if (out.length >= 6) break;
    }
    return out;
  }, [todayData?.meals, history]);

  const pctOf = (cur, tgt) => (tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 0);

  return (
    <>
      {/* Header + log/menu toggle (prototype) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: 'var(--text-1)' }}>{tr('t.tabNutrition')}</h1>
        <div style={{ display: 'flex', background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 999, padding: 3 }}>
          <button type="button" onClick={() => setMenuOpen(false)}
            style={{ fontSize: 12.5, fontWeight: 600, borderRadius: 999, padding: '6px 14px', cursor: 'pointer', border: 'none', fontFamily: 'inherit',
              color: !menuOpen ? '#04241B' : '#93A0B4', background: !menuOpen ? '#2FE3C2' : 'transparent' }}>
            {tr('nutritionTracker.myLog')}
          </button>
          <button type="button" onClick={() => { if (!menu) fetchMenu(); else setMenuOpen(true); }}
            style={{ fontSize: 12.5, fontWeight: 600, borderRadius: 999, padding: '6px 14px', cursor: 'pointer', border: 'none', fontFamily: 'inherit',
              color: menuOpen ? '#04241B' : '#93A0B4', background: menuOpen ? '#2FE3C2' : 'transparent' }}>
            {tr('nutritionTracker.menu')}
          </button>
        </div>
      </div>

      {dayType && (
        <div style={{ marginTop: 14, display: 'flex', alignItems: 'flex-start', gap: 10, background: dayType.type === 'training' ? 'rgba(47,227,194,.08)' : 'rgba(143,138,247,.08)', border: `1px solid ${dayType.type === 'training' ? 'rgba(47,227,194,.22)' : 'rgba(143,138,247,.22)'}`, borderRadius: 14, padding: '10px 14px' }}>
          <div style={{ fontSize: 13.5, color: 'var(--text-1)', lineHeight: 1.6 }}>
            {(() => {
              const note = dayTypeNote(dayType, tr);
              return (
                <>
                  <strong>{note.label}</strong>
                  <span style={{ color: 'var(--text-3)' }}>{' · '}{note.summary}</span>
                  {note.detail && (
                    <div style={{ color: 'var(--text-2)', fontSize: 12.5 }}>{note.detail}</div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {sleepNote && (
        <div role="note" style={{ marginTop: 14, display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5, lineHeight: 1.55, color: 'var(--text-3)' }}>
          <span className="line-accent"><LineIcon name="moon" size={16} /></span>
          <span>{sleepNote}</span>
        </div>
      )}

      {targetChange && (
        <div role="status" style={{ marginTop: 14, background: 'rgba(143,138,247,.08)', border: '1px solid rgba(143,138,247,.22)', borderRadius: 14, padding: '12px 14px', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, fontSize: 13.5, color: 'var(--text-1)', lineHeight: 1.6 }}>
            <strong>{tr('nutritionTracker.yourDailyTargetWasUpdated')}</strong>
            <div style={{ color: 'var(--text-2)' }}>
              {u.energy(Math.round(targetChange.from.calorieTarget), { withUnit: false })} → {u.energy(Math.round(targetChange.to.calorieTarget), { brackets: false })}
              {' · '}{tr('common.protein')} {Math.round(targetChange.from.protein)} → {tr('common.gramsShort', { n: Math.round(targetChange.to.protein) })}
            </div>
            <div style={{ color: 'var(--text-3)', fontSize: 12.5 }}>
              {menuKept
                ? (tr('nutritionTracker.todaySMenuWasKept'))
                : (tr('nutritionTracker.theMenuWasRebuiltFor'))}
            </div>
          </div>
          <button type="button" onClick={dismissTargetChange} aria-label={tr('common.dismiss')} style={{ minWidth: 40, minHeight: 40, background: 'none', border: 'none', color: 'var(--text-3)', fontSize: 20, cursor: 'pointer' }}>×</button>
        </div>
      )}

      {/* Menu controls: daily/weekly switch, change menu, PDF export — one row on a 360 px screen */}
      {menuOpen && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16 }}>
          <div style={{ display: 'flex', flex: 'none', background: 'var(--surface)', border: '1px solid var(--border-subtle)', borderRadius: 999, padding: 3 }}>
            <button type="button" onClick={() => { setMenuMode('daily'); if (!menu) fetchMenu(); }}
              style={{ fontSize: 12.5, fontWeight: 600, borderRadius: 999, padding: '6px 11px', cursor: 'pointer', border: 'none', fontFamily: 'inherit',
                color: menuMode === 'daily' ? '#04241B' : '#93A0B4', background: menuMode === 'daily' ? '#2FE3C2' : 'transparent' }}>
              {tr('nutritionTracker.daily')}
            </button>
            <button type="button" onClick={() => { setMenuMode('weekly'); if (!weeklyMenu) fetchWeeklyMenu(); }}
              style={{ fontSize: 12.5, fontWeight: 600, borderRadius: 999, padding: '6px 11px', cursor: 'pointer', border: 'none', fontFamily: 'inherit',
                color: menuMode === 'weekly' ? '#04241B' : '#93A0B4', background: menuMode === 'weekly' ? '#2FE3C2' : 'transparent' }}>
              {tr('nutritionTracker.weekly')}
            </button>
          </div>
          <button type="button" onClick={requestMenuChange} disabled={menuLoading} aria-busy={menuLoading}
            style={{ marginInlineStart: 'auto', minWidth: 0, minHeight: 36, display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderRadius: 999, background: 'var(--surface)', border: '1px solid var(--accent)', color: 'var(--text-1)', cursor: menuLoading ? 'default' : 'pointer', opacity: menuLoading ? 0.55 : 1, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, lineHeight: 1.2 }}>
            <AppIcon name="swap" size={16} />
            <span>{menuLoading ? tr('common.loading') : tr('nutritionTracker.changeMenu')}</span>
          </button>
          <button type="button" onClick={handleDownloadMenu} disabled={menuMode === 'weekly' ? !weeklyMenu : !menu}
            aria-label={tr('nutritionTracker.downloadPdf')} title={tr('nutritionTracker.downloadPdf')}
            style={{ flex: 'none', minHeight: 36, display: 'flex', alignItems: 'center', gap: 4, padding: '0 2px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: '#93A0B4', fontSize: 12.5 }}>
            <AppIcon name="download" size={16} />
            PDF
          </button>
        </div>
      )}
      {menuError && (
        <div role="alert" style={{ marginTop: 10, padding: '10px 14px', borderRadius: 'var(--r-md)', background: 'rgba(239,68,68,0.10)', color: 'var(--danger)', fontSize: 13.5, lineHeight: 1.5 }}>
          {menuError}
        </div>
      )}
      {confirmChange && (
        <>
          <div className="st2-overlay" onClick={() => setConfirmChange(false)} />
          <div className="st2-sheet" role="dialog" aria-modal="true" aria-labelledby="change-menu-title">
            <div className="st2-sheet-handle" aria-hidden="true" />
            <div className="st2-sheet-title" id="change-menu-title">{tr('nutritionTracker.changeMenuTitle')}</div>
            <div className="st2-sheet-sub">{tr('nutritionTracker.changeMenuBody')}</div>
            <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={changeMenu}>
              {tr('nutritionTracker.changeMenu')}
            </button>
            <button type="button" className="st2-sheet-cancel-btn" onClick={() => setConfirmChange(false)}>{t.cancel}</button>
          </div>
        </>
      )}
      {menuOpen && pdfError && (
        <div role="alert" style={{ marginTop: 10, padding: '10px 14px', borderRadius: 'var(--r-md)', background: 'rgba(239,68,68,0.10)', color: 'var(--danger)', fontSize: 13.5, lineHeight: 1.5 }}>
          {pdfError}
        </div>
      )}

      {/* Weekly menu — day pills + the selected day's meal cards + total */}
      {menuOpen && menuMode === 'weekly' && (
        weeklyMenu ? (
          <>
            <div style={{ display: 'flex', gap: 8, marginTop: 16, overflowX: 'auto', paddingBottom: 4 }}>
              {weeklyMenu.map((_, i) => {
                const on = i === weeklyDayIdx;
                return (
                  <button key={i} type="button" onClick={() => setWeeklyDayIdx(i)}
                    style={{ flex: 'none', fontSize: 13, fontWeight: on ? 600 : 400, borderRadius: 999, padding: '8px 15px', cursor: 'pointer', fontFamily: 'inherit',
                      border: on ? 'none' : '1px solid var(--border-subtle)',
                      color: on ? '#04241B' : '#93A0B4', background: on ? '#2FE3C2' : 'var(--surface)' }}>
                    {tr('nutritionTracker.day', { v1: i + 1 })}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
              {weeklyDayMeals.map((meal, mi) => (
                <div key={mi} style={{ background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 16, padding: '15px 17px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-1)' }}>
                      {{ breakfast: tr('t.menuBreakfast'), snack: tr('meal.snack'), lunch: tr('meal.lunchShort'), dinner: tr('meal.dinnerShort') }[meal.type] || meal.type}
                    </span>
                    <span style={{ fontSize: 12.5, color: '#7C8798', fontVariantNumeric: 'tabular-nums' }}>{weeklyTimes[mi] || '—'}</span>
                  </div>
                  <div style={{ fontSize: 13.5, color: '#93A0B4', marginTop: 5, lineHeight: 1.6 }}>{mealLine(meal, lang)}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 8px', marginTop: 10 }}>
                    <span style={{ fontSize: 11, whiteSpace: 'nowrap', color: '#F5698C', background: 'rgba(245,105,140,.08)', borderRadius: 999, padding: '3px 9px' }}>{tr('common.gramsShort', { n: meal.protein })} {tr('common.protein')}</span>
                    <span style={{ fontSize: 11, whiteSpace: 'nowrap', color: '#7C8798', background: 'var(--fill-faint)', borderRadius: 999, padding: '3px 9px' }}>{u.energy(meal.calories, { brackets: false })}</span>
                    <span style={{ fontSize: 11, whiteSpace: 'nowrap', color: '#4D9FFF', background: 'rgba(77,159,255,.08)', borderRadius: 999, padding: '3px 9px' }}>{tr('common.gramsShort', { n: meal.carbs })} {tr('common.carbs')}</span>
                    <span style={{ fontSize: 11, whiteSpace: 'nowrap', color: '#7C8798', background: 'var(--fill-faint)', borderRadius: 999, padding: '3px 9px' }}>{tr('common.gramsShort', { n: meal.fat })} {tr('common.fat')}</span>
                    {Array.isArray(meal.items) && meal.items.length > 0 && (
                      <button type="button" onClick={() => setWeeklyOpenKey(weeklyOpenKey === `${weeklyDayIdx}-${mi}` ? null : `${weeklyDayIdx}-${mi}`)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text-3)', fontSize: 11.5, minHeight: 28, padding: '0 4px' }}>
                        {tr('nutritionTracker.foods')}
                      </button>
                    )}
                    <button type="button" onClick={() => swapWeeklyMealAt(weeklyDayIdx, mi)} disabled={swappingIdx === `${weeklyDayIdx}-${mi}`}
                      style={{ marginInlineStart: 'auto', display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: '#7C8798', fontSize: 12 }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 8h11l-3-3M17 16H6l3 3" /></svg>
                      {tr('nutritionTracker.swap')}
                    </button>
                  </div>
                  {weeklyOpenKey === `${weeklyDayIdx}-${mi}` && <MealItemsList meal={meal} />}
                </div>
              ))}
            </div>
            {weeklyMenu[weeklyDayIdx] && (
              <MenuTargetSummary
                meals={weeklyMenu[weeklyDayIdx].meals}
                target={weeklyMenu[weeklyDayIdx].dayTarget}
                approximate={weeklyMenu[weeklyDayIdx].approximate}
                isHe={isHe}
                label={(tr('nutritionTracker.dayTotal', { v1: weeklyDayIdx + 1 }))
                  + (weeklyMenu[weeklyDayIdx].dayTarget?.dayType
                    ? ` · ${weeklyMenu[weeklyDayIdx].dayTarget.dayType.type === 'training' ? (tr('nutritionTracker.trainingDay')) : (tr('nutritionTracker.restDay'))}`
                    : '')}
              />
            )}
          </>
        ) : (
          <div style={{ textAlign: 'center', color: '#7C8798', fontSize: 14, padding: 40 }}>
            {menuLoading ? (tr('common.loading')) : (tr('nutritionTracker.loadingWeeklyMenu'))}
          </div>
        )
      )}

      {/* Calorie summary card — one block instead of three stat tiles */}
      {!menuOpen && (
        <div style={{ marginTop: 16, background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 20, padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div>
              <span style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-1)' }}>{u.energy(Math.round(calorieProgress), { withUnit: false })}</span>
              {targetKnown
                ? <span style={{ fontSize: 13.5, color: '#7C8798' }}> / {u.energy(calorieTarget, { brackets: false })}</span>
                : (
                  <span style={{ fontSize: 13, color: '#FFB648' }}>
                    {' '}{u.energyLabel}{tr('nutritionTracker.targetNotLoaded')}{' '}
                    <button type="button" onClick={() => onUpdate && onUpdate()}
                      style={{ background: 'none', border: 'none', color: 'var(--accent)', fontFamily: 'inherit', fontSize: 13, textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>
                      {tr('common.retry')}
                    </button>
                  </span>
                )}
            </div>
            <span style={{ fontSize: 12.5, color: '#7C8798' }}>
              {(todayData?.meals || []).length} {tr('t.meals')}
            </span>
          </div>
          <div style={{ height: 7, borderRadius: 4, background: 'var(--border-faint)', marginTop: 12 }}>
            <div style={{ width: `${pctOf(calorieProgress, calorieTarget)}%`, height: 7, borderRadius: 4, background: 'linear-gradient(90deg,#1EC0A2,#36E8C6)' }} />
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 14 }}>
            {[
              { label: tr('t.protein'), cur: proteinProgress, tgt: proteinTarget, color: '#F5698C' },
              { label: tr('nutritionTracker.carbs'), cur: carbsProgress, tgt: carbsTarget, color: '#4D9FFF' },
              { label: tr('t.fat'), cur: fatProgress, tgt: fatTarget, color: '#FFB648' },
            ].map((m) => (
              <div key={m.label} style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                  <span style={{ color: '#93A0B4' }}>{m.label}</span>
                  <span style={{ color: m.color, fontWeight: 600 }}>{tr('common.gramsShort', { n: Math.round(m.cur) })}</span>
                </div>
                <div style={{ height: 4, borderRadius: 2, background: 'var(--border-faint)' }}>
                  <div style={{ width: `${pctOf(m.cur, m.tgt)}%`, height: 4, borderRadius: 2, background: m.color }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search + quick chips + toasts belong to the log view only. */}
      <div className="quick-add" style={{ display: menuOpen ? 'none' : undefined }}>
        <form onSubmit={handleAddFood}>
          <p id="food-free-text-hint" className="quick-add__hint">{tr('nutritionTracker.freeTextHint')}</p>
          <div className="quick-add__row">
            <div className="quick-add__search">
              <input
                type="text"
                aria-describedby="food-free-text-hint"
                placeholder={tr('nutritionTracker.searchFood')}
                value={foodInput}
                onChange={(e) => { setFoodInput(e.target.value); setPick(null); setNotFound((nf) => (nf && !nf.manual ? null : nf)); }}
                disabled={loading}
                maxLength={500}
              />
              <AppIcon name="search" size={18} className="quick-add__search-icon" />
            </div>
            <button
              type="submit"
              className="btn btn-accent"
              disabled={loading || !foodInput.trim()}
              style={{ whiteSpace: 'nowrap' }}
            >
              <PlusIcon />
              {loading ? t.saving : (tr('t.add'))}
            </button>
          </div>
        </form>

        {/* Premium: a photo of the plate instead of typing. The first scans each month are free. */}
        <button type="button" className="btn ps-scan-button" onClick={() => setScanOpen(true)} disabled={loading}>
          <AppIcon name="camera" size={20} />
          <span className="ps-scan-button__text">
            <span>{tr('photoScan.button')}</span>
            {scanQuota && (
              <span className="ps-scan-button__left">
                {tr(scanQuota.premium ? 'photoScan.leftPremium' : 'photoScan.leftFree', { count: scanQuota.left })}
              </span>
            )}
          </span>
        </button>
        {scanOpen && (
          <PhotoScanSheet
            api={api}
            canBuy={canBuyPremium}
            onScans={(left) => setScanQuota((q) => (q ? { ...q, left } : q))}
            onClose={() => setScanOpen(false)}
            onUpgrade={() => { setScanOpen(false); if (onOpenPremium) onOpenPremium(); }}
            onSaved={(result) => {
              setScanOpen(false);
              if (showXP && result?.xp) showXP(result.xp);
              showLogged(result);
              onUpdate();
            }}
          />
        )}

        {/* The typed food is not in the database. Nothing was logged and no numbers
            were guessed: the user rewords it, picks from the list below, or types
            the values themselves. */}
        {notFound && (
          <div role="alert" style={{ marginTop: 12, padding: '12px 14px', borderRadius: 'var(--r-md)', background: 'rgba(255,182,72,.10)', border: '1px solid rgba(255,182,72,.30)' }}>
            <div style={{ fontSize: 14, color: 'var(--text-1)', lineHeight: 1.6, overflowWrap: 'anywhere' }}>
              {tr('nutritionTracker.weCouldnTFindIn', { text: notFound.text })}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.6, marginTop: 4 }}>
              {tr('nutritionTracker.tryRewordingItForExample')}
            </div>
            {!notFound.manual && (
              <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-accent" style={{ minHeight: 44 }}
                  onClick={() => { setManualError(''); setNotFound({ ...notFound, manual: true }); }}>
                  {tr('nutritionTracker.enterValuesYourself')}
                </button>
                <button type="button" onClick={() => setNotFound(null)}
                  style={{ minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'none', color: 'var(--text-2)', fontFamily: 'inherit', fontSize: 14, cursor: 'pointer' }}>
                  {tr('common.dismiss')}
                </button>
              </div>
            )}
            {notFound.manual && (
              <ManualMealForm
                isHe={isHe}
                initialName={notFound.text}
                busy={manualBusy}
                serverError={manualError}
                onSubmit={handleManualSave}
                onCancel={() => { setNotFound(null); setManualError(''); }}
              />
            )}
          </div>
        )}

        {/* The amount picker: opens from "change amount" right after a one-tap add. Known household
            measures first (unit / cup / tbsp / serving, as the food has them), grams as the other way. */}
        {pick && (() => {
          const grams = parseGrams(pick.gramsText);
          const n = grams ? portionNumbers(pick.food, grams) : null;
          const calShare = n ? shareOfTarget(n.calories, calorieTarget) : null;
          const protShare = n ? shareOfTarget(n.protein, proteinTarget) : null;
          const choices = unitChoices(pick.food, tr);
          const activeUnit = pick.unitKey ? choices.find((c) => c.key === pick.unitKey) || null : null;
          const setGrams = (g) => setPick((p) => ({ ...p, unitKey: null, gramsText: String(Math.max(1, Math.min(2000, Math.round(g)))) }));
          const chooseUnit = (c) => setPick((p) => ({ ...p, unitKey: c.key, count: 1, gramsText: String(gramsForUnit(c.grams, 1)) }));
          const stepUnit = (dir) => setPick((p) => {
            const c = choices.find((x) => x.key === p.unitKey);
            if (!c) return p;
            const count = stepCount(c, p.count || 1, dir);
            return { ...p, count, gramsText: String(gramsForUnit(c.grams, count)) };
          });
          const base = grams || defaultGrams(pick.food);
          const stepBtn = { minWidth: 44, minHeight: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--fill-faint)', color: 'var(--text-1)', fontSize: 20, cursor: 'pointer', fontFamily: 'inherit' };
          const chipBtn = (active) => ({ minHeight: 36, padding: '0 12px', borderRadius: 999, border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`, background: active ? 'var(--accent-glow)' : 'none', color: active ? 'var(--accent)' : 'var(--text-2)', fontFamily: 'inherit', fontSize: 13, cursor: 'pointer' });
          const gUnit = tr('common.g');
          return (
            <div className="food-pick" style={{ marginTop: 12, padding: 14, borderRadius: 16, background: 'var(--surface)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-1)' }}>
                {foodName(pick.food, isHe)}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-4)', marginTop: 2 }}>
                {tr('nutritionTracker.perG')}: {u.energy(pick.food.cal, { brackets: false })} · {tr('common.gramsShort', { n: pick.food.p })} {tr('common.protein')}
              </div>
              {pick.replace && (
                <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 6 }}>
                  {tr('nutritionTracker.changingTheAmountJustAdded', { grams: pick.replace.grams })}
                </div>
              )}
              {choices.length > 0 && (
                <>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', margin: '12px 0 6px' }}>{tr('nutritionTracker.amount')}</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {choices.map((c) => (
                      <button key={c.key} type="button" style={chipBtn(pick.unitKey === c.key)} aria-pressed={pick.unitKey === c.key}
                        onClick={() => chooseUnit(c)} disabled={loading}>
                        {c.label} · {c.grams} {gUnit}
                      </button>
                    ))}
                  </div>
                  {activeUnit && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
                      <button type="button" style={stepBtn} aria-label={tr('nutritionTracker.less')} onClick={() => stepUnit(-1)} disabled={loading}>−</button>
                      <div style={{ flex: 1, textAlign: 'center', fontSize: 15, color: 'var(--text-1)', fontVariantNumeric: 'tabular-nums' }} aria-live="polite">
                        {countText(pick.count || 1, isHe)} {activeUnit.label}
                      </div>
                      <button type="button" style={stepBtn} aria-label={tr('nutritionTracker.more')} onClick={() => stepUnit(1)} disabled={loading}>+</button>
                    </div>
                  )}
                </>
              )}
              <label htmlFor="pick-grams" style={{ display: 'block', fontSize: 12, color: 'var(--text-3)', margin: '12px 0 4px' }}>
                {choices.length > 0 ? (tr('nutritionTracker.orAnAmountInGrams')) : (tr('nutritionTracker.amountGrams'))}
              </label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button type="button" style={stepBtn} aria-label={tr('common.decreaseByG')} onClick={() => setGrams(base - 10)} disabled={loading}>−</button>
                <input id="pick-grams" type="text" inputMode="numeric" dir="ltr" autoComplete="off" value={pick.gramsText} disabled={loading}
                  onChange={(e) => setPick((p) => ({ ...p, unitKey: null, gramsText: e.target.value }))}
                  aria-invalid={!grams}
                  style={{ flex: 1, minWidth: 0, minHeight: 44, boxSizing: 'border-box', textAlign: 'center', padding: '8px 12px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text-1)', fontFamily: 'inherit', fontSize: 16 }} />
                <button type="button" style={stepBtn} aria-label={tr('common.increaseByG')} onClick={() => setGrams(base + 10)} disabled={loading}>+</button>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <button type="button" style={chipBtn(!pick.unitKey && grams === 100)} onClick={() => setGrams(100)} disabled={loading}>{tr('nutritionTracker.g')}</button>
              </div>
              <div style={{ marginTop: 12, fontSize: 14, color: 'var(--text-1)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.6 }}>
                {n ? (
                  <>
                    <strong>{u.energy(n.calories, { brackets: false })}</strong> · {tr('common.gramsShort', { n: n.protein })} {tr('common.protein')} · {tr('common.gramsShort', { n: n.carbs })} {tr('common.carbs')} · {tr('common.gramsShort', { n: n.fat })} {tr('common.fat')}
                    {calShare !== null && (
                      <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>
                        {tr('nutritionTracker.ofTodaySCalorieTarget', { calShare })}
                        {protShare !== null && (tr('nutritionTracker.ofTheProteinTarget', { protShare }))}
                      </div>
                    )}
                  </>
                ) : (
                  <span style={{ color: 'var(--danger)', fontSize: 13 }}>{tr('nutritionTracker.enterAnAmountBetweenAnd')}</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                <button type="button" className="btn btn-accent" style={{ flex: 2, minHeight: 44 }} onClick={confirmPick} disabled={loading || !n}>
                  {loading ? t.saving : pick.replace ? (tr('nutritionTracker.updateAmount')) : (tr('nutritionTracker.addToToday'))}
                </button>
                <button type="button" onClick={() => setPick(null)} disabled={loading}
                  style={{ flex: 1, minHeight: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'none', color: 'var(--text-2)', fontFamily: 'inherit', fontSize: 14, cursor: 'pointer' }}>
                  {tr('t.cancel')}
                </button>
              </div>
            </div>
          );
        })()}

        {/* Suggestions while typing: strong matches only, at most five. One tap adds one portion. */}
        {!pick && searchResults.length > 0 && (
          <div className="food-results">
            <div className="food-results__count">
              {tr('nutritionTracker.suggestionsTapAddsOnePortion')}
            </div>
            {searchResults.map((r, i) => {
              const d = defaultGrams(r);
              const pn = portionNumbers(r, d);
              return (
                <button key={r.id || i} type="button" className="food-result" onClick={() => quickAddFood(r)} disabled={loading}>
                  <span className="food-result__text">
                    <span className="food-result__name">{r.name}</span>
                    <span className="food-result__macros">
                      {d} {tr('common.g')}{r.serving > 0 ? (tr('nutritionTracker.serving')) : ''} · {u.energy(pn.calories, { brackets: false })} · {tr('common.gramsShort', { n: pn.protein })} {tr('common.protein')}
                    </span>
                  </span>
                  <span className="food-result__add" aria-hidden="true"><PlusIcon /></span>
                </button>
              );
            })}
          </div>
        )}

        {quickChips.length > 0 && (
          <div className="quick-add__chips">
            <span className="quick-add__chips-label">
              {tr('nutritionTracker.recent')}
            </span>
            {quickChips.map(c => (
              <button
                key={c.description}
                className="chip"
                onClick={() => handleQuickChip(c)}
                type="button"
                disabled={loading}
              >
                {c.description}
              </button>
            ))}
          </div>
        )}

        {message && (
          <div
            style={{
              padding: '10px 16px',
              borderRadius: 'var(--r-md)',
              background: isError ? 'rgba(239,68,68,0.10)' : isWarn ? 'rgba(255,182,72,0.12)' : 'rgba(34,197,94,0.10)',
              color: isError ? 'var(--danger)' : isWarn ? 'var(--text-1)' : 'var(--success)',
              border: isWarn ? '1px solid rgba(255,182,72,0.35)' : undefined,
              fontSize: 14,
              marginTop: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            {/* \n in a message = a new line (added · where the day stands · notes). With the "change amount" /
                "undo" buttons the text takes the full width and the buttons sit under it. */}
            <span role={isError ? 'alert' : 'status'} style={{ whiteSpace: 'pre-line', lineHeight: 1.6, overflowWrap: 'anywhere', ...(isQuickAdd ? { flexBasis: '100%' } : {}) }}>
              {isMealUndo ? `${t.mealDeleted}${deleteNote ? `\n${deleteNote}` : ''}` : message}
            </span>
            {isQuickAdd && (
              <span style={{ display: 'flex', gap: 8, flexShrink: 0, marginInlineStart: 'auto' }}>
                <button type="button" onClick={changeJustAdded} disabled={loading}
                  style={{ padding: '6px 12px', minHeight: 36, borderRadius: 8, border: '1px solid var(--accent)', background: 'rgba(45, 212, 191, 0.12)', color: 'var(--accent)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}>
                  {tr('nutritionTracker.changeAmount')}
                </button>
                <button type="button" onClick={undoJustAdded} disabled={loading}
                  style={{ padding: '6px 12px', minHeight: 36, borderRadius: 8, border: '1px solid var(--border)', background: 'none', color: 'var(--text-2)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}>
                  {tr('common.undo')}
                </button>
              </span>
            )}
            {isMealUndo && (
              <button
                onClick={handleUndoMeal}
                style={{
                  padding: '4px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--accent)',
                  background: 'rgba(45, 212, 191, 0.12)',
                  color: 'var(--accent)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                ↩ {t.undo}
              </button>
            )}
          </div>
        )}
      </div>


      {/* Menu view — prototype: a highlighted "next meal" card, then the
          rest of the day as compact rows, then the day's total. */}
      {menuOpen && menuMode === 'daily' && menuMeals.length > 0 && (() => {
        const typeLabel = (type) => ({ breakfast: tr('t.menuBreakfast'), snack: tr('meal.snack'), lunch: tr('t.menuLunch'), dinner: tr('t.menuDinner') }[type] || type);
        const nextIdx = nowIdx;
        const next = nextIdx >= 0 ? menuMeals[nextIdx] : null;
        // X of Y counts every meal in the menu (the rest-of-day list below
        // leaves out the "up next" card, so the header is not a list length).
        const eaten = menuMeals.filter((_, i) => loggedMenuSet.has(i)).length;
        const pctDone = (cur, tgt) => (tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 0);
        return (
          <>
            {next ? (
            <div style={{ marginTop: 16, background: 'rgba(47,227,194,.05)', border: '1.5px solid rgba(47,227,194,.35)', borderRadius: 20, padding: '18px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#04241B', background: '#2FE3C2', borderRadius: 999, padding: '4px 11px' }}>
                  {tr('nutritionTracker.upNext2')}
                </span>
                <span style={{ fontSize: 13, color: '#7C8798', fontVariantNumeric: 'tabular-nums' }}>{menuTimes[nextIdx] || '—'}</span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 12, color: 'var(--text-1)' }}>{typeLabel(next.type)}</div>
              <div style={{ fontSize: 13.5, color: '#93A0B4', marginTop: 4, lineHeight: 1.6 }}>{mealLine(next, lang)}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, color: '#F5698C', background: 'rgba(245,105,140,.08)', borderRadius: 999, padding: '4px 10px' }}>{tr('common.gramsShort', { n: next.protein })} {tr('common.protein')}</span>
                <span style={{ fontSize: 11.5, color: '#4D9FFF', background: 'rgba(77,159,255,.08)', borderRadius: 999, padding: '4px 10px' }}>{tr('common.gramsShort', { n: next.carbs })} {tr('common.carbs')}</span>
                <span style={{ fontSize: 11.5, color: '#FFB648', background: 'rgba(255,182,72,.08)', borderRadius: 999, padding: '4px 10px' }}>{tr('common.gramsShort', { n: next.fat })} {tr('common.fat')}</span>
                <span style={{ fontSize: 11.5, color: 'var(--text-3)', background: 'var(--fill-faint)', borderRadius: 999, padding: '4px 10px' }}>{u.energy(next.calories, { brackets: false })}</span>
              </div>
              {editingIdx === nextIdx ? (
                <MealEditor
                  meal={next} api={api} isHe={isHe}
                  onSave={(m) => { setMenu((prev) => applyMealToMenu(prev, nextIdx, m)); setEditingIdx(null); }}
                  onCancel={() => setEditingIdx(null)}
                />
              ) : (<>
              <MealItemsList meal={next} />
              <button type="button" onClick={() => setEditingIdx(nextIdx)}
                style={{ marginTop: 10, minHeight: 40, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--accent-text, var(--accent))', fontSize: 13, fontWeight: 600, padding: 0 }}>
                {tr('nutritionTracker.editMeal')}{next.edited ? (tr('nutritionTracker.edited')) : ''}
              </button>
              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => logMenuMeal(nextIdx)} disabled={loggingIdx === nextIdx}
                  style={{ flex: 2, background: 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: '#04241B', fontWeight: 700, border: 'none', borderRadius: 13, padding: 12, fontSize: 14.5, fontFamily: 'inherit', cursor: 'pointer' }}>
                  {loggingIdx === nextIdx ? t.saving : (tr('nutritionTracker.markEaten'))}
                </button>
                <button type="button" onClick={() => swapMealAtIndex(nextIdx)} disabled={swappingIdx === nextIdx}
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: 'var(--fill-faint)', border: '1px solid var(--border)', color: '#B9C4D2', borderRadius: 13, padding: 12, fontSize: 14, fontFamily: 'inherit', cursor: 'pointer' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B9C4D2" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 8h11l-3-3M17 16H6l3 3" /></svg>
                  {swappingIdx === nextIdx ? '…' : (tr('nutritionTracker.swap'))}
                </button>
              </div>
              </>)}
            </div>
            ) : (
            <div style={{ marginTop: 16, background: 'rgba(47,227,194,.05)', border: '1.5px solid rgba(47,227,194,.35)', borderRadius: 20, padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AppIcon name="check" size={34} />
                <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-1)' }}>
                  {tr('nutritionTracker.youVeFinishedTodayS')}
                </div>
              </div>
              {[
                { label: tr('t.calories'), cur: calorieProgress, tgt: calorieTarget, energy: true, unit: u.energyLabel === tr('t.calories') ? '' : u.energyLabel, color: '#FFB648' },
                { label: tr('t.protein'), cur: proteinProgress, tgt: proteinTarget, unit: tr('common.g'), color: '#F5698C' },
              ].map((r) => (
                <div key={r.label} style={{ marginTop: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-3)' }}>
                    <span>{r.label}</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-1)', fontWeight: 600 }}>
                      {r.energy ? u.energy(Math.round(r.cur), { withUnit: false }) : fmtNumber(Math.round(r.cur))} / {r.tgt > 0 ? (r.energy ? u.energy(Math.round(r.tgt), { withUnit: false }) : fmtNumber(Math.round(r.tgt))) : '—'} {r.unit}
                    </span>
                  </div>
                  <div style={{ height: 6, borderRadius: 999, background: 'var(--fill-faint)', marginTop: 6, overflow: 'hidden' }}>
                    <div style={{ width: `${pctDone(r.cur, r.tgt)}%`, height: '100%', background: r.color, borderRadius: 999 }} />
                  </div>
                </div>
              ))}
            </div>
            )}

            <div style={{ padding: '20px 0 8px', fontSize: 13.5, color: '#7C8798' }}>
              {tr('nutritionTracker.restOfDayOfEaten', { eaten, length: menuMeals.length })}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {chronologicalOrder(menuMeals).filter((i) => i !== nextIdx).map((idx) => {
                const meal = menuMeals[idx];
                const done = loggedMenuSet.has(idx);
                const isExpanded = expandedMenuIdx === idx;
                const fullName = mealLine(meal, lang);
                const busy = loggingIdx === idx || swappingIdx === idx;
                return (
                  <div key={`m-${idx}`} style={{ background: 'var(--surface)', border: '1px solid var(--border-faint)', borderRadius: 14, overflow: 'hidden' }}>
                    <button
                      type="button"
                      onClick={() => setExpandedMenuIdx((prev) => (prev === idx ? null : idx))}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', padding: '12px 15px', opacity: done ? 0.75 : 1, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'start', width: '100%' }}
                    >
                      {/* A dedicated, labelled mark-eaten control (not just a bare
                          circle) — tapping it directly toggles the meal without
                          needing to expand the row first. */}
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => { e.stopPropagation(); if (!busy) (done ? unmarkMenuMeal(idx) : logMenuMeal(idx)); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); if (!busy) (done ? unmarkMenuMeal(idx) : logMenuMeal(idx)); } }}
                        title={done ? (tr('nutritionTracker.unmark')) : (tr('nutritionTracker.markEaten'))}
                        aria-label={done ? (tr('nutritionTracker.unmark')) : (tr('nutritionTracker.markEaten'))}
                        style={{
                          width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          cursor: busy ? 'wait' : 'pointer',
                          background: done ? 'none' : 'var(--fill-faint)',
                          border: done ? 'none' : '2px dashed rgba(255,255,255,.28)',
                        }}
                      >
                        {done && <AppIcon name="check" size={26} />}
                      </span>
                      <span style={{ fontSize: 12.5, color: '#7C8798', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{menuTimes[idx] || '—'}</span>
                      <span style={{ flex: 1, fontSize: 14, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {typeLabel(meal.type)} · {fullName}
                      </span>
                      <span style={{ fontSize: 12.5, color: '#7C8798', flexShrink: 0 }}>{meal.calories}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-4)', transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', flexShrink: 0 }}>▾</span>
                    </button>
                    {isExpanded && (
                      <div style={{ padding: '0 15px 14px', borderTop: '1px solid var(--border-faint)' }}>
                        <div style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.6, padding: '12px 0 4px' }}>
                          {typeLabel(meal.type)} · {fullName}
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                          <span style={{ fontSize: 11.5, color: '#FFB648', background: 'rgba(255,182,72,.1)', borderRadius: 999, padding: '4px 10px' }}>{u.energy(meal.calories, { brackets: false })}</span>
                          <span style={{ fontSize: 11.5, color: '#F5698C', background: 'rgba(245,105,140,.08)', borderRadius: 999, padding: '4px 10px' }}>{tr('common.gramsShort', { n: meal.protein })} {tr('common.protein')}</span>
                          <span style={{ fontSize: 11.5, color: '#4D9FFF', background: 'rgba(77,159,255,.08)', borderRadius: 999, padding: '4px 10px' }}>{tr('common.gramsShort', { n: meal.carbs })} {tr('common.carbs')}</span>
                          <span style={{ fontSize: 11.5, color: 'var(--text-3)', background: 'var(--fill-faint)', borderRadius: 999, padding: '4px 10px' }}>{tr('common.gramsShort', { n: meal.fat })} {tr('common.fat')}</span>
                        </div>
                        {editingIdx === idx ? (
                          <MealEditor
                            meal={meal} api={api} isHe={isHe}
                            onSave={(m) => { setMenu((prev) => applyMealToMenu(prev, idx, m)); setEditingIdx(null); }}
                            onCancel={() => setEditingIdx(null)}
                          />
                        ) : (<>
                          <MealItemsList meal={meal} />
                          {!done && (
                            <button type="button" onClick={() => setEditingIdx(idx)}
                              style={{ marginTop: 8, minHeight: 40, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--accent-text, var(--accent))', fontSize: 13, fontWeight: 600, padding: 0 }}>
                              {tr('nutritionTracker.editMeal')}{meal.edited ? (tr('nutritionTracker.edited')) : ''}
                            </button>
                          )}
                        </>)}
                        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                          {done ? (
                            <button type="button" onClick={() => unmarkMenuMeal(idx)} disabled={busy}
                              style={{ flex: 1, background: 'var(--fill-faint)', border: '1px solid var(--border)', color: '#B9C4D2', borderRadius: 12, padding: 10, fontSize: 13.5, fontFamily: 'inherit', cursor: 'pointer' }}>
                              {loggingIdx === idx ? '…' : (tr('nutritionTracker.unmark'))}
                            </button>
                          ) : (
                            <>
                              <button type="button" onClick={() => logMenuMeal(idx)} disabled={busy}
                                style={{ flex: 2, background: 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: '#04241B', fontWeight: 700, border: 'none', borderRadius: 12, padding: 10, fontSize: 13.5, fontFamily: 'inherit', cursor: 'pointer' }}>
                                {loggingIdx === idx ? t.saving : (tr('nutritionTracker.markEaten'))}
                              </button>
                              <button type="button" onClick={() => swapMealAtIndex(idx)} disabled={busy}
                                style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: 'var(--fill-faint)', border: '1px solid var(--border)', color: '#B9C4D2', borderRadius: 12, padding: 10, fontSize: 13.5, fontFamily: 'inherit', cursor: 'pointer' }}>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B9C4D2" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 8h11l-3-3M17 16H6l3 3" /></svg>
                                {swappingIdx === idx ? '…' : (tr('nutritionTracker.swap'))}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <MenuTargetSummary
              meals={menu?.meals}
              target={menu?.target || (menuCalTarget ? { calories: menuCalTarget, protein: targets?.macros?.protein } : null)}
              approximate={menu?.approximate}
              isHe={isHe}
              label={tr('nutritionTracker.menuTotalToday')}
            />
          </>
        );
      })()}

      {/* Empty state — nothing logged yet and no menu loaded */}
      {loggedMeals.length === 0 && !menuOpen && (
        <div className="card" style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'center' }}>
            <AppIcon name="salad" size={44} />
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 600, marginBottom: 4 }}>
            {tr('nutritionTracker.noMealsLoggedYet')}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-3)', marginBottom: 16 }}>
            {tr('nutritionTracker.addAMealAboveOr')}
          </div>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => fetchMenu()}
            disabled={menuLoading}
            style={{ display: 'inline-flex' }}
          >
            {menuLoading ? t.menuLoading : (tr('nutritionTracker.loadRecommendedMenu'))}
          </button>
        </div>
      )}

      {/* Already eaten today — condensed single-line rows, at the bottom
          (audit: this used to render above the recommended menu, which
          buried the menu the user actually wants to act on). */}
      {!menuOpen && loggedMeals.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600, margin: '0 0 12px' }}>
            {tr('nutritionTracker.whatYouAteToday')}
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
            {loggedMeals.map((meal, i) => (
              <LoggedMealRow
                key={meal._id || `logged-${i}`}
                meal={meal}
                isHe={isHe}
                t={t}
                onDelete={deletingId === meal._id ? null : () => handleDeleteMeal(meal._id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Daily summary — only useful once something has been logged.
          On an empty day, 4 zero-progress bars are noise (audit). */}
      {!menuOpen && calorieProgress > 0 && (
      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-header">
          <h3>{t.dailySummary}</h3>
        </div>
        {[
          { label: t.protein, current: proteinProgress, target: proteinTarget, unit: tr('common.g'), color: 'var(--c-protein)' },
          { label: t.carbs,   current: carbsProgress,   target: carbsTarget,   unit: tr('common.g'), color: 'var(--c-carbs)' },
          { label: t.fat,     current: fatProgress,     target: fatTarget,     unit: tr('common.g'), color: 'var(--c-fat)' },
          { label: t.fiber,   current: fiberProgress,   target: fiberTarget,   unit: tr('common.g'), color: 'var(--c-fiber)' },
        ].map((item) => {
          const pct = item.target > 0 ? Math.min((item.current / item.target) * 100, 100) : 0;
          return (
            <div className="progress-container" key={item.label}>
              <div className="progress-label">
                <span>{item.label}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {item.target > 0
                    ? `${Math.round(item.current)} / ${item.target}${item.unit} (${Math.round(pct)}%)`
                    : `${Math.round(item.current)}${item.unit}`}
                </span>
              </div>
              <div className="progress-bar">
                <div style={{ width: `${pct}%`, height: '100%', background: item.color, borderRadius: 99, transition: 'width 0.4s ease' }} />
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Footer hint card */}
      {!menuOpen && targets?.macros?.proteinPerMeal && (
        <div className="gradient-hint" style={{ marginTop: 16 }}>
          <span style={{ display: 'flex' }}>
            <AppIcon name="egg" size={22} />
          </span>
          <div style={{ flex: 1 }}>
            <strong>{tr('nutritionTracker.basedOnYourGoal')}</strong>
            {'. '}
            {tr('nutritionTracker.splittingGProteinPerMeal', { proteinPerMeal: targets.macros.proteinPerMeal, v1: targets.macros.mealsPerDay || 4, v2: targets.macros.mealInterval || '~3' })}
          </div>
        </div>
      )}
    </>
  );
}
