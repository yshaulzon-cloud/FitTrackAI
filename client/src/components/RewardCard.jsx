import { useState, useEffect } from 'react';
import { useLang } from '../context/LanguageContext';
import { rewardView } from '../lib/rewardSummary.mjs';
import { streakChip } from '../lib/plural.mjs';
import StatIcon from './StatIcon';
import XpMeter from './XpMeter';

const SHOWN_MS = 3500;

// The only notification of the progression system: the XP just earned and, when the daily streak
// grew, one line about it. Something new restarts the clock instead of stacking a second card.
export default function RewardCard({ events, streak, onDone }) {
  const { tr } = useLang();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    setLeaving(false);
    const hide = setTimeout(() => setLeaving(true), SHOWN_MS);
    const done = setTimeout(onDone, SHOWN_MS + 250);
    return () => { clearTimeout(hide); clearTimeout(done); };
  }, [events, streak]);

  const view = rewardView(events);
  if (!view && !streak) return null;

  return (
    <div className={`reward${leaving ? ' reward--out' : ''}`} role="status">
      {view && <XpMeter view={view} />}
      {streak > 0 && (
        <div className="reward__streak">
          <StatIcon type="flame" color="var(--streak)" size={15} />
          {/* day 1 starts a streak; from day 2 the number says it by itself */}
          <span>{streak === 1 ? tr('streakToast.streakStarted') : streakChip(streak, tr)}</span>
        </div>
      )}
    </div>
  );
}
