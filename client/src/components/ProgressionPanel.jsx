import { useState, useEffect, useMemo } from 'react';
import { useLang } from '../context/LanguageContext';
import { fmtNumber } from '../lib/format.mjs';
import { daysWord, streakChip } from '../lib/plural.mjs';
import { ALL_BADGES, badgeVisual } from '../lib/badgeVisuals.mjs';
import StatIcon from './StatIcon';

// Threshold map — each badge's required value, used to compute "within reach" progress
const BADGE_THRESHOLDS = {
  first_workout: { stat: 'workouts', need: 1 },
  workout_10:   { stat: 'workouts', need: 10 },
  workout_25:   { stat: 'workouts', need: 25 },
  workout_50:   { stat: 'workouts', need: 50 },
  workout_100:  { stat: 'workouts', need: 100 },
  workout_200:  { stat: 'workouts', need: 200 },
  streak_3:    { stat: 'streak', need: 3 },
  streak_7:    { stat: 'streak', need: 7 },
  streak_14:   { stat: 'streak', need: 14 },
  streak_30:   { stat: 'streak', need: 30 },
  streak_60:   { stat: 'streak', need: 60 },
  streak_100:  { stat: 'streak', need: 100 },
  level_3:  { stat: 'level', need: 3 },
  level_5:  { stat: 'level', need: 5 },
  level_10: { stat: 'level', need: 10 },
  level_15: { stat: 'level', need: 15 },
  level_20: { stat: 'level', need: 20 },
  level_30: { stat: 'level', need: 30 },
  xp_500:   { stat: 'xp', need: 500 },
  xp_1000:  { stat: 'xp', need: 1000 },
  xp_2500:  { stat: 'xp', need: 2500 },
  xp_5000:  { stat: 'xp', need: 5000 },
  xp_10000: { stat: 'xp', need: 10000 },
  xp_25000: { stat: 'xp', need: 25000 },
};

const XP_EVENT_LABELS = {
  workout: 'xpWorkout',
  calorie_goal: 'xpCalorieGoal',
  protein_goal: 'xpProteinGoal',
  streak_day: 'xpStreakDay',
  streak_week: 'xpStreakWeek',
  sleep_goal: 'xpSleepGoal',
  sleep_great: 'xpSleepGreat',
};

// A badge medal: the family's line icon and the number that tells it apart. Locked = grey, dashed
// ring and a small lock, so it cannot be read as earned.
function Medal({ id, locked = false }) {
  const { icon, tint, tier } = badgeVisual(id);
  return (
    <div className="bdg-medal" style={{ '--tint': tint }}>
      <StatIcon type={icon} size={tier ? 20 : 24} />
      {tier && <span className="bdg-medal__tier" dir="ltr">{tier}</span>}
      {locked && <span className="bdg-medal__lock"><StatIcon type="lock" size={10} /></span>}
    </div>
  );
}

// `view` splits the panel into the prototype's Journey sub-tabs:
//   'prog'   → level card, streak cards, RPG stat bars, recent XP
//   'badges' → within-reach / unlocked / locked tiers
export default function ProgressionPanel({ api, view = 'prog' }) {
  const showProg = view === 'prog';
  const showBadges = view === 'badges';
  const { t, tr } = useLang();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unlockedOpen, setUnlockedOpen] = useState(true);
  const [lockedOpen, setLockedOpen] = useState(false);

  useEffect(() => { loadProgression(); }, []);

  async function loadProgression() {
    try {
      const res = await api('/progression/status');
      setData(res);
    } catch (err) {
      console.error('Error loading progression:', err);
    } finally {
      setLoading(false);
    }
  }

  // ─── Tier badges into within-reach / unlocked / locked ───
  const tiers = useMemo(() => {
    if (!data) return { reach: [], unlocked: [], locked: [] };
    const earnedIds = new Set((data.badges || []).map(b => b.id));

    const stats = {
      workouts: data.totalWorkouts || 0,
      streak:   data.currentStreak || 0,
      level:    data.level || 1,
      xp:       data.totalXP || 0,
    };

    const unlocked = [];
    const locked = [];
    const reachCandidates = [];

    for (const id of ALL_BADGES) {
      if (earnedIds.has(id)) {
        unlocked.push({ id, progress: 1 });
        continue;
      }
      const th = BADGE_THRESHOLDS[id];
      if (th) {
        const have = stats[th.stat] || 0;
        const pct = Math.min(1, have / th.need);
        // Any started badge is a candidate. This used to gate at pct >= 0.4,
        // which suited the old "almost there" framing but leaves the section
        // empty for exactly the new users it should be pulling forward — the
        // redesign asks for the closest N, a ranking, not a threshold.
        if (have > 0) {
          reachCandidates.push({ id, have, need: th.need, pct, stat: th.stat });
          continue;
        }
      }
      locked.push({ id });
    }

    // The three they're closest to finishing
    reachCandidates.sort((a, b) => b.pct - a.pct);
    const reach = reachCandidates.slice(0, 3);
    // Any non-top reach candidates fall back to locked
    locked.push(...reachCandidates.slice(3).map(({ id }) => ({ id })));

    return { reach, unlocked, locked };
  }, [data]);

  if (loading) {
    return <div className="loading"><div className="spinner" /></div>;
  }
  if (!data) return null;

  const xpToNext = (data.xpNeededForNext || 0) - (data.xpInCurrentLevel || 0);

  return (
    <>
      {/* Title lives on the Journey tab itself now (prototype). */}

      {/* ─── Level: number, total XP and a thin bar to the next one ─── */}
      {showProg && (
      <div className="lvl">
        <div className="lvl__row">
          <div className="lvl__level">{tr('t.xpLevel')} <strong>{data.level}</strong></div>
          <div className="lvl__total" dir="ltr">{fmtNumber(data.totalXP)} XP</div>
        </div>
        <div className="xpm__track" aria-hidden="true">
          <div className="xpm__fill" style={{ width: `${Math.min(100, data.progressPercent || 0)}%` }} />
        </div>
        <div className="lvl__foot">
          <span>{tr('workoutSession.xpToLevel', { toNextLevel: fmtNumber(xpToNext), v1: data.level + 1 })}</span>
          {data.currentStreak > 0 && (
            <span className="lvl__streak">
              <StatIcon type="flame" color="var(--streak)" size={14} /> {streakChip(data.currentStreak, tr)}
            </span>
          )}
        </div>
      </div>
      )}

      {/* ─── Streak summary cards ───────────────────────────── */}
      {showProg && (
      <div className="streak-grid">
        <div className="streak-card">
          <div className="streak-icon" style={{ '--tint': 'var(--streak, #FF9A4D)' }}><StatIcon type="flame" color="var(--tint)" size={22} /></div>
          <div className="streak-value">{data.currentStreak}<span style={{ fontSize: 14, fontWeight: 400 }}> {daysWord(data.currentStreak, tr)}</span></div>
          <div className="streak-label">{t.currentStreak}</div>
        </div>
        <div className="streak-card">
          <div className="streak-icon" style={{ '--tint': 'var(--c-carbs, #4D9FFF)' }}><StatIcon type="bullseye" color="var(--tint)" size={22} /></div>
          <div className="streak-value">{data.calorieStreak}<span style={{ fontSize: 14, fontWeight: 400 }}> {daysWord(data.calorieStreak, tr)}</span></div>
          <div className="streak-label">{t.longestStreak}</div>
        </div>
        <div className="streak-card">
          <div className="streak-icon" style={{ '--tint': 'var(--accent, #2FE3C2)' }}><StatIcon type="calendarCheck" color="var(--tint)" size={22} /></div>
          <div className="streak-value">{data.weekStreaksCompleted}</div>
          <div className="streak-label">{t.weekStreaks}</div>
        </div>
      </div>
      )}

      {/* ─── RPG Stats ──────────────────────────────────────── */}
      {showProg && (
      <div className="card">
        <div className="card-header">
          <h3>{t.statsTitle}</h3>
        </div>
        <div className="rpg-stats">
          {[
            // Prototype's "אחוזי התקדמות" palette: discipline teal, strength
            // pink, weight-goal amber, sleep purple — one hue per stat so the
            // bars read as distinct categories rather than a status gradient.
            { key: 'discipline', label: t.statDiscipline, icon: 'target',   color: '#2FE3C2' },
            { key: 'strength',   label: t.statStrength,   icon: 'dumbbell', color: '#F5698C' },
            { key: 'recovery',   label: t.statRecovery,   icon: 'scale',    color: '#FFB648' },
            { key: 'sleep',      label: t.statSleep,      icon: 'moon',     color: '#8F8AF7' },
          ].map(stat => {
            const val = data.stats?.[stat.key] || 0;
            return (
              <div className="rpg-stat-row" key={stat.key}>
                <div className="rpg-stat-header">
                  <span className="rpg-stat-icon"><StatIcon type={stat.icon} color={stat.color} /></span>
                  <span className="rpg-stat-name">{stat.label}</span>
                  <span className="rpg-stat-value" style={{ color: stat.color }}>{val}%</span>
                </div>
                <div className="rpg-stat-bar-track">
                  <div className="rpg-stat-bar-fill" style={{ width: `${val}%`, background: stat.color }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* ─── Earned ─────────────────────────────────────────── */}
      {showBadges && (
        <>
          <div className="bdg-heading">
            {tr('progressionPanel.earned')} · {tiers.unlocked.length}
          </div>
          {tiers.unlocked.length > 0 ? (
            <div className="bdg-grid">
              {tiers.unlocked.map(({ id }) => (
                <div className="bdg-card" key={id}>
                  <Medal id={id} />
                  <div className="bdg-card__name">{t[`badge_${id}`] || id}</div>
                  <div className="bdg-card__desc">{t[`badge_${id}_desc`] || ''}</div>
                </div>
              ))}
              {/* Keep a 2-badge row from stretching to half-width cards */}
              {tiers.unlocked.length % 3 !== 0 &&
                Array.from({ length: 3 - (tiers.unlocked.length % 3) }, (_, i) => (
                  <div className="bdg-card bdg-card--ghost" key={`ghost-${i}`} aria-hidden="true" />
                ))}
            </div>
          ) : (
            <div className="bdg-empty">
              {tr('progressionPanel.noBadgesYetEveryActivity')}
            </div>
          )}

          {/* ─── Closest to earning ───────────────────────────── */}
          {tiers.reach.length > 0 && (
            <>
              <div className="bdg-heading">{tr('progressionPanel.closestToEarning')}</div>
              <div className="bdg-reach">
                {tiers.reach.map(({ id, have, need, pct }) => (
                  <div className="bdg-reach__row" key={id}>
                    <div className="bdg-reach__text">
                      <div className="bdg-reach__name">{t[`badge_${id}`] || id}</div>
                      <div className="bdg-reach__desc">{t[`badge_${id}_desc`] || ''}</div>
                      <div className="bdg-reach__track">
                        <div className="bdg-reach__fill" style={{ width: `${Math.round(pct * 100)}%`, background: badgeVisual(id).tint }} />
                      </div>
                    </div>
                    <span className="bdg-reach__count">{have}/{need}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── The rest ─────────────────────────────────────── */}
          {tiers.locked.length > 0 && (
            <button type="button" className="bdg-more" onClick={() => setLockedOpen(!lockedOpen)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
              <span>
                {tr('progressionPanel.more', { length: tiers.locked.length, toggle: lockedOpen ? tr('progressionPanel.hideList') : tr('progressionPanel.showAll') })}
              </span>
            </button>
          )}
          {showBadges && lockedOpen && (
            <div className="bdg-grid" style={{ marginTop: 12 }}>
              {tiers.locked.map(({ id }) => (
                <div className="bdg-card bdg-card--locked" key={id}>
                  <Medal id={id} locked />
                  <div className="bdg-card__name">{t[`badge_${id}`] || id}</div>
                  <div className="bdg-card__desc">{t[`badge_${id}_desc`] || ''}</div>
                </div>
              ))}
              {tiers.locked.length % 3 !== 0 &&
                Array.from({ length: 3 - (tiers.locked.length % 3) }, (_, i) => (
                  <div className="bdg-card bdg-card--ghost" key={`lghost-${i}`} aria-hidden="true" />
                ))}
            </div>
          )}
        </>
      )}

      {/* ─── Recent XP activity ─────────────────────────────── */}
      {showProg && data.recentXP?.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3>{t.recentActivity}</h3>
          </div>
          <div className="xp-history">
            {data.recentXP.map((event, i) => (
              <div className="xp-history-item" key={i}>
                <span className="xp-history-label">{t[XP_EVENT_LABELS[event.type]] || event.type}</span>
                <span className="xp-history-amount" dir="ltr">+{event.amount} XP</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}