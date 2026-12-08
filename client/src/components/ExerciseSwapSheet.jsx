import { useState } from 'react';
import { getAlternatives, findExercise, normalizeUserEquipment } from '../lib/exerciseLibrary.mjs';
import { getExerciseVideo } from '../lib/exerciseVideos.mjs';
import { useBackHandler } from '../lib/useBackStack';
import { exerciseName as shownName } from '../lib/exerciseNames.mjs';
import { equipmentName, difficultyName } from '../lib/equipmentNames.mjs';
import { useLang } from '../context/LanguageContext';
import AppIcon from './AppIcon';

// Bottom sheet: pick a replacement for one exercise. Up to 6 alternatives of the
// same muscle group, ranked by similarity and filtered to the user's equipment;
// the easier version of a hard exercise comes first. Used by the workout plan
// (before starting) and by the live session.
//
// onPick(alternative, { permanent }) — `permanent` is only ever true when
// allowPermanent is set and the user ticked "also in my weekly plan".
//
// `featured` (optional, live session): an exercise to list first with a
// "Harder" badge — the harder variant suggested by the progression engine
// (task 3). It goes through the same pick path as any other alternative.
//
// Two steps: tapping an alternative only SELECTS it (highlighted); the bottom button then turns
// from "Cancel" into "Confirm", and only Confirm calls onPick. That leaves a moment to tick
// "also replace it in my weekly plan" before the swap happens. Tapping the scrim, or the small
// "Cancel" link that appears once something is selected, closes without swapping.
export default function ExerciseSwapSheet({ exerciseName, inSession = [], equipment, location, allowPermanent = false, featured = null, isHe, onPick, onClose }) {
  const { tr } = useLang();
  const [permanent, setPermanent] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  // Phone back closes the sheet without swapping (the same as Cancel).
  useBackHandler(true, () => { onClose(); });
  const listed = getAlternatives(exerciseName, { userEquipment: normalizeUserEquipment(equipment), inSession, location });
  const alternatives = featured?.id
    ? [{ ...featured, isEasier: false, isHarder: true }, ...listed.filter((a) => a.id !== featured.id)]
    : listed;
  const current = findExercise(exerciseName);
  const base = import.meta.env.BASE_URL;
  const label = (n) => shownName(n, isHe);
  const chosen = alternatives.find((a) => a.id === selectedId) || null;

  return (
    <>
      <div className="sw-scrim" onClick={onClose} />
      <div className="sw-sheet" role="dialog" aria-modal="true" aria-label={tr('exerciseSwapSheet.swapExercise')}>
        <div className="sw-sheet__scroll">
        <div className="sw-sheet__grab" aria-hidden="true" />
        <div className="sw-sheet__title">{tr('common.swapExercise')}</div>
        <div className="sw-sheet__sub">
          {tr('exerciseSwapSheet.insteadOf')}<strong>{label(exerciseName)}</strong>
          {current ? ` · ${current.muscle}` : ''}
        </div>

        {alternatives.length === 0 ? (
          <div className="sw-sheet__empty">
            {tr('exerciseSwapSheet.noAlternativeMatchesYourEquipment')}
          </div>
        ) : (
          <ul className="sw-list">
            {alternatives.map((alt) => {
              const clip = alt.video ? getExerciseVideo(alt.name, base) : null;
              return (
                <li key={alt.id}>
                  <button type="button" className={`sw-item${alt.id === selectedId ? ' sw-item--on' : ''}`}
                    aria-pressed={alt.id === selectedId} onClick={() => setSelectedId(alt.id)}>
                    <span className="sw-item__thumb" aria-hidden="true">
                      {clip
                        ? <video src={`${clip}#t=0.6`} preload="metadata" muted playsInline tabIndex={-1} />
                        : <AppIcon name="dumbbell" size={32} />}
                    </span>
                    <span className="sw-item__body">
                      <span className="sw-item__name">{label(alt.name)}</span>
                      <span className="sw-item__meta">
                        {alt.equipment.map((e) => equipmentName(e, isHe, tr)).join(' · ')}
                        {' · '}{difficultyName(alt.difficulty, isHe, tr)}
                      </span>
                    </span>
                    {alt.isEasier && <span className="sw-item__badge">{tr('exerciseSwapSheet.easier')}</span>}
                    {alt.isHarder && <span className="sw-item__badge">{tr('exerciseSwapSheet.harder')}</span>}
                    {alt.id === selectedId && (
                      <AppIcon name="check" size={22} className="sw-item__check" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        </div>

        {/* Stays in view while the list scrolls: the "also in my weekly plan" box and the buttons */}
        <div className="sw-foot">
          {allowPermanent && alternatives.length > 0 && (
            <label className="sw-perm">
              <input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} />
              <span>{tr('exerciseSwapSheet.alsoReplaceItInMy')}</span>
            </label>
          )}
          {chosen ? (
            <>
              <button type="button" className="sw-confirm" onClick={() => onPick(chosen, { permanent: allowPermanent && permanent })}>
                {tr('t.confirm')}
              </button>
              <button type="button" className="sw-cancel-link" onClick={onClose}>{tr('t.cancel')}</button>
            </>
          ) : (
            <button type="button" className="sw-close" onClick={onClose}>{tr('t.cancel')}</button>
          )}
        </div>
      </div>
    </>
  );
}
