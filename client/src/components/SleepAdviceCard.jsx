import { useLang } from '../context/LanguageContext';
import LineIcon from './LineIcon';
import { adviceText } from '../lib/sleepAdvice.mjs';

const btn = (primary) => ({
  flex: 1, minHeight: 42, borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700,
  border: primary ? 'none' : '1px solid var(--border)',
  background: primary ? 'linear-gradient(135deg,#36E8C6,#1EC0A2)' : 'transparent',
  color: primary ? '#04241B' : 'var(--text-2)',
});

const linkBtn = {
  background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit',
  fontSize: 12.5, fontWeight: 700, color: 'var(--text-3)', textDecoration: 'underline',
};

// What last night's sleep suggests, shown transparently. 'adjust' asks the user
// (approve / skip); 'note' is one quiet line; anything else renders nothing.
// `adaptOff` = the user switched workout suggestions off, so there is no load to ease.
export default function SleepAdviceCard({ advice, choice, onChoose, adaptOff = false, compact = false }) {
  const { lang, tr } = useLang();
  const isHe = lang === 'he';
  if (!advice || advice.level === 'none') return null;
  const text = adviceText(advice, tr);

  if (advice.level === 'note') {
    return (
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: compact ? 0 : 14, fontSize: 12.5, lineHeight: 1.5, color: 'var(--text-3)' }}>
        <span className="line-accent" style={{ marginTop: 2 }}><LineIcon name="moon" size={15} /></span>
        <span>{text}</span>
      </div>
    );
  }

  // 'adjust'
  const accepted = choice === 'accepted';
  const skipped = choice === 'skipped';
  return (
    <div
      role="group"
      aria-label={tr('sleepAdviceCard.sleepBasedSuggestion')}
      style={{
        marginTop: compact ? 0 : 14, padding: compact ? '12px 14px' : '14px 16px', borderRadius: 16,
        background: 'rgba(143,138,247,.08)', border: '1px solid rgba(143,138,247,.28)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span className="line-accent"><LineIcon name="moon" size={18} /></span>
        <span style={{ fontSize: 13, fontWeight: 800, color: '#8F8AF7' }}>
          {tr('sleepAdviceCard.basedOnYourSleep')}
        </span>
      </div>

      {!accepted && !skipped && (
        <>
          <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--text-2)' }}>{text}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" style={btn(true)} onClick={() => onChoose('accepted')}>
              {tr('sleepAdviceCard.approve')}
            </button>
            <button type="button" style={btn(false)} onClick={() => onChoose('skipped')}>
              {tr('common.skip')}
            </button>
          </div>
        </>
      )}

      {accepted && (
        <>
          <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--text-2)' }}>
            {adaptOff
              ? (tr('sleepAdviceCard.approvedWeightSuggestionsAreSwitched'))
              : (tr('sleepAdviceCard.approvedWeightSuggestionsInYour'))}
          </div>
          <div style={{ marginTop: 8 }}>
            <button type="button" style={linkBtn} onClick={() => onChoose(null)}>{tr('common.undo')}</button>
          </div>
        </>
      )}

      {skipped && (
        <>
          <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--text-3)' }}>
            {tr('sleepAdviceCard.skippedYourPlanStaysAs')}
          </div>
          <div style={{ marginTop: 8 }}>
            <button type="button" style={linkBtn} onClick={() => onChoose(null)}>{tr('sleepAdviceCard.showItAgain')}</button>
          </div>
        </>
      )}
    </div>
  );
}
