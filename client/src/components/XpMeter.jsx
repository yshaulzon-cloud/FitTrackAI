import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';

// The one way XP is shown: the amount and the level on one line, a thin bar to the next level under
// it. On a level up the two swap places, so the new level is what is read first.
// `view` comes from lib/rewardSummary.mjs.
export default function XpMeter({ view }) {
  const { tr } = useLang();
  const [at, setAt] = useState(view.from);
  useEffect(() => {
    // one paint at the old position, so the CSS transition has somewhere to start from
    const id = setTimeout(() => setAt(view.to), 60);
    return () => clearTimeout(id);
  }, [view.from, view.to]);

  const gained = <span dir="ltr">+{view.xp} XP</span>;
  const level = view.level ? <span>{tr('t.xpLevel')} {view.level}</span> : null;

  return (
    <div className="xpm">
      <div className="xpm__row">
        <span className="xpm__main">{view.leveledUp ? level : gained}</span>
        <span className="xpm__side">{view.leveledUp ? gained : level}</span>
      </div>
      {view.to != null && (
        <div className="xpm__track" aria-hidden="true">
          <div className="xpm__fill" style={{ width: `${Math.round((at ?? view.to) * 100)}%` }} />
        </div>
      )}
    </div>
  );
}
