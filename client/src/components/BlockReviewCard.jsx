import { useState } from 'react';
import LevelUpgradeSheet, { levelName } from './LevelUpgradeSheet';
import { weeklyAverage, weeklyTargetText, formatSignedKg } from '../lib/bodyWeightReview.mjs';
import '../styles/program-plan.css';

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
function changeLine(code, nb, isHe) {
  switch (code) {
    case 'baseVolume': // D3
      return isHe
        ? 'הסטים חוזרים לבסיס, ומשבוע 3 נוסף סט לתרגיל הראשון של כל שריר'
        : 'Sets go back to base, and from week 3 the first exercise of each muscle gets one more set';
    case 'levelUp': // task 9: from the next block
      return nb?.experience
        ? (isHe ? `התוכנית מותאמת לרמת ${levelName(nb.experience, true)}` : `The plan is set for the ${levelName(nb.experience, false)} level`)
        : null;
    default:
      return null;
  }
}

export default function BlockReviewCard({ review, upgrade, isHe, onDismiss, onUpgradeAccept, onUpgradeLater, onUpdateBody, compact = false }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!review) return null;

  const kg = isHe ? 'ק״ג' : 'kg';
  const done = review.workoutsDone || 0;
  const planned = review.workoutsPlanned || 0;
  const pct = isNum(review.adherencePct) ? Math.round(review.adherencePct) : (planned ? Math.round((done / planned) * 100) : 0);
  const lifts = (review.mainLifts || []).slice(0, 3).filter((l) => isNum(l?.startE1rm) && isNum(l?.endE1rm));
  const bw = review.bodyWeight;
  const weekAvg = weeklyAverage(bw);
  const targetText = weeklyTargetText(bw?.weeklyTarget);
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
      nextLines.push(isHe
        ? `בלוק ${nb.blockIndex ?? (review.blockIndex + 1)}: ${nb.blockLength} שבועות`
        : `Block ${nb.blockIndex ?? (review.blockIndex + 1)}: ${nb.blockLength} weeks`);
    }
    if (typeof nb.deloadPlanned === 'boolean') {
      nextLines.push(nb.deloadPlanned
        ? (isHe ? 'בסוף הבלוק מתוכנן שבוע קל להתאוששות (R5)' : 'A planned light week for recovery at the end of the block (R5)')
        : (isHe ? 'שבוע קל רק אם ההתקדמות נעצרת' : 'A light week only if progress stalls'));
    }
    for (const code of nb.changes || []) {
      const line = changeLine(code, nb, isHe);
      if (line && !nextLines.includes(line)) nextLines.push(line);
    }
  }

  return (
    <section className={'pp-review' + (compact ? ' pp-review--compact' : '')} aria-label={isHe ? `סיכום בלוק ${review.blockIndex}` : `Block ${review.blockIndex} summary`}>
      <div className="pp-review-head">
        <div>
          <h2 className="pp-review-title">{isHe ? `סיכום בלוק ${review.blockIndex}` : `Block ${review.blockIndex} summary`}</h2>
          {isNum(review.weeks) && (
            <div className="pp-review-sub">{isHe ? `${review.weeks} שבועות אימון` : `${review.weeks} training weeks`}</div>
          )}
        </div>
        {onDismiss && (
          <button type="button" className="pp-x" onClick={dismiss} disabled={dismissing} aria-label={isHe ? 'סגור את הסיכום' : 'Close the summary'}>×</button>
        )}
      </div>

      <div className="pp-stats">
        <div className="pp-stat">
          <div className="pp-stat-val" dir="ltr">{done}/{planned}</div>
          <div className="pp-stat-label">{isHe ? `אימונים (${pct}%)` : `workouts (${pct}%)`}</div>
          <div className="pp-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
        </div>
        <div className="pp-stat">
          <div className="pp-stat-val">{review.weightIncreases || 0}</div>
          <div className="pp-stat-label">{isHe ? 'תרגילים שעלו במשקל' : 'exercises went up in weight'}</div>
        </div>
      </div>

      {lifts.length > 0 && (
        <div className="pp-section">
          <div className="pp-section-title">{isHe ? 'כוח מוערך (1RM) בתרגילים המרכזיים' : 'Estimated 1RM, main lifts'}</div>
          <div className="pp-rows">
            {lifts.map((l) => {
              const ch = isNum(l.changePct) ? l.changePct : (l.startE1rm ? ((l.endE1rm - l.startE1rm) / l.startE1rm) * 100 : 0);
              const cls = ch > 0 ? 'pp-up' : ch < 0 ? 'pp-down' : '';
              return (
                <div key={l.name} className="pp-row">
                  <span className="pp-row-name">{isHe ? hebrewPart(l.name) : englishPart(l.name)}</span>
                  <span className="pp-row-val" dir="ltr">{round1(l.startE1rm)} → {round1(l.endE1rm)} {kg}</span>
                  <span className={cls} dir="ltr">{signed(ch)}%</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {bw && isNum(bw.start) && isNum(bw.end) && (
        <div className="pp-section">
          <div className="pp-section-title">{isHe ? 'משקל גוף' : 'Body weight'}</div>
          <div className="pp-rows">
            <div className="pp-row">
              <span className="pp-row-name">{isHe ? 'שקילה ראשונה ואחרונה' : 'First and last weigh-in'}</span>
              <span className="pp-row-val" dir="ltr">{round1(bw.start)} → {round1(bw.end)} {kg}</span>
            </div>
            {weekAvg != null && (
              <div className="pp-row">
                <span className="pp-row-name">{isHe ? 'בממוצע לשבוע' : 'Average per week'}</span>
                <span className="pp-row-val" dir="ltr">{formatSignedKg(weekAvg)} {kg}</span>
              </div>
            )}
            {weekAvg != null && targetText && (
              <div className="pp-row">
                <span className="pp-row-name">{isHe ? 'הטווח לשבוע לפי המטרה' : 'Weekly range for your goal'}</span>
                <span className="pp-row-val" dir="ltr">{targetText} {kg}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {nextLines.length > 0 && (
        <div className="pp-section">
          <div className="pp-section-title">{isHe ? 'בבלוק הבא' : 'Next block'}</div>
          <ul className="pp-list">
            {nextLines.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      )}

      {showUpgrade && (
        <div className="pp-offer">
          <span className="pp-note-title">{isHe ? 'נראה שאתה מוכן לרמה הבאה' : 'You may be ready for the next level'}</span>
          {isHe
            ? `אפשר לעבור לתוכנית של רמת ${levelName(upgrade.to, true)}. לפני שמחליטים, אפשר לראות בדיוק מה ישתנה.`
            : `You can move to the ${levelName(upgrade.to, false)} plan. Before deciding, see exactly what changes.`}
          <div className="pp-note-actions">
            <button type="button" className="pp-btn pp-btn--violet" onClick={() => setSheetOpen(true)}>
              {isHe ? 'מה ישתנה?' : 'What changes?'}
            </button>
          </div>
        </div>
      )}

      {failed && (
        <div role="alert" className="pp-error">{isHe ? 'לא הצלחנו לסגור. אפשר לנסות שוב.' : "Couldn't close it. Try again."}</div>
      )}

      {(onUpdateBody || onDismiss) && (
        <div className="pp-review-actions">
          {onUpdateBody && (
            <button type="button" className="pp-btn pp-btn--block" onClick={onUpdateBody}>
              {isHe ? 'עדכן משקל ומדידות' : 'Update weight & measurements'}
            </button>
          )}
          {onDismiss && (
            <button type="button" className="pp-btn pp-btn--ghost pp-btn--block" onClick={dismiss} disabled={dismissing}>
              {dismissing ? '…' : (isHe ? 'הבנתי' : 'Got it')}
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
