import { useLang } from '../context/LanguageContext';
import { useBackHandler } from '../lib/useBackStack';

// "Rate Areto on Google Play" — a small bottom sheet in the style of the Settings sheets. The rules for
// when it appears are in lib/ratePrompt.mjs, the clock in lib/useRatePrompt.js. Neutral wording, no
// reward, and one question for everyone (Google Play policy). Closing it any way other than a button
// (back button, tap outside) counts as "maybe later".
export default function RatePromptSheet({ onAnswer }) {
  const { t } = useLang();
  useBackHandler(true, () => { onAnswer('later'); });

  return (
    <>
      <div className="st2-overlay" onClick={() => onAnswer('later')} />
      <div className="st2-sheet" role="dialog" aria-modal="true" aria-labelledby="rate-prompt-title">
        <div className="st2-sheet-handle" aria-hidden="true" />
        <div className="st2-sheet-icon st2-sheet-icon--accent" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinejoin="round">
            <path d="M12 3.5l2.6 5.3 5.9.85-4.25 4.15 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.65l5.9-.85L12 3.5z" />
          </svg>
        </div>
        <div className="st2-sheet-title" id="rate-prompt-title">{t.ratePromptTitle}</div>
        <div className="st2-sheet-sub">{t.ratePromptBody}</div>
        <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={() => onAnswer('rate')}>
          {t.ratePromptYes}
        </button>
        <button type="button" className="st2-sheet-cancel-btn" onClick={() => onAnswer('later')}>{t.ratePromptLater}</button>
        <button type="button" className="st2-sheet-cancel-btn st2-sheet-cancel-btn--quiet" onClick={() => onAnswer('no')}>{t.ratePromptNo}</button>
      </div>
    </>
  );
}
