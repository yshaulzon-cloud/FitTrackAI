import { useState, useEffect, useMemo, useRef } from 'react';
import { useLang } from '../context/LanguageContext';
import AppIcon from './AppIcon';
import LineIcon from './LineIcon';
import { updateReminderState } from '../lib/notifications';
import { notifySleepChanged, SLEEP_CHANGED_EVENT } from '../lib/useSleepAdvice';
import { sleepWeek } from '../lib/sleepWeek.mjs';
import { useBackHandler } from '../lib/useBackStack';

// Prototype sleep sheet: a fixed set of hour chips rather than a drag gauge.
// '9+' logs 9 — the server only needs the qualifying threshold, and a single
// tap beats dragging a slider to a half-hour on a phone.
// The lowest option is "under 4". A "<4" symbol is mirrored to "4>" inside
// right-to-left text, so its text comes from the catalog (he/ar/ur use words).
const HOUR_OPTIONS = [
  { label: '<4', labelKey: 'sleepTracker.underFourHours', value: 4 },
  { label: '4.5', value: 4.5 },
  { label: '5', value: 5 },
  { label: '5.5', value: 5.5 },
  { label: '6', value: 6 },
  { label: '6.5', value: 6.5 },
  { label: '7', value: 7 },
  { label: '7.5', value: 7.5 },
  { label: '8', value: 8 },
  { label: '9+', value: 9 },
];

// Ordered best → worst, matching the prototype's row.
const QUALITY_OPTIONS = ['great', 'good', 'ok', 'bad'];

export default function SleepTracker({ api, showXP, onSaved }) {
  const { t, lang, isRtl, tr } = useLang();
  const isHe = lang === 'he';
  const [todaySleep, setTodaySleep] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  const [hours, setHours] = useState(7.5);
  const [quality, setQuality] = useState('good');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  // Phone / browser back closes the sleep sheet (like Escape).
  useBackHandler(open, () => { setOpen(false); });
  // Last 30 days from /sleep/history (null until it loads, and if it never does:
  // the weekly card then simply is not shown).
  const [history, setHistory] = useState(null);
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(() => { loadData(); }, []);

  // A night was (re)logged: re-read the history so the weekly card updates
  // without a reload. On failure the card keeps showing what it had.
  useEffect(() => {
    const refresh = async () => {
      try {
        const rows = await apiRef.current('/sleep/history');
        if (Array.isArray(rows)) setHistory(rows);
      } catch { /* keep the previous numbers */ }
    };
    window.addEventListener(SLEEP_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(SLEEP_CHANGED_EVENT, refresh);
  }, []);

  // Lock body scroll while the sheet is up.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); };
  }, [open]);

  async function loadData() {
    try {
      // Both requests are sent together and awaited together, so the row and the
      // weekly card appear in the same frame instead of the card popping in later.
      const [todayRes, historyRes] = await Promise.allSettled([api('/sleep/today'), api('/sleep/history')]);
      if (historyRes.status === 'fulfilled' && Array.isArray(historyRes.value)) setHistory(historyRes.value);
      if (todayRes.status === 'rejected') throw todayRes.reason;
      const res = todayRes.value;
      setTodaySleep(res.sleep);
      setRecommendation(res.recommendation);
      if (res.sleep) {
        setHours(res.sleep.hours);
        setQuality(res.sleep.quality);
        updateReminderState({ sleepLoggedToday: true }, { isHe }); // drops today's sleep reminders
      } else {
        updateReminderState({ sleepLoggedToday: false }, { isHe });
      }
    } catch (err) {
      console.error('Sleep load error:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await api('/sleep/log', { method: 'POST', body: JSON.stringify({ hours, quality }) });
      setTodaySleep(res.sleep);
      setRecommendation(res.recommendation);
      // A sleep log also counts for the streak, so today's streak reminder goes too.
      updateReminderState({ sleepLoggedToday: true, activityDoneToday: true }, { isHe });
      if (onSaved) onSaved(); // the streak and its flame are the server's: read them again
      notifySleepChanged(); // workout / nutrition tabs re-read last night's sleep
      if (res.xpResults?.length > 0) {
        for (const xp of res.xpResults) if (xp.xpGained && showXP) showXP(xp);
      }
      setOpen(false);
    } catch (err) {
      console.error('Sleep save error:', err);
    } finally {
      setSaving(false);
    }
  }

  const week = useMemo(() => (history ? sleepWeek(history) : null), [history]);

  if (loading) return null;

  const rec = recommendation || { min: 7, max: 9 };
  const qLabel = (q) => t[`sleepQuality_${q}`] || q;

  const chip = (selected) => ({
    flex: '1 0 18%',
    minWidth: 44,
    borderRadius: 13,
    padding: '11px 0',
    textAlign: 'center',
    fontSize: 14,
    cursor: 'pointer',
    fontFamily: 'inherit',
    background: selected ? 'rgba(47,227,194,.1)' : 'var(--bg-input)',
    border: selected ? '1.5px solid #2FE3C2' : '1px solid var(--border-subtle)',
    color: selected ? '#2FE3C2' : '#B9C4D2',
    fontWeight: selected ? 700 : 400,
  });

  return (
    <>
      {/* Compact row */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          width: '100%', marginTop: 14, background: 'var(--surface)',
          border: '1px solid var(--border-faint)', borderRadius: 18,
          padding: '15px 18px', display: 'flex', alignItems: 'center', gap: 13,
          cursor: 'pointer', fontFamily: 'inherit', textAlign: isRtl ? 'right' : 'left',
        }}
      >
        <span style={{ width: 34, height: 34, borderRadius: 11, background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <span className="line-accent"><LineIcon name="moon" size={20} /></span>
        </span>
        <span style={{ flex: 1 }}>
          <span style={{ fontSize: 14.5, fontWeight: 500, color: 'var(--text-1)' }}>{tr('sleepTracker.sleep')}</span>
          {todaySleep ? (
            <span style={{ fontSize: 14.5, color: '#93A0B4' }}>
              · {todaySleep.hours} {tr('common.h')} · {qLabel(todaySleep.quality)}
            </span>
          ) : (
            <span style={{ fontSize: 14.5, color: '#93A0B4' }}>· {tr('sleepTracker.notLoggedYet')}</span>
          )}
        </span>
        {todaySleep && (
          <AppIcon name="check" size={17} />
        )}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5E6B7E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={isRtl ? 'M14 6l-6 6 6 6' : 'M10 6l6 6-6 6'} />
        </svg>
      </button>

      {/* Weekly summary: average hours and quality over the last 7 days. Not
          tappable; hidden when no night was logged in the window. */}
      {week && week.nights > 0 && (
        <div
          role="group"
          aria-label={tr('sleepTracker.weeklySleepSummary')}
          style={{
            marginTop: 14, background: 'var(--surface)',
            border: '1px solid var(--border-faint)', borderRadius: 18,
            padding: '15px 18px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, fontSize: 12.5, color: 'var(--text-3)' }}>
            <span style={{ fontWeight: 600 }}>{tr('sleepTracker.lastDays')}</span>
            <span>{tr('plural.fromNights', { count: week.nights })}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', marginTop: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text-1)', lineHeight: 1.2 }}>
                {week.avgHours}
                <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-3)' }}>{' '}{tr('common.h')}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>{tr('sleepTracker.averageSleep')}</div>
            </div>
            <div style={{ minWidth: 0, borderInlineStart: '1px solid var(--border-faint)', paddingInlineStart: 18 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: 'var(--text-1)', lineHeight: 1.2 }}>
                {qLabel(week.avgQuality)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>{tr('sleepTracker.averageQuality')}</div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom sheet */}
      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            /* Above .mobile-nav (z-index 100) — otherwise the nav covers the
               sheet's save button on mobile. */
            style={{ position: 'fixed', inset: 0, background: 'rgba(4,7,12,.68)', backdropFilter: 'blur(2px)', zIndex: 200 }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={tr('sleepTracker.logSleep')}
            dir={isRtl ? 'rtl' : 'ltr'}
            style={{
              position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 201,
              background: 'var(--surface-elev)', borderRadius: '28px 28px 0 0',
              borderTop: '1px solid var(--border-subtle)', padding: '12px 24px 30px',
              maxWidth: 520, margin: '0 auto',
            }}
          >
            <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgba(255,255,255,.15)', margin: '0 auto 20px' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span className="line-accent"><LineIcon name="moon" size={22} /></span>
              </div>
              <div>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-1)' }}>
                  {tr('sleepTracker.howLongDidYouSleep')}
                </div>
                <div style={{ fontSize: 12.5, color: '#7C8798', marginTop: 2 }}>
                  {tr('sleepTracker.recommendedHours', { min: rec.min, max: rec.max })}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 20 }}>
              {HOUR_OPTIONS.map((h) => (
                <button key={h.label} type="button" onClick={() => setHours(h.value)} style={chip(hours === h.value)}>
                  {h.labelKey ? tr('sleepTracker.underFourHours') : h.label}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 13.5, color: '#93A0B4', margin: '20px 0 10px' }}>
              {tr('sleepTracker.howWasIt')}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {QUALITY_OPTIONS.map((q) => (
                <button key={q} type="button" onClick={() => setQuality(q)} style={{ ...chip(quality === q), fontSize: 13.5, padding: '12px 0', fontWeight: quality === q ? 600 : 400 }}>
                  {qLabel(q)}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              style={{
                width: '100%', background: 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: '#04241B',
                fontWeight: 700, border: 'none', borderRadius: 16, padding: 16, fontSize: 16,
                fontFamily: 'inherit', cursor: saving ? 'wait' : 'pointer', marginTop: 22, opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? t.saving : (tr('sleepTracker.saveSleep'))}
            </button>
          </div>
        </>
      )}
    </>
  );
}
