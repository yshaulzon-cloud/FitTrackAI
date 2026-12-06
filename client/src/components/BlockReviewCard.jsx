import { useState } from 'react';
import LevelUpgradeSheet, { levelName } from './LevelUpgradeSheet';
import { useUnits } from '../context/UnitsContext';
import { weeklyAverage, weeklyTargetText, formatSignedKg } from '../lib/bodyWeightReview.mjs';
import '../styles/program-plan.css';
import { useLang } from '../context/LanguageContext';

// Task 10: "Block N summary". Contract C12:
//   <BlockReviewCard review={REVIEW} upgrade={PROGRAM.upgrade} isHe
//                    onDismiss? onUpgradeAccept? onUpgradeLater? onUpdateBody? compact? />
// REVIEW is built on the server (server/utils/blockReview.js, contract C8) once
// per block. The card shows ONLY that real data: no projections, no promises.
// The level-upgrade offer (task 9) lives only here, and only when the caller
// can act on it (onUpgradeAccept passed).

const englishPart = (name) => {
  const m = String(name || '').match(/\(([^)]+)\)/);
  return m ? m[1] : String(name || '');
};
// "לחיצת חזה שטוח (Bench Press)" → "לחיצת חזה שטוח": the narrow rows cut the
// full name mid-parenthesis, and mixed-direction text truncates badly.
const hebrewPart = (name) => String(name || '').replace(/\s*\([^)]*\)\s*$/, '') || String(name || '');
const round1 = (n) => Math.round(n * 10) / 10;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const signed = (n, digits = 1) => {
  const f = 10 ** digits;
  const r = Math.round(n * f) / f;
  return (r > 0 ? '+' : '') + r;
};

// nextBlock.changes codes (server/utils/blockReview.js NEXT_BLOCK_CHANGES) → a
// line. 'deloadPlanned' is not worded here: the light-week line below is
// derived from nextBlock.deloadPlanned itself. Unknown codes are skipped.
function changeLine(code, nb, tr) {
  switch (code) {
    case 'baseVolume': // D3
      return tr('blockReviewCard.setsBackToBase');
    case 'levelUp': // task 9: from the next block
      return nb?.experience
        ? tr('blockReviewCard.planSetForLevel', { level: levelName(nb.experience, tr) })
        : null;
    default:
      return null;
  }
}

export default function BlockReviewCard({ review, upgrade, isHe, onDismiss, onUpgradeAccept, onUpgradeLater, onUpdateBody, compact = false }) {
  const { tr } = useLang();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const u = useUnits();
  if (!review) return null;

  const done = review.workoutsDone || 0;
  const planned = review.workoutsPlanned || 0;
  const pct = isNum(review.adherencePct) ? Math.round(review.adherencePct) : (planned ? Math.round((done / planned) * 100) : 0);
  const lifts = (review.mainLifts || []).slice(0, 3).filter((l) => isNum(l?.startE1rm) && isNum(l?.endE1rm));
  const bw = review.bodyWeight;
  const weekAvg = weeklyAverage(bw);
  const rate = u.bodyWeightRate;
  const targetText = weeklyTargetText(bw?.weeklyTarget, rate.scale);
  const nb = review.nextBlock;
  const showUpgrade = !!(upgrade?.show && upgrade?.to && onUpgradeAccept);

  async function dismiss() {
    if (!onDismiss || dismissing) return;
    setDismissing(true);
    setFailed(false);
    try { await onDismiss(); } catch { setFailed(true); } finally { setDismissing(false); }
  }

  const nextLines = [];
  if (nb) {
    if (isNum(nb.blockLength)) {
      nextLines.push(tr('blockReviewCard.blockWeeks', { v1: nb.blockIndex ?? (review.blockIndex + 1), blockLength: nb.blockLength }));
    }
    if (typeof nb.deloadPlanned === 'boolean') {
      nextLines.push(nb.deloadPlanned
        ? (tr('blockReviewCard.aPlannedLightWeekFor'))
        : (tr('blockReviewCard.aLightWeekOnlyIf')));
    }
    for (const code of nb.changes || []) {
      const line = changeLine(code, nb, tr);
      if (line && !nextLines.includes(line)) nextLines.push(line);
    }
  }

  return (
    <section className={'pp-review' + (compact ? ' pp-review--compact' : '')} aria-label={tr('blockReviewCard.blockSummary', { blockIndex: review.blockIndex })}>
      <div className="pp-review-head">
        <div>
          <h2 className="pp-review-title">{tr('blockReviewCard.blockSummary', { blockIndex: review.blockIndex })}</h2>
          {isNum(review.weeks) && (
            <div className="pp-review-sub">{tr('blockReviewCard.trainingWeeks', { weeks: review.weeks })}</div>
          )}
        </div>
        {onDismiss && (
          <button type="button" className="pp-x" onClick={dismiss} disabled={dismissing} aria-label={tr('blockReviewCard.closeTheSummary')}>×</button>
        )}
      </div>

      <div className="pp-stats">
        <div className="pp-stat">
          <div className="pp-stat-val" dir="ltr">{done}/{planned}</div>
          <div className="pp-stat-label">{tr('blockReviewCard.workouts', { pct })}</div>
          <div className="pp-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
        </div>
        <div className="pp-stat">
          <div className="pp-stat-val">{review.weightIncreases || 0}</div>
          <div className="pp-stat-label">{tr('blockReviewCard.exercisesWentUpInWeight')}</div>
        </div>
      </div>

      {lifts.length > 0 && (
        <div className="pp-section">
          <div className="pp-section-title">{tr('blockReviewCard.estimatedRmMainLifts')}</div>
          <div className="pp-rows">
            {lifts.map((l) => {
              const ch = isNum(l.changePct) ? l.changePct : (l.startE1rm ? ((l.endE1rm - l.startE1rm) / l.startE1rm) * 100 : 0);
              const cls = ch > 0 ? 'pp-up' : ch < 0 ? 'pp-down' : '';
              return (
                <div key={l.name} className="pp-row">
                  <span className="pp-row-name">{isHe ? hebrewPart(l.name) : englishPart(l.name)}</span>
                  <span className="pp-row-val" dir="ltr">{u.lift(round1(l.startE1rm), { withUnit: false })} → {u.lift(round1(l.endE1rm))}</span>
                  <span className={cls} dir="ltr">{signed(ch)}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {bw && isNum(bw.start) && isNum(bw.end) && (
        <div className="pp-section">
          <div className="pp-section-title">{tr('common.bodyWeight')}</div>
          <div className="pp-rows">
            <div className="pp-row">
              <span className="pp-row-name">{tr('blockReviewCard.firstAndLastWeighIn')}</span>
              <span className="pp-row-val" dir="ltr">{u.bodyWeight(bw.start)} → {u.bodyWeight(bw.end)}</span>
            </div>
            {weekAvg != null && (
              <div className="pp-row">
                <span className="pp-row-name">{tr('blockReviewCard.averagePerWeek')}</span>
                <span className="pp-row-val" dir="ltr">{formatSignedKg(weekAvg, rate.scale)} {rate.label}</span>
              </div>
            )}
            {weekAvg != null && targetText && (
              <div className="pp-row">
                <span className="pp-row-name">{tr('blockReviewCard.weeklyRangeForYourGoal')}</span>
                <span className="pp-row-val" dir="ltr">{targetText} {rate.label}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {nextLines.length > 0 && (
        <div className="pp-section">
          <div className="pp-section-title">{tr('blockReviewCard.nextBlock')}</div>
          <ul className="pp-list">
            {nextLines.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      )}

      {showUpgrade && (
        <div className="pp-offer">
          <span className="pp-note-title">{tr('blockReviewCard.youMayBeReadyFor')}</span>
          {tr('blockReviewCard.youCanMoveToThe', { level: levelName(upgrade.to, tr) })}
          <div className="pp-note-actions">
            <button type="button" className="pp-btn pp-btn--violet" onClick={() => setSheetOpen(true)}>
              {tr('blockReviewCard.whatChanges')}
            </button>
          </div>
        </div>
      )}

      {failed && (
        <div role="alert" className="pp-error">{tr('blockReviewCard.couldnTCloseItTry')}</div>
      )}

      {(onUpdateBody || onDismiss) && (
        <div className="pp-review-actions">
          {onUpdateBody && (
            <button type="button" className="pp-btn pp-btn--block" onClick={onUpdateBody}>
              {tr('blockReviewCard.updateWeightMeasurements')}
            </button>
          )}
          {onDismiss && (
            <button type="button" className="pp-btn pp-btn--ghost pp-btn--block" onClick={dismiss} disabled={dismissing}>
              {dismissing ? '…' : (tr('common.gotIt'))}
            </button>
          )}
        </div>
      )}

      {sheetOpen && showUpgrade && (
        <LevelUpgradeSheet
          upgrade={upgrade}
          isHe={isHe}
          onAccept={onUpgradeAccept}
          onLater={onUpgradeLater}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </section>
  );
}
