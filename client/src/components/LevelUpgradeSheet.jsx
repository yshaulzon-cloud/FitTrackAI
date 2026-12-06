import { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '../lib/useBackStack';
import '../styles/program-plan.css';
import { useLang } from '../context/LanguageContext';
import { useUnits } from '../context/UnitsContext';

// Task 9: before the user accepts a level upgrade, show exactly what changes,
// with the server's numbers (PROGRAM.upgrade.preview, contract C10). Nothing is
// changed until "Accept" is tapped; the change applies from the next block.
// Conditions are R2 (ACSM 2009: "intermediate" ≈ 6 months of consistent
// training) + D6 (product default: 24 training weeks and 4 blocks; +18 months).
// No promises about results here: only what the plan itself will do.

const LEVEL_KEY = { beginner: 't.expBeginner', intermediate: 't.expIntermediate', advanced: 't.expAdvanced' };
export function levelName(level, tr) {
  const key = LEVEL_KEY[level];
  return key ? tr(key) : String(level || '');
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function signed(v, scale = 1) {
  const f = scale === 1 ? 100 : 10;
  const n = Math.round(v * scale * f) / f;
  return (n > 0 ? '+' : '') + n;
}

// One row per preview field that has both numbers. Exported for reuse/tests.
// `rate` ({ scale, label }, from useUnits().bodyWeightRate) writes the weekly weight rate in the person's unit; kg when absent.
export function upgradeRows(preview, isHe, isRtl = isHe, rate = null) {
  if (!preview) return [];
  const rows = [];
  const kg = rate?.label || (isHe ? 'ק״ג' : 'kg');
  const scale = rate?.scale || 1;
  const pair = (p) => (p && p.from !== undefined && p.to !== undefined ? p : null);

  const sets = pair(preview.sets);
  if (sets && num(sets.from) !== null && num(sets.to) !== null) {
    rows.push({ key: 'sets', label: isHe ? 'סטים לתרגיל (בסיס)' : 'Sets per exercise (base)', value: `${sets.from} → ${sets.to}` });
  }
  const len = pair(preview.blockLength);
  if (len && num(len.from) !== null && num(len.to) !== null) {
    rows.push({ key: 'blockLength', label: isHe ? 'אורך בלוק' : 'Block length', value: isHe ? `${len.from} → ${len.to} שבועות` : `${len.from} → ${len.to} weeks` });
  }
  const dl = pair(preview.deloadPlanned);
  if (dl) {
    const txt = (b) => (b ? (isHe ? 'בסוף כל בלוק' : 'end of each block') : (isHe ? 'רק כשההתקדמות נעצרת' : 'only on a plateau'));
    rows.push({ key: 'deload', label: isHe ? 'שבוע קל' : 'Light week', value: dl.from === dl.to ? txt(dl.to) : `${txt(dl.from)} ${isRtl ? '←' : '→'} ${txt(dl.to)}` }); // text-only row stays in the page direction
  }
  const pr = pair(preview.protein);
  if (pr && num(pr.from) !== null && num(pr.to) !== null) {
    rows.push({ key: 'protein', label: isHe ? 'יעד חלבון יומי' : 'Daily protein target', value: isHe ? `${Math.round(pr.from)} → ${Math.round(pr.to)} ג׳` : `${Math.round(pr.from)} → ${Math.round(pr.to)} g` });
  }
  const wr = pair(preview.weeklyWeightTarget);
  if (wr && num(wr.from) !== null && num(wr.to) !== null) {
    rows.push({ key: 'weeklyRate', label: isHe ? 'קצב שבועי במשקל הגוף' : 'Weekly body-weight rate', value: `${signed(wr.from, scale)} → ${signed(wr.to, scale)} ${kg}` });
  }
  return rows;
}

export default function LevelUpgradeSheet({ upgrade, isHe, onAccept, onLater, onClose }) {
  const { isRtl, tr } = useLang();
  const [busy, setBusy] = useState(null); // 'accept' | 'later' | null
  const [failed, setFailed] = useState(false);
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Phone back closes the sheet, like Escape.
  useBackHandler(true, () => { if (closeRef.current) closeRef.current(); });

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current && closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const to = upgrade?.to;
  const { bodyWeightRate } = useUnits();
  const rows = upgradeRows(upgrade?.preview, isHe, isRtl, bodyWeightRate);

  async function run(kind, fn) {
    if (!fn || busy) return;
    setBusy(kind);
    setFailed(false);
    try {
      await fn();
      if (onClose) onClose();
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  return createPortal(
    <>
      <div className="pp-sheet-backdrop" onClick={() => !busy && onClose && onClose()} />
      <div
        ref={dialogRef}
        className="pp-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        dir={isRtl ? 'rtl' : 'ltr'}
      >
        <div className="pp-sheet-grip" aria-hidden="true" />
        <h2 id={titleId} className="pp-sheet-title">
          {tr('levelUpgradeSheet.moveToTheLevel', { level: levelName(to, tr) })}
        </h2>
        <div className="pp-sheet-text">
          {to === 'advanced'
            ? (tr('levelUpgradeSheet.youVeTrainedConsistentlyAt'))
            : (tr('levelUpgradeSheet.afterAboutSixMonthsOf'))}
        </div>

        {rows.length > 0 && (
          <div style={{ marginBlockStart: 12 }}>
            {rows.map((r) => (
              <div key={r.key} className="pp-change">
                <span>{r.label}</span>
                <span className="pp-change-val" dir={r.key === 'deload' ? undefined : 'ltr'}>{r.value}</span>
              </div>
            ))}
          </div>
        )}

        <div className="pp-sheet-note">
          {tr('levelUpgradeSheet.theChangeStartsWithThe')}
        </div>
        {failed && (
          <div role="alert" className="pp-error">
            {tr('common.couldnTSaveTryAgain')}
          </div>
        )}

        <div className="pp-sheet-actions">
          <button type="button" className="pp-btn pp-btn--primary" disabled={!!busy} onClick={() => run('accept', onAccept)}>
            {busy === 'accept' ? '…' : (tr('levelUpgradeSheet.yesMoveTo', { level: levelName(to, tr) }))}
          </button>
          <button type="button" className="pp-btn" disabled={!!busy} onClick={() => (onLater ? run('later', onLater) : onClose && onClose())}>
            {busy === 'later' ? '…' : (tr('common.notNow'))}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
