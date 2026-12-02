import { useMemo, useState, useEffect } from 'react';
import { useLang } from '../context/LanguageContext';
import { historyTargetFor, adherencePct, hasTargets } from '../lib/dayTarget.mjs';
import { sleepWeek } from '../lib/sleepWeek.mjs';
import BlockReviewCard from './BlockReviewCard';
import {
  WEEKS_OPTIONS, VOLUME_REFERENCE_SETS, EPLEY_MAX_REPS, normalizeWeeks, pickTopExercises, pctChange,
  buildStrengthChart, latestPoint, buildVolumeRows, progressHasData, STAGES, stageIndex,
  milestoneText, validMilestones, shortDate, longDate, fmtKg, exerciseLabel, chipLabel, muscleLabel,
} from '../lib/journeyCharts.mjs';
import '../styles/journey.css';

// Same small line-icon set as BMICard.jsx/ProgressionPanel.jsx — used for the
// personal-records list, which used to render flame/dumbbell/clock emoji.
function Ic({ type, color = 'currentColor', size = 18 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (type === 'flame')    return <svg {...p}><path d="M12 3c1 3.5 5 5.5 5 9.5a5 5 0 0 1-10 0C7 10 8.5 8.5 9.5 7c.5 1.5 1.3 2.4 2.8 3-.8-2.3-.8-4.7-.3-7z" /></svg>;
  if (type === 'dumbbell') return <svg {...p}><path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11" /></svg>;
  if (type === 'clock')    return <svg {...p}><circle cx="12" cy="13" r="7" /><path d="M12 10v3.5l2.5 1.5M9 3h6" /></svg>;
  if (type === 'moon')     return <svg {...p}><path d="M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10z" /></svg>;
  if (type === 'trophy')   return <svg {...p}><path d="M7 4h10v4a5 5 0 0 1-10 0V4z" /><path d="M7 5H4a3 3 0 0 0 3 4M17 5h3a3 3 0 0 1-3 4" /><path d="M12 13v3M9 20h6M10 16.5h4l.5 3.5h-5z" /></svg>;
  return null;
}

// ─── Calorie line area chart (variable-length time range) ─
function CalorieLineArea({ days, calorieTarget, isHe }) {
  const W = 720, H = 160;
  const PAD_L = 40, PAD_R = 16, PAD_T = 16, PAD_B = 30;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;

  const N = Math.max(1, days.length);
  const lastIdx = N - 1;
  const values = days.map(d => d.value || 0);
  const hasTarget = calorieTarget > 0; // unknown target: no line, rather than one at an invented number
  const bounds = hasTarget ? [...values, calorieTarget] : values;
  const minV = Math.min(...bounds) - 200;
  const maxV = Math.max(...bounds) + 200;
  const span = Math.max(1, maxV - minV);

  // Use N-1 (not hardcoded 6) so the chart scales to the active range.
  const xFor = (i) => PAD_L + (N === 1 ? innerW / 2 : (i / lastIdx) * innerW);
  const yFor = (v) => PAD_T + (1 - (v - minV) / span) * innerH;

  const linePath = values.map((v, i) =>
    (i === 0 ? 'M' : 'L') + xFor(i).toFixed(1) + ' ' + yFor(v).toFixed(1)
  ).join(' ');
  const areaPath = `${linePath} L ${xFor(lastIdx).toFixed(1)} ${(H - PAD_B).toFixed(1)} L ${xFor(0).toFixed(1)} ${(H - PAD_B).toFixed(1)} Z`;
  const targetY = hasTarget ? yFor(calorieTarget) : 0;

  // Cap visible labels so 30d/90d don't overlap — show every kth.
  const maxLabels = 7;
  const labelStride = Math.max(1, Math.ceil(N / maxLabels));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ width: '100%', height: H, display: 'block' }} aria-hidden="true">
      <defs>
        <linearGradient id="calFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#FFB648" stopOpacity="0.30" />
          <stop offset="100%" stopColor="#FFB648" stopOpacity="0" />
        </linearGradient>
      </defs>
      {hasTarget && (
        <>
          <line x1={PAD_L} y1={targetY} x2={W - PAD_R} y2={targetY}
                stroke="rgba(125,125,125,0.30)" strokeDasharray="4 4" strokeWidth="1" />
          <text x={W - PAD_R - 4} y={targetY - 4} textAnchor="end" fontFamily="Heebo" fontSize="10" fontWeight="700" fill="#93A0B4">
            {isHe ? `יעד · ${calorieTarget}` : `target · ${calorieTarget}`}
          </text>
        </>
      )}
      <path d={areaPath} fill="url(#calFill)" />
      <path d={linePath} fill="none" stroke="#FFB648" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {values.map((v, i) => (
        <circle key={i} cx={xFor(i)} cy={yFor(v)} r={i === lastIdx ? 5 : 3}
                fill={i === lastIdx ? 'currentColor' : '#FFB648'}
                stroke={i === lastIdx ? '#FFB648' : 'none'}
                strokeWidth={i === lastIdx ? 2.5 : 0}
                style={{ color: 'var(--bg-0)' }} />
      ))}
      {days.map((d, i) => {
        // Always show first + last; thin the middle to avoid overlap.
        const showLabel = i === 0 || i === lastIdx || i % labelStride === 0;
        if (!showLabel) return null;
        return (
          <text key={i} x={xFor(i)} y={H - 10} textAnchor="middle" fontFamily="Assistant" fontSize="11" fill="#93A0B4">
            {d.label}
          </text>
        );
      })}
    </svg>
  );
}

// ─── Sleep mini chart (7-day bar chart) ───────────────────
function SleepWeekChart({ entries, target, isHe }) {
  // entries: array of { label, hours, isToday }
  const W = 360, H = 100;
  const PAD = 10;
  const colCount = entries.length;
  const colW = (W - PAD * 2) / colCount;
  const maxH = 12; // hours scale max
  const innerH = H - 30;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ width: '100%', height: H, display: 'block' }} aria-hidden="true">
      {/* target line */}
      <line
        x1={PAD} y1={H - 20 - (target / maxH) * innerH}
        x2={W - PAD} y2={H - 20 - (target / maxH) * innerH}
        stroke="rgba(45,212,191,0.45)" strokeDasharray="3 3" strokeWidth="1"
      />
      {entries.map((e, i) => {
        const h = e.hours || 0;
        const barH = (h / maxH) * innerH;
        const x = PAD + i * colW + 4;
        const w = colW - 8;
        const y = H - 20 - barH;
        const meetsGoal = h >= target;
        const fill = h === 0 ? 'rgba(125,125,125,0.10)' : (meetsGoal ? '#2FE3C2' : '#f59e0b');
        return (
          <g key={i}>
            <rect x={x} y={y} width={w} height={Math.max(2, barH)} rx="3" fill={fill} opacity={e.isToday ? 1 : 0.85} />
            {h > 0 && (
              <text x={x + w / 2} y={y - 3} textAnchor="middle" fontFamily="Heebo" fontSize="9" fontWeight="700" fill="#93A0B4">
                {h}
              </text>
            )}
            <text x={x + w / 2} y={H - 6} textAnchor="middle" fontFamily="Assistant" fontSize="10" fill={e.isToday ? 'var(--accent)' : '#93A0B4'} fontWeight={e.isToday ? 700 : 500}>
              {e.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ═══ Journey: long-term program cards (Task 11) ═══════════════
// Data: PROGRAM (profile response, computed on the server; never recomputed here)
// and PROGRESS (GET /workout/progress?weeks=12|26|52). Layout maths lives in
// lib/journeyCharts.mjs. Wording reports what happened; it never predicts results.

const kgU = (isHe) => (isHe ? 'ק״ג' : 'kg');

const STAGE_TEXT = {
  foundation: { he: ['יסודות', 'טכניקה, משקלי פתיחה, התמדה'], en: ['Foundation', 'Technique, starting weights, consistency'] },
  build:      { he: ['בנייה', 'בלוקים 2–4: הנפח עולה בהדרגה'], en: ['Build', 'Blocks 2–4: volume rises gradually'] },
  progress:   { he: ['התקדמות', 'מבלוק 5 או אחרי שדרוג רמה'], en: ['Progress', 'From block 5 or after a level upgrade'] },
};

// "התוכנית שלך": stage roadmap, block / week, next light week (R5), milestones.
function PlanRoadmapCard({ program, milestones, experience, isHe }) {
  const cur = program ? stageIndex(program.stage) : -1;
  const started = !!program?.started;
  const date = (iso) => longDate(iso, isHe);

  let deloadLine = null;
  if (program && started) {
    if (program.phase === 'deload') {
      deloadLine = isHe ? 'השבוע הזה הוא שבוע קל: פחות סטים כדי להתאושש (R5).' : 'This is a light week: fewer sets to recover (R5).';
    } else if (program.deload?.suggested) {
      deloadLine = isHe ? 'הוצע שבוע קל. אפשר להתחיל אותו בלשונית האימון.' : 'A light week was suggested. You can start it in the Workout tab.';
    } else if (program.nextDeloadWeekStart) {
      deloadLine = isHe
        ? `שבוע קל הבא: השבוע שמתחיל ב-${date(program.nextDeloadWeekStart)}`
        : `Next light week: the week of ${date(program.nextDeloadWeekStart)}`;
    } else if (experience === 'beginner') {
      deloadLine = isHe ? 'שבוע קל יוצע רק אם תיתקע.' : 'A light week is suggested only if you get stuck.';
    } else {
      deloadLine = isHe ? 'אין כרגע שבוע קל מתוכנן.' : 'No light week planned right now.';
    }
  }

  const ms = validMilestones(milestones);

  return (
    <div className="chart-card jr-card">
      <div className="chart-card__header">
        <div className="chart-card__title">{isHe ? 'התוכנית שלך' : 'Your plan'}</div>
        {program && started && program.blockIndex > 0 && (
          <div className="jr-chip">
            {isHe
              ? `בלוק ${program.blockIndex} · שבוע ${program.weekInBlock} מתוך ${program.blockLength}`
              : `Block ${program.blockIndex} · week ${program.weekInBlock} of ${program.blockLength}`}
          </div>
        )}
      </div>

      <ol className="jr-stages">
        {STAGES.map((s, i) => {
          const [name, desc] = STAGE_TEXT[s][isHe ? 'he' : 'en'];
          const state = cur < 0 ? '' : i === cur ? ' jr-stage--current' : i < cur ? ' jr-stage--done' : '';
          return (
            <li key={s} className={`jr-stage${state}`} aria-current={i === cur ? 'step' : undefined}>
              <span className="jr-stage__bar" />
              <span className="jr-stage__name">{name}</span>
              <span className="jr-stage__desc">{desc}</span>
            </li>
          );
        })}
      </ol>

      {!program && (
        <p className="jr-note">
          {isHe ? 'פרטי התוכנית יופיעו כאן כשיהיו זמינים.' : 'Your plan details will show here once they are available.'}
        </p>
      )}
      {program && !started && (
        <p className="jr-line">
          {program.startsAt
            ? (isHe ? `בלוק 1 מתחיל ב-${date(program.startsAt)}.` : `Block 1 starts on ${date(program.startsAt)}.`)
            : (isHe ? 'התוכנית מתחילה באימון הראשון שלך.' : 'The plan starts with your first workout.')}
        </p>
      )}
      {program && started && program.phase === 'return' && (
        <p className="jr-line">
          {isHe ? 'השבוע: שבוע חזרה אחרי הפסקה, עם משקל קצת נמוך יותר.' : 'This week: a return week after a break, with slightly lower weights.'}
        </p>
      )}
      {deloadLine && <p className="jr-line">{deloadLine}</p>}

      {Array.isArray(milestones) && (
        <div className="jr-milestones">
          <div className="jr-subtitle">{isHe ? 'אבני דרך' : 'Milestones'}</div>
          {ms.length === 0 ? (
            <p className="jr-note">{isHe ? 'אבני דרך יופיעו כאן כשתגיע אליהן.' : 'Milestones will show here as you reach them.'}</p>
          ) : (
            <ul className="jr-milestones__list">
              {ms.map((m, i) => (
                <li key={`${m.code}-${i}`} className="jr-milestone">
                  <span className="jr-milestone__icon" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  </span>
                  <span className="jr-milestone__name">{milestoneText(m.code, isHe)}</span>
                  <span className="jr-milestone__date">{date(m.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// e1RM line. Build points form the line; deload/return points are hollow and
// dimmed off the line; sets above 12 reps have no e1RM (D4) and sit on the baseline.
function StrengthChart({ chart, selected, onSelect, isHe }) {
  const { width: W, height: H, dots, path, yTicks, xLabels, baselineY } = chart;
  return (
    <svg className="jr-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" direction="ltr"
         role="img" aria-label={isHe ? 'גרף 1RM משוער לאורך זמן' : 'Estimated 1RM over time'}>
      {yTicks.map((t) => (
        <g key={t.v}>
          <line x1={34} x2={W - 8} y1={t.y} y2={t.y} className="jr-svg__grid" />
          <text x={30} y={t.y + 3} textAnchor="end" className="jr-svg__axis">{fmtKg(t.v)}</text>
        </g>
      ))}
      <line x1={34} x2={W - 8} y1={baselineY} y2={baselineY} className="jr-svg__base" />
      <path d={path} className="jr-svg__line" />
      {dots.map((d) => {
        const isSel = d.i === selected;
        const cls = `jr-dot jr-dot--${d.kind}${isSel ? ' jr-dot--sel' : ''}`;
        return (
          <g key={d.i} className="jr-dot__hit" onClick={() => onSelect(d.i)}>
            <circle cx={d.x} cy={d.y} r="13" fill="transparent" />
            {d.kind === 'reps'
              ? <path d={`M${d.x} ${d.y - 5}L${d.x + 4} ${d.y}L${d.x} ${d.y + 5}L${d.x - 4} ${d.y}Z`} className={cls} />
              : <circle cx={d.x} cy={d.y} r={isSel ? 5.5 : 4} className={cls} />}
          </g>
        );
      })}
      {xLabels.map((l, i) => (
        <text key={i} x={l.x} y={H - 6} textAnchor={i === 0 ? 'start' : 'end'} className="jr-svg__axis">{shortDate(l.date)}</text>
      ))}
    </svg>
  );
}

function pointDetail(d, isHe) {
  if (!d) return '';
  const kg = kgU(isHe);
  const when = longDate(d.date, isHe);
  const tag = d.phase === 'deload' ? (isHe ? ' · שבוע קל' : ' · light week')
    : d.phase === 'return' ? (isHe ? ' · שבוע חזרה' : ' · return week') : '';
  if (d.e1rm == null) {
    return isHe
      ? `${when} · ${d.topReps} חזרות ב-${fmtKg(d.topWeight)} ${kg} (מעל ${EPLEY_MAX_REPS} חזרות, לא נכנס לקו)${tag}`
      : `${when} · ${d.topReps} reps at ${fmtKg(d.topWeight)} ${kg} (over ${EPLEY_MAX_REPS} reps, not on the line)${tag}`;
  }
  return isHe
    ? `${when} · ${fmtKg(d.topWeight)} ${kg} × ${d.topReps} · 1RM משוער ${fmtKg(d.e1rm)} ${kg}${tag}`
    : `${when} · ${fmtKg(d.topWeight)} ${kg} × ${d.topReps} · est. 1RM ${fmtKg(d.e1rm)} ${kg}${tag}`;
}

// "הכוח שלך": exercise picker (3–5 most frequent), weeks selector, e1RM chart.
function StrengthCard({ progress, weeks, onWeeks, loading, isHe }) {
  const top = useMemo(() => pickTopExercises(progress?.exercises, 5), [progress]);
  const [name, setName] = useState(null);
  const ex = top.find((e) => e.name === name) || top[0] || null;
  const chart = useMemo(() => (ex ? buildStrengthChart(ex.points) : null), [ex]);
  const [sel, setSel] = useState(null);
  useEffect(() => { setSel(null); }, [ex?.name, weeks]);
  const pct = ex ? pctChange(ex.points) : null;
  const selIdx = chart?.ok ? (sel != null && sel < chart.dots.length ? sel : chart.dots.length - 1) : null;
  const last = ex ? latestPoint(ex.points) : null;
  const hasLight = !!chart?.dots.some((d) => d.kind === 'light');
  const hasReps = !!chart?.dots.some((d) => d.kind === 'reps');

  return (
    <div className="chart-card jr-card">
      <div className="chart-card__header">
        <div className="chart-card__title">{isHe ? 'הכוח שלך' : 'Your strength'}</div>
        {pct != null && (
          <div className={`jr-pct${pct > 0 ? ' jr-pct--up' : ''}`}>
            {pct > 0
              ? (isHe ? `+${pct}% מאז ההתחלה` : `+${pct}% since the start`)
              : pct === 0
                ? (isHe ? 'ללא שינוי מאז ההתחלה' : 'No change since the start')
                : (isHe ? `${pct}% מאז ההתחלה` : `${pct}% since the start`)}
          </div>
        )}
      </div>

      <div className="range-tabs jr-weeks" role="tablist" aria-label={isHe ? 'טווח שבועות' : 'Weeks range'}>
        {WEEKS_OPTIONS.map((w) => (
          <button key={w} role="tab" aria-selected={weeks === w}
                  className={`range-tabs__btn${weeks === w ? ' range-tabs__btn--active' : ''}`}
                  onClick={() => onWeeks(w)}>
            {isHe ? `${w} שבועות` : `${w} weeks`}
          </button>
        ))}
      </div>

      {top.length === 0 ? (
        <p className="jr-note">
          {loading
            ? (isHe ? 'טוען…' : 'Loading…')
            : (isHe
                ? 'גרף יופיע כאן אחרי שני אימונים עם משקל באותו תרגיל בתקופה הזו.'
                : 'A chart will show here after two weighted sessions of the same exercise in this period.')}
        </p>
      ) : (
        <>
          {top.length > 1 && (
            <div className="jr-chips" role="tablist" aria-label={isHe ? 'בחירת תרגיל' : 'Choose an exercise'}>
              {top.map((e) => (
                <button key={e.name} role="tab" aria-selected={e.name === ex.name}
                        className={`jr-chips__btn${e.name === ex.name ? ' jr-chips__btn--active' : ''}`}
                        onClick={() => setName(e.name)}>
                  {chipLabel(e.name, isHe)}
                </button>
              ))}
            </div>
          )}
          <div className="jr-ex-name">{exerciseLabel(ex.name, isHe)}</div>
          {chart.ok ? (
            <>
              <StrengthChart chart={chart} selected={selIdx} onSelect={setSel} isHe={isHe} />
              <div className="jr-detail" aria-live="polite">{pointDetail(chart.dots[selIdx], isHe)}</div>
              <div className="jr-legend">
                <span><i className="jr-legend__dot jr-legend__dot--build" />{isHe ? '1RM משוער (Epley)' : 'Est. 1RM (Epley)'}</span>
                {hasLight && <span><i className="jr-legend__dot jr-legend__dot--light" />{isHe ? 'שבוע קל / חזרה' : 'Light / return week'}</span>}
                {hasReps && <span><i className="jr-legend__dot jr-legend__dot--reps" />{isHe ? `מעל ${EPLEY_MAX_REPS} חזרות` : `Over ${EPLEY_MAX_REPS} reps`}</span>}
              </div>
            </>
          ) : (
            <p className="jr-note">
              {isHe
                ? 'יש כאן עדיין נקודה אחת בלבד לגרף. אחרי עוד אימון רגיל עם התרגיל הזה יופיע קו.'
                : 'There is only one point for a chart so far. After another regular session of this exercise a line will show.'}
              {last && <><br />{pointDetail({ ...last, e1rm: last.e1rm ?? null, phase: last.phase || 'build' }, isHe)}</>}
            </p>
          )}
        </>
      )}
    </div>
  );
}

// "נפח שבועי לשריר": average sets per week (last 4 weeks) + latest week, with the
// R3 reference (~10) as a dashed line. A reference only, never a judgement.
function VolumeCard({ progress, isHe }) {
  const v = useMemo(() => buildVolumeRows(progress?.muscleVolume, { window: 4 }), [progress]);
  return (
    <div className="chart-card jr-card">
      <div className="chart-card__header">
        <div className="chart-card__title">{isHe ? 'נפח שבועי לשריר' : 'Weekly sets per muscle'}</div>
        {v.rows.length > 0 && (
          <div className="chart-card__meta">
            {isHe ? `ממוצע ${v.weeksUsed} שבועות אחרונים` : `avg of the last ${v.weeksUsed} weeks`}
          </div>
        )}
      </div>
      {v.rows.length === 0 ? (
        <p className="jr-note">{isHe ? 'עוד אין סטים רשומים בשבועות האחרונים.' : 'No sets logged in the last weeks yet.'}</p>
      ) : (
        <>
          <div className="jr-vol">
            {v.rows.map((r) => (
              <div key={r.group} className="jr-vol__row">
                <div className="jr-vol__name">{muscleLabel(r.group, isHe)}</div>
                <div className="jr-vol__track">
                  <div className="jr-vol__bar" style={{ width: `${r.pct}%` }} />
                  <div className="jr-vol__ref" style={{ insetInlineStart: `${v.refPct}%` }} />
                </div>
                <div className="jr-vol__val">
                  <strong>{r.avg}</strong>
                  <span>{isHe ? `אחרון: ${r.latest}` : `last: ${r.latest}`}</span>
                </div>
              </div>
            ))}
          </div>
          <p className="jr-note jr-note--small">
            {isHe
              ? `הקו המקווקו: כ-${VOLUME_REFERENCE_SETS} סטים לשריר בשבוע, ייחוס כללי מהמחקר (R3) ולא יעד חובה. כל סט נחשב, ובהתחלה פחות סטים זה בסדר גמור.`
              : `Dashed line: about ${VOLUME_REFERENCE_SETS} sets per muscle per week, a general research reference (R3), not a requirement. Every set counts, and fewer sets at the start is perfectly fine.`}
            {v.latestWeekStart && (isHe ? ` "אחרון" = השבוע שמתחיל ב-${shortDate(v.latestWeekStart)}.` : ` "Last" = the week starting ${shortDate(v.latestWeekStart)}.`)}
          </p>
        </>
      )}
    </div>
  );
}

function JourneySection({ api, program, profile, workoutCount, workoutKey, historyLoaded, onStartWorkout, onUpdateBody, isHe }) {
  const [weeks, setWeeks] = useState(12);
  const [progress, setProgress] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ok | error
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!api) { setStatus('error'); return undefined; }
    let alive = true;
    setStatus('loading');
    api(`/workout/progress?weeks=${normalizeWeeks(weeks)}`)
      .then((r) => {
        if (!alive) return;
        if (r && typeof r === 'object') { setProgress(r); setStatus('ok'); } else { setProgress(null); setStatus('error'); }
      })
      .catch(() => { if (alive) setStatus('error'); }); // old server (404) or a failure: unavailable state
    return () => { alive = false; };
  // `api` is a plain function recreated on every AuthProvider render, so it is not a
  // dependency (it would refetch on unrelated renders); like the fetches below.
  }, [weeks, workoutKey, retry]); // eslint-disable-line

  const hasData = progressHasData(progress);
  // No workouts at all (history loaded and empty) and nothing to draw: one empty state.
  const empty = historyLoaded && workoutCount === 0 && !hasData && status !== 'loading';

  return (
    <section className="jr-section" aria-label={isHe ? 'התוכנית וההתקדמות' : 'Plan and progress'}>
      {program?.lastReview && (
        <BlockReviewCard review={program.lastReview} upgrade={program.upgrade} isHe={isHe} onUpdateBody={onUpdateBody} compact />
      )}

      <PlanRoadmapCard program={program || null} milestones={status === 'ok' ? (progress?.milestones || []) : null}
                       experience={profile?.experience} isHe={isHe} />

      {empty ? (
        <div className="chart-card jr-card jr-empty">
          <div className="jr-empty__title">{isHe ? 'עדיין אין אימונים להציג' : 'No workouts to show yet'}</div>
          <p className="jr-note">
            {isHe
              ? 'אחרי כמה אימונים יופיעו כאן הכוח שלך בכל תרגיל לאורך זמן והסטים השבועיים לכל שריר.'
              : 'After a few workouts you will see your strength in each exercise over time and your weekly sets per muscle here.'}
          </p>
          {onStartWorkout && (
            <button type="button" className="btn btn-primary jr-empty__btn" onClick={onStartWorkout}>
              {isHe ? 'התחל אימון' : 'Start a workout'}
            </button>
          )}
        </div>
      ) : status === 'error' && !hasData ? (
        <div className="chart-card jr-card">
          <div className="chart-card__header">
            <div className="chart-card__title">{isHe ? 'הכוח והנפח שלך' : 'Your strength and volume'}</div>
          </div>
          <p className="jr-note">{isHe ? 'הנתונים לא זמינים כרגע.' : 'This data is not available right now.'}</p>
          <button type="button" className="btn btn-ghost jr-retry" onClick={() => setRetry((n) => n + 1)}>
            {isHe ? 'לנסות שוב' : 'Try again'}
          </button>
        </div>
      ) : status === 'loading' && !progress ? null : (
        <>
          <StrengthCard progress={progress} weeks={weeks} onWeeks={setWeeks} loading={status === 'loading'} isHe={isHe} />
          <VolumeCard progress={progress} isHe={isHe} />
        </>
      )}
    </section>
  );
}

export default function Progress({ nutrition, todayNutrition, workoutHistory, profile, api, program, onStartWorkout, onUpdateBody }) {
  const { t, lang } = useLang();
  const isHe = lang === 'he';

  const workouts = workoutHistory?.workouts || [];
  const calorieTarget = hasTargets(nutrition) ? nutrition.calorieTarget : 0; // today's target (training / rest adjusted); 0 = not loaded
  // Past days are judged by the target stored with them; a day logged before
  // that existed falls back to the plain base target.
  const baseTarget = nutrition?.baseCalorieTarget || calorieTarget;
  const todayCalories = todayNutrition?.totalCalories || 0;

  // ─── Real data fetched from server ─────────────────────────
  const [nutritionHistory, setNutritionHistory] = useState([]);
  const [sleepHistory, setSleepHistory] = useState([]);
  const [sleepRec, setSleepRec] = useState(null);

  // ─── Time range filter (audit: range tabs) ─────────────────
  // The charts still show ~7 columns regardless — wider ranges aggregate
  // into weekly buckets so the visuals stay readable on mobile.
  const [range, setRange] = useState(7); // 7 | 30 | 90
  const bucketsCount = range === 7 ? 7 : range === 30 ? 4 : 9;
  const daysPerBucket = Math.max(1, Math.round(range / bucketsCount));

  useEffect(() => {
    if (!api) return;
    api('/nutrition/history').then(setNutritionHistory).catch(() => {});
    api('/sleep/history').then(setSleepHistory).catch(() => {});
    api('/sleep/today').then((r) => setSleepRec(r.recommendation)).catch(() => {});
  }, []); // eslint-disable-line

  // ─── Build last 7 days ─────────────────────────────────────
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayLabelsHe = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
  const dayLabelsEn = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const dayLabels = isHe ? dayLabelsHe : dayLabelsEn;

  const last7Workouts = useMemo(() => {
    // For 7-day range: one bucket per day. For 30/90: each bucket aggregates
    // daysPerBucket days so the chart stays readable.
    return Array.from({ length: bucketsCount }, (_, i) => {
      const bucketEnd = new Date(today);
      bucketEnd.setDate(today.getDate() - (bucketsCount - 1 - i) * daysPerBucket);
      bucketEnd.setHours(0, 0, 0, 0);
      const bucketStart = new Date(bucketEnd);
      bucketStart.setDate(bucketEnd.getDate() - daysPerBucket + 1);
      const next = new Date(bucketEnd);
      next.setDate(bucketEnd.getDate() + 1);
      const w = workouts.filter(w => {
        const dt = new Date(w.date);
        return dt >= bucketStart && dt < next;
      });
      const label = range === 7
        ? dayLabels[bucketEnd.getDay()]
        : `${bucketEnd.getDate()}/${bucketEnd.getMonth() + 1}`;
      return {
        date: bucketEnd,
        label,
        count: w.length,
        calories: w.reduce((sum, x) => sum + (x.caloriesBurned || 0), 0),
      };
    });
  }, [workouts, range, bucketsCount, daysPerBucket]); // eslint-disable-line

  const maxBar = Math.max(2, ...last7Workouts.map(d => d.count));

  // Calorie line — same bucket strategy as workouts. For >7-day ranges we
  // average daily totals within each bucket so the line stays a "typical
  // day" estimate rather than a sum (which would shoot up).
  const last7Calories = useMemo(() => {
    return Array.from({ length: bucketsCount }, (_, i) => {
      const bucketEnd = new Date(today);
      bucketEnd.setDate(today.getDate() - (bucketsCount - 1 - i) * daysPerBucket);
      bucketEnd.setHours(0, 0, 0, 0);
      const bucketStart = new Date(bucketEnd);
      bucketStart.setDate(bucketEnd.getDate() - daysPerBucket + 1);
      const next = new Date(bucketEnd);
      next.setDate(bucketEnd.getDate() + 1);

      const isLatest = i === bucketsCount - 1;
      let total = 0;
      let targetTotal = 0; // the targets of the same days, to judge them fairly
      let count = 0;
      if (isLatest && range === 7) {
        // Match the legacy 7-day flow exactly: latest bucket = today's live value
        total = todayCalories;
        targetTotal = calorieTarget;
        count = 1;
      } else {
        nutritionHistory.forEach(l => {
          const ld = new Date(l.date);
          if (ld >= bucketStart && ld < next) {
            total += l.totalCalories || 0;
            targetTotal += historyTargetFor(l, baseTarget);
            count += 1;
          }
        });
        // Fold today's live value into the latest bucket for ranges > 7
        if (isLatest && todayCalories > 0) {
          total += todayCalories;
          targetTotal += calorieTarget;
          count += 1;
        }
      }
      const value = count > 0 ? Math.round(total / count) : 0;
      const target = count > 0 ? Math.round(targetTotal / count) : calorieTarget;
      const label = range === 7
        ? dayLabels[bucketEnd.getDay()]
        : `${bucketEnd.getDate()}/${bucketEnd.getMonth() + 1}`;
      return { label, value, target };
    });
  }, [nutritionHistory, todayCalories, calorieTarget, baseTarget, range, bucketsCount, daysPerBucket]); // eslint-disable-line

  // 7-day sleep entries (real data). The window and the average come from
  // lib/sleepWeek.mjs, the same helper the sleep card on the Today tab uses.
  const sleepStats = useMemo(() => sleepWeek(sleepHistory, today), [sleepHistory]); // eslint-disable-line
  const last7Sleep = useMemo(() => sleepStats.days.map((d, i) => ({
    label: dayLabels[d.date.getDay()],
    hours: d.hours,
    quality: d.quality,
    isToday: i === 6,
  })), [sleepStats, isHe]); // eslint-disable-line

  // Last night's sleep (most recent log within the past 2 days)
  const lastNightSleep = useMemo(() => {
    if (!sleepHistory.length) return null;
    return sleepHistory[0]; // already sorted desc by date
  }, [sleepHistory]);

  const sleepTargetMin = sleepRec?.min || 7;
  const sleepTargetMax = sleepRec?.max || 9;

  // ─── Insight headline (real data) ──────────────────────────
  // Compute weekly workout adherence + average sleep + average calorie adherence
  const workoutsThisWeek = last7Workouts.reduce((s, d) => s + d.count, 0);
  const workoutTarget = profile?.workoutsPerWeek || 4;
  const workoutPct = Math.min(100, Math.round((workoutsThisWeek / workoutTarget) * 100));

  const loggedDays = last7Calories.filter(d => d.value > 0);
  const avgCalories = loggedDays.length
    ? Math.round(loggedDays.reduce((s, d) => s + d.value, 0) / loggedDays.length)
    : 0;
  // The target line and the adherence compare with the targets of the days shown,
  // not one flat number (training and rest days differ; so do past targets).
  const judged = loggedDays.filter(d => d.target > 0); // a day with no known target can't be judged
  const chartTarget = judged.length
    ? Math.round(judged.reduce((s, d) => s + d.target, 0) / judged.length)
    : calorieTarget;
  const calorieAdherence = adherencePct(loggedDays.map(d => ({ consumed: d.value, target: d.target })));

  const avgSleep = sleepStats.avgHours; // 0 when no night was logged

  // Pick the "headline" metric that's most relevant
  let headline;
  if (workoutsThisWeek >= workoutTarget) {
    headline = {
      sign: '✓',
      cls: 'positive',
      title: isHe
        ? `יעד שבועי הושלם: ${workoutsThisWeek}/${workoutTarget} אימונים`
        : `Weekly target hit: ${workoutsThisWeek}/${workoutTarget} workouts`,
      sub: isHe
        ? <>תמשיך, אתה <strong>בקצב היעד</strong>.</>
        : <>Keep going, you're <strong>on goal pace</strong>.</>,
    };
  } else if (workoutsThisWeek > 0) {
    headline = {
      sign: workoutsThisWeek,
      cls: 'positive',
      title: isHe
        ? `${workoutsThisWeek}/${workoutTarget} אימונים השבוע`
        : `${workoutsThisWeek}/${workoutTarget} workouts this week`,
      sub: isHe
        ? <>עוד <strong>{workoutTarget - workoutsThisWeek} אימונים</strong> כדי לסיים את השבוע ביעד.</>
        : <>{workoutTarget - workoutsThisWeek} more <strong>workouts</strong> to close the week.</>,
    };
  } else {
    headline = {
      sign: '0',
      cls: 'neutral',
      title: isHe ? 'עדיין אין אימונים השבוע' : 'No workouts this week yet',
      sub: isHe
        ? <>התחל היום. אפילו אימון <strong>של 20 דקות</strong> סופר.</>
        : <>Start today. Even a <strong>20-minute</strong> session counts.</>,
    };
  }

  // ─── Week records (real metrics from actual workouts) ─────
  const weekRecords = useMemo(() => {
    if (!workouts.length) return [];
    const last30 = workouts.filter(w => {
      const dt = new Date(w.date);
      const cutoff = new Date(today);
      cutoff.setDate(today.getDate() - 30);
      return dt >= cutoff;
    });
    if (!last30.length) return [];

    const longest = last30.reduce((max, w) => (w.durationMinutes > (max?.durationMinutes || 0) ? w : max), null);
    const hottest = last30.reduce((max, w) => (w.caloriesBurned > (max?.caloriesBurned || 0) ? w : max), null);
    const longestStreakDay = (() => {
      // Longest gap-free streak in last 30 days isn't trivial — show day with most workouts instead
      const byDay = {};
      for (const w of last30) {
        const d = new Date(w.date);
        d.setHours(0, 0, 0, 0);
        const k = d.getTime();
        byDay[k] = (byDay[k] || 0) + 1;
      }
      const top = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
      return top ? { date: new Date(parseInt(top[0])), count: top[1] } : null;
    })();

    const records = [];
    if (longest && longest.durationMinutes > 0) {
      records.push({
        icon: 'clock',
        name: isHe ? 'אימון הכי ארוך' : 'Longest session',
        sub: new Date(longest.date).toLocaleDateString(isHe ? 'he-IL' : 'en-US', { day: 'numeric', month: 'short' }),
        value: `${longest.durationMinutes} ${isHe ? 'דק\'' : 'min'}`,
      });
    }
    if (hottest && hottest.caloriesBurned > 0) {
      records.push({
        icon: 'flame',
        name: isHe ? 'הכי הרבה קלוריות שנשרפו' : 'Most calories burned',
        sub: new Date(hottest.date).toLocaleDateString(isHe ? 'he-IL' : 'en-US', { day: 'numeric', month: 'short' }),
        value: `${hottest.caloriesBurned} ${t.kcal}`,
      });
    }
    if (longestStreakDay && longestStreakDay.count >= 2) {
      records.push({
        icon: 'dumbbell',
        name: isHe ? 'הכי הרבה אימונים ביום' : 'Most workouts in a day',
        sub: longestStreakDay.date.toLocaleDateString(isHe ? 'he-IL' : 'en-US', { day: 'numeric', month: 'short' }),
        value: `${longestStreakDay.count}`,
      });
    }
    return records;
  }, [workouts]); // eslint-disable-line

  // Sleep XP info for the user
  const sleepXP = lastNightSleep
    ? lastNightSleep.hours >= sleepTargetMax
      ? 35
      : lastNightSleep.hours >= sleepTargetMin
      ? 25
      : 0
    : 0;

  return (
    <>
      <div className="page-header">
        <h1>{t.progress}</h1>
        <p>{t.trackProgress}</p>
      </div>

      {/* ─── Long-term program: block summary, roadmap, strength, volume (Tasks 10–11) ─ */}
      <JourneySection
        api={api}
        program={program}
        profile={profile}
        workoutCount={workouts.length}
        workoutKey={workouts[0]?._id || workouts[0]?.date || ''}
        historyLoaded={!!workoutHistory}
        onStartWorkout={onStartWorkout}
        onUpdateBody={onUpdateBody}
        isHe={isHe}
      />

      {/* ─── Range tabs (audit: 7d/30d/90d quick filter) ────── */}
      <div className="range-tabs" role="tablist" aria-label={isHe ? 'טווח זמן' : 'Time range'}>
        {[
          { v: 7,  label: isHe ? '7 ימים' : '7 days' },
          { v: 30, label: isHe ? '30 ימים' : '30 days' },
          { v: 90, label: isHe ? '90 ימים' : '90 days' },
        ].map((r) => (
          <button
            key={r.v}
            role="tab"
            aria-selected={range === r.v}
            className={`range-tabs__btn${range === r.v ? ' range-tabs__btn--active' : ''}`}
            onClick={() => setRange(r.v)}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* ─── Insight headline ────────────────────────────────── */}
      <div className="insight-headline">
        <div className={`insight-headline__delta insight-headline__delta--${headline.cls}`}>
          {headline.sign}
        </div>
        <div>
          <div className="insight-headline__title">{headline.title}</div>
          <div className="insight-headline__sub">{headline.sub}</div>
        </div>
      </div>

      {/* ─── Last night's sleep + 7-day chart ────────────────── */}
      <div className="chart-card">
        <div className="chart-card__header">
          <div className="chart-card__title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Ic type="moon" size={16} color="var(--purple, #8F8AF7)" /> {isHe ? 'הלילה האחרון' : 'Last night'}
          </div>
          <div className="chart-card__meta" style={{ color: 'var(--accent)' }}>
            {isHe ? `יעד ${sleepTargetMin}-${sleepTargetMax} שעות` : `target ${sleepTargetMin}-${sleepTargetMax}h`}
          </div>
        </div>
        {lastNightSleep ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: 18, alignItems: 'center', marginBottom: 14 }}>
              <div style={{
                fontFamily: 'var(--font-display)',
                fontSize: 44, fontWeight: 800, letterSpacing: '-0.03em',
                color: lastNightSleep.hours >= sleepTargetMin ? 'var(--accent)' : 'var(--warning)',
                lineHeight: 1,
              }}>
                {lastNightSleep.hours}
                <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-3)', marginInlineStart: 6 }}>
                  {isHe ? 'שעות' : 'h'}
                </span>
              </div>
              <div style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.5 }}>
                {lastNightSleep.hours >= sleepTargetMax ? (
                  isHe
                    ? <>שינה מצוינת, וזה עוזר להתאוששות.</>
                    : <>Great sleep. It helps recovery.</>
                ) : lastNightSleep.hours >= sleepTargetMin ? (
                  isHe
                    ? <>בטווח המומלץ. שמור על קצב כזה.</>
                    : <>In the recommended range. Keep it up.</>
                ) : (
                  isHe
                    ? <>מתחת ליעד. נסה להוסיף שעה.</>
                    : <>Below target. Try to add an hour.</>
                )}
              </div>
              {sleepXP > 0 && (
                <div style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center',
                  background: 'var(--accent-glow)',
                  border: '1px solid rgba(45,212,191,0.25)',
                  borderRadius: 'var(--r-md)',
                  padding: '8px 14px',
                  minWidth: 80,
                }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'var(--accent)' }}>+{sleepXP}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>XP</span>
                </div>
              )}
            </div>
            <SleepWeekChart entries={last7Sleep} target={sleepTargetMin} isHe={isHe} />
            {avgSleep > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 10, textAlign: 'center' }}>
                {isHe
                  ? <>ממוצע השבוע: <strong style={{ color: 'var(--text-1)' }}>{avgSleep} שעות</strong></>
                  : <>Weekly average: <strong style={{ color: 'var(--text-1)' }}>{avgSleep}h</strong></>}
              </div>
            )}
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '20px 12px', color: 'var(--text-3)', fontSize: 13 }}>
            {isHe
              ? 'עדיין לא רשמת שינה. הוסף את הלילה האחרון בלשונית היום כדי לקבל XP והמלצה לאימון ולתזונה אחרי לילה קצר.'
              : 'No sleep logged yet. Log last night on the Today tab to earn XP and get workout and nutrition tips after a short night.'}
          </div>
        )}
      </div>

      {/* ─── Workouts bar chart (last 7 days, real) ──────────── */}
      <div className="chart-card">
        <div className="chart-card__header">
          <div className="chart-card__title">
            {isHe ? `אימונים · ${range} ימים אחרונים` : `Workouts · last ${range} days`}
          </div>
          <div className="chart-card__meta">
            {workoutsThisWeek}/{workoutTarget} {isHe ? `(${workoutPct}%)` : `(${workoutPct}%)`}
          </div>
        </div>
        <div className="bar-chart">
          {(() => {
            const N = last7Workouts.length;
            const labelStride = Math.max(1, Math.ceil(N / 7));
            return last7Workouts.map((d, i) => {
              const heightPct = d.count > 0 ? (d.count / maxBar) * 100 : 0;
              // Thin out labels on long ranges; always show first + last.
              const showLabel = i === 0 || i === N - 1 || i % labelStride === 0;
              return (
                <div key={i} className="bar-chart__col">
                  <div className="bar-chart__bar-wrap">
                    <div
                      className={`bar-chart__bar${d.count === 0 ? ' bar-chart__bar--empty' : ''}`}
                      style={{ height: d.count === 0 ? 8 : `${heightPct}%` }}
                      title={`${d.count} ${isHe ? 'אימונים' : 'workouts'}`}
                    />
                  </div>
                  <div className="bar-chart__label">{showLabel ? d.label : ''}</div>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* ─── Calorie line area (last 7 days, real) ───────────── */}
      <div className="chart-card">
        <div className="chart-card__header">
          <div className="chart-card__title">
            {isHe ? `קלוריות · ${range} ימים אחרונים` : `Calories · last ${range} days`}
          </div>
          <div className="chart-card__meta" style={{ color: 'var(--c-cal)' }}>
            {avgCalories > 0
              ? (isHe
                  ? `ממוצע ${avgCalories.toLocaleString()}${chartTarget > 0 ? ` (יעד ${chartTarget.toLocaleString()})` : ' (יעד לא נטען)'}`
                  : `avg ${avgCalories.toLocaleString()}${chartTarget > 0 ? ` (target ${chartTarget.toLocaleString()})` : ' (target not loaded)'}`)
              : (isHe ? 'אין נתונים' : 'no data yet')}
          </div>
        </div>
        <CalorieLineArea days={last7Calories} calorieTarget={chartTarget} isHe={isHe} />
      </div>

      {/* ─── Week records (real metrics from workout log) ───── */}
      {weekRecords.length > 0 && (
        <div className="chart-card">
          <div className="chart-card__header">
            <div className="chart-card__title">
              {isHe ? 'שיאי החודש' : 'Monthly highs'}
            </div>
            <div className="chart-card__meta" style={{ color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Ic type="trophy" size={14} color="var(--warning)" /> {weekRecords.length}
            </div>
          </div>
          {weekRecords.map((pr, i) => (
            <div className="pr-row" key={i}>
              <div className="pr-row__icon"><Ic type={pr.icon} color="var(--accent)" size={17} /></div>
              <div>
                <div className="pr-row__name">{pr.name}</div>
                <div className="pr-row__sub">{pr.sub}</div>
              </div>
              <div className="pr-row__value">{pr.value}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
