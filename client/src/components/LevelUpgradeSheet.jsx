import { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import '../styles/program-plan.css';

// Task 9: before the user accepts a level upgrade, show exactly what changes,
// with the server's numbers (PROGRAM.upgrade.preview, contract C10). Nothing is
// changed until "Accept" is tapped; the change applies from the next block.
// Conditions are R2 (ACSM 2009: "intermediate" ≈ 6 months of consistent
// training) + D6 (product default: 24 training weeks and 4 blocks; +18 months).
// No promises about results here: only what the plan itself will do.

const LEVEL = {
  beginner: { he: 'מתחיל', en: 'Beginner' },
  intermediate: { he: 'בינוני', en: 'Intermediate' },
  advanced: { he: 'מתקדם', en: 'Advanced' },
};
export function levelName(level, isHe) {
  const l = LEVEL[level];
  return l ? (isHe ? l.he : l.en) : String(level || '');
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function signed(v) {
  const n = Math.round(v * 100) / 100;
  return (n > 0 ? '+' : '') + n;
}

// One row per preview field that has both numbers. Exported for reuse/tests.
export function upgradeRows(preview, isHe) {
  if (!preview) return [];
  const rows = [];
  const kg = isHe ? 'ק״ג' : 'kg';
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
    rows.push({ key: 'deload', label: isHe ? 'שבוע קל' : 'Light week', value: dl.from === dl.to ? txt(dl.to) : `${txt(dl.from)} ${isHe ? '←' : '→'} ${txt(dl.to)}` }); // text-only row stays in the page direction
  }
  const pr = pair(preview.protein);
  if (pr && num(pr.from) !== null && num(pr.to) !== null) {
    rows.push({ key: 'protein', label: isHe ? 'יעד חלבון יומי' : 'Daily protein target', value: isHe ? `${Math.round(pr.from)} → ${Math.round(pr.to)} ג׳` : `${Math.round(pr.from)} → ${Math.round(pr.to)} g` });
  }
  const wr = pair(preview.weeklyWeightTarget);
  if (wr && num(wr.from) !== null && num(wr.to) !== null) {
    rows.push({ key: 'weeklyRate', label: isHe ? 'קצב שבועי במשקל הגוף' : 'Weekly body-weight rate', value: `${signed(wr.from)} → ${signed(wr.to)} ${kg}` });
  }
  return rows;
}

export default function LevelUpgradeSheet({ upgrade, isHe, onAccept, onLater, onClose }) {
  const [busy, setBusy] = useState(null); // 'accept' | 'later' | null
  const [failed, setFailed] = useState(false);
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current && closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const to = upgrade?.to;
  const rows = upgradeRows(upgrade?.preview, isHe);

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
        dir={isHe ? 'rtl' : 'ltr'}
      >
        <div className="pp-sheet-grip" aria-hidden="true" />
        <h2 id={titleId} className="pp-sheet-title">
          {isHe ? `לעבור לרמת ${levelName(to, true)}?` : `Move to the ${levelName(to, false)} level?`}
        </h2>
        <div className="pp-sheet-text">
          {to === 'advanced'
            ? (isHe ? 'התאמנת בעקביות לאורך זמן ברמה הנוכחית. זה מה שישתנה בתוכנית אם תאשר:' : "You've trained consistently at your current level for a long time. This is what changes in the plan if you accept:")
            : (isHe ? 'אחרי כחצי שנה של אימונים עקביים, רוב המתאמנים מתאימים לתוכנית של רמה בינונית (R2). זה מה שישתנה בתוכנית אם תאשר:' : 'After about six months of consistent training most people fit an intermediate plan (R2). This is what changes in the plan if you accept:')}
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
          {isHe
            ? 'השינוי ייכנס לתוקף מהבלוק הבא. "לא עכשיו" משאיר הכול כמו שהוא, ונציע שוב בעוד שני בלוקים.'
            : 'The change starts with the next block. "Not now" keeps everything as it is, and we\'ll offer again in two blocks.'}
        </div>
        {failed && (
          <div role="alert" className="pp-error">
            {isHe ? 'השמירה נכשלה. אפשר לנסות שוב.' : "Couldn't save. Try again."}
          </div>
        )}

        <div className="pp-sheet-actions">
          <button type="button" className="pp-btn pp-btn--primary" disabled={!!busy} onClick={() => run('accept', onAccept)}>
            {busy === 'accept' ? '…' : (isHe ? `כן, לעבור לרמת ${levelName(to, true)}` : `Yes, move to ${levelName(to, false)}`)}
          </button>
          <button type="button" className="pp-btn" disabled={!!busy} onClick={() => (onLater ? run('later', onLater) : onClose && onClose())}>
            {busy === 'later' ? '…' : (isHe ? 'לא עכשיו' : 'Not now')}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
